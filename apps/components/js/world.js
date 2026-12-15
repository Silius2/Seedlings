// One tick of a printed component: charge on conductive tiles, heat from a rising charge, magnetic movement, stacks.
// A tick is the smallest time unit inside a component.
// Flood marks are stored on cells and never read here.
// Editing belongs to the caller, and only the tick-0 lattice is editable.

import { magneticForce, neighbourPressure, stackApartForce } from "./forces.js";
import { POWERED_AT, behaviourOf } from "./matter.js";

export const DIRS = Object.freeze([
  Object.freeze({ name: "north", x: 0, y: 1 }),
  Object.freeze({ name: "east", x: 1, y: 0 }),
  Object.freeze({ name: "south", x: 0, y: -1 }),
  Object.freeze({ name: "west", x: -1, y: 0 }),
]);

export const ENTRY_HEAT = 18;
// A million ticks is finite, and at 32× it is many hours. A usual session never meets it.
export const FRAME_CAP = 1_000_000;
export const DEFAULT_APPLIED_CURRENT = 1;
export const APPLIED_CURRENT_MAX = 1;
export const INLET_KINDS = Object.freeze(["warp", "strange", "flux"]);

// Each conductive tile holds one charge. Applied electricity is a virtual tile
// of that charge touching (0,0). Conductivity g = σ / 100 is the share of a
// charge difference that moves in one tick, through g = 2 g_a g_b / (g_a + g_b)
// between tiles. Of the charge that arrives, g / (1 + g) is lost to heat and
// the tile heats. The rest is stored. When the virtual charge is below the
// center tile, charge flows out and the total sinks, with no heat from that fall.

export function cellKey(x, y) {
  return `${x},${y}`;
}

export function parseKey(key) {
  const [x, y] = key.split(",").map(Number);
  return { x, y };
}

export function blankInlets() {
  return { warp: null, strange: null, flux: null };
}

function copyInlets(world) {
  const source = world.inlets || {};
  const inlets = blankInlets();
  for (const kind of INLET_KINDS) {
    const inlet = source[kind];
    if (inlet && Number.isFinite(Number(inlet.x)) && Number.isFinite(Number(inlet.y))) {
      inlets[kind] = { x: Number(inlet.x), y: Number(inlet.y) };
    }
  }
  return inlets;
}

export function emptyWorld() {
  return { cells: {}, marks: {}, inlets: blankInlets(), nextUid: 1, charge: 0, chargeMax: 0, heatLoss: 0 };
}

export function setInlet(world, kind, cell) {
  if (!INLET_KINDS.includes(kind)) return null;
  if (!world.inlets) world.inlets = blankInlets();
  world.inlets[kind] = cell ? { x: cell.x, y: cell.y } : null;
  return world.inlets[kind];
}

export function cloneWorld(world) {
  const cells = {};
  for (const [key, stack] of Object.entries(world.cells || {})) {
    cells[key] = stack.map((tile) => ({
      ...tile,
      rows: tile.rows.map((row) => ({ ...row })),
    }));
  }
  const marks = {};
  for (const [key, kinds] of Object.entries(world.marks || {})) {
    if (kinds && kinds.length) marks[key] = [...kinds];
  }
  return {
    cells,
    marks,
    inlets: copyInlets(world),
    nextUid: world.nextUid || 1,
    charge: Number(world.charge) || 0,
    chargeMax: Number(world.chargeMax) || 0,
    heatLoss: Number(world.heatLoss) || 0,
  };
}

function sortedCellKeys(cells) {
  return Object.keys(cells).sort((a, b) => {
    const pa = parseKey(a);
    const pb = parseKey(b);
    return pa.y - pb.y || pa.x - pb.x;
  });
}

export function mixHash(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function addTile(world, x, y, spec) {
  const key = cellKey(x, y);
  const stack = world.cells[key] || (world.cells[key] = []);
  const uid = spec.uid || `t${world.nextUid++}`;
  stack.push({
    uid,
    moleculeId: spec.moleculeId,
    name: spec.name,
    rows: spec.rows.map((row) => ({ ...row })),
    temperature: spec.temperature,
  });
  return uid;
}

export function removeTop(world, x, y) {
  const key = cellKey(x, y);
  const stack = world.cells[key];
  if (!stack || stack.length === 0) return null;
  const tile = stack.pop();
  if (stack.length === 0) delete world.cells[key];
  return tile;
}

export function toggleMark(world, x, y, kind) {
  const key = cellKey(x, y);
  const kinds = new Set(world.marks[key] || []);
  if (kinds.has(kind)) kinds.delete(kind);
  else kinds.add(kind);
  const next = [...kinds].sort();
  if (next.length === 0) delete world.marks[key];
  else world.marks[key] = next;
  return next;
}

function behaviour(tile, conditions) {
  return behaviourOf(tile.rows, conditions);
}

function driverOf(stack, conditions) {
  let best = null;
  let bestTile = null;
  for (const tile of stack) {
    const trait = behaviour(tile, conditions);
    if (!trait.conducts) continue;
    if (!best || trait.conductivity > best.conductivity) {
      best = trait;
      bestTile = tile;
    }
  }
  return best ? { tile: bestTile, trait: best } : null;
}

function linkConductance(a, b) {
  const sum = a + b;
  if (!(sum > 0)) return 0;
  return (2 * a * b) / sum;
}

function clampCharge(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.min(1, Math.max(0, number));
}

export function appliedChargeOf(applied) {
  if (!Number.isFinite(applied)) return 1;
  return clampCharge(applied);
}

function chargeNodes(world, conditions) {
  const nodes = [];
  for (const key of sortedCellKeys(world.cells)) {
    const { x, y } = parseKey(key);
    for (const tile of world.cells[key]) {
      const trait = behaviour(tile, conditions);
      if (!trait.conducts) continue;
      const g = clampCharge(trait.conductivity / 100);
      tile.charge = clampCharge(tile.charge);
      nodes.push({ key, x, y, tile, g, charge: tile.charge });
    }
  }
  return nodes;
}

function potentialsFrom(nodes) {
  const potentials = {};
  for (const node of nodes) {
    potentials[node.key] = Math.max(potentials[node.key] || 0, node.charge);
  }
  return potentials;
}

function originNodes(nodes) {
  return nodes.filter((node) => node.key === "0,0");
}

// Planned transfers from the charges as they stand. The virtual tile is `from: null`.
function planTransfers(nodes, appliedQ) {
  const transfers = [];
  function push(from, to, moved) {
    if (moved > 1e-12) transfers.push({ from, to, moved });
  }
  for (const origin of originNodes(nodes)) {
    const diff = appliedQ - origin.charge;
    push(diff > 0 ? null : origin, diff > 0 ? origin : null, origin.g * Math.abs(diff));
  }
  for (let i = 0; i < nodes.length; i += 1) {
    for (let j = i + 1; j < nodes.length; j += 1) {
      const a = nodes[i];
      const b = nodes[j];
      const stacked = a.key === b.key;
      const beside = Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1;
      if (!stacked && !beside) continue;
      const gij = linkConductance(a.g, b.g);
      if (a.charge === b.charge) continue;
      const from = a.charge > b.charge ? a : b;
      const to = from === a ? b : a;
      push(from, to, gij * (from.charge - to.charge));
    }
  }
  const leaving = new Map();
  for (const transfer of transfers) {
    if (!transfer.from) continue;
    leaving.set(transfer.from, (leaving.get(transfer.from) || 0) + transfer.moved);
  }
  for (const transfer of transfers) {
    if (!transfer.from) continue;
    const wanted = leaving.get(transfer.from) || 0;
    if (wanted > transfer.from.charge) transfer.moved *= transfer.from.charge / wanted;
  }
  return transfers;
}

function tallySupply(nodes, transfers, appliedQ) {
  let entered = 0;
  let sunk = 0;
  for (const transfer of transfers) {
    if (!transfer.from && transfer.to && transfer.to.key === "0,0") entered += transfer.moved;
    if (transfer.from && transfer.from.key === "0,0" && !transfer.to) sunk += transfer.moved;
  }
  const origin = originNodes(nodes);
  const originCharge = origin.reduce((max, node) => Math.max(max, node.charge), 0);
  return {
    originCharge,
    originConducts: origin.length > 0,
    applied: appliedQ,
    entered,
    sunk,
    outflow: sunk,
    originCurrent: originCharge,
  };
}

export function solveSupply(world, conditions, applied = Infinity) {
  const appliedQ = appliedChargeOf(applied);
  const nodes = chargeNodes(world, conditions);
  const transfers = planTransfers(nodes, appliedQ);
  const supply = tallySupply(nodes, transfers, appliedQ);
  return { potentials: potentialsFrom(nodes), ...supply };
}

export function solvePotentials(world, conditions, applied = Infinity) {
  return solveSupply(world, conditions, applied).potentials;
}

function nodeByKey(world, conditions) {
  const nodes = {};
  for (const key of Object.keys(world.cells)) {
    const driver = driverOf(world.cells[key], conditions);
    if (!driver) continue;
    nodes[key] = driver.trait;
  }
  return nodes;
}

function pressureFrom(trait, potential) {
  if (!trait) return 0;
  return neighbourPressure(trait.conductivity, potential, trait.strength);
}

function receivedPressure(world, x, y, conditions, potentials) {
  const nodes = nodeByKey(world, conditions);
  let sum = 0;
  for (const dir of DIRS) {
    const key = cellKey(x + dir.x, y + dir.y);
    const trait = nodes[key];
    if (!trait) continue;
    sum += pressureFrom(trait, potentials[key] || 0);
  }
  return sum;
}

function poweredTrait(world, key, conditions, potentials) {
  if ((potentials[key] || 0) < POWERED_AT) return null;
  const stack = world.cells[key];
  if (!stack) return null;
  const driver = driverOf(stack, conditions);
  return driver ? driver.trait : null;
}

function holdOnStack(world, x, y, conditions, potentials) {
  const stack = world.cells[cellKey(x, y)] || [];
  const top = stack[stack.length - 1];
  if (!top) return 0;
  const topTrait = behaviour(top, conditions);
  if (!topTrait.magnetic) return 0;
  let hold = 0;
  for (const dir of DIRS) {
    const beside = world.cells[cellKey(x + dir.x, y + dir.y)];
    if (beside && beside.length > 0) continue;
    const beyondKey = cellKey(x + 2 * dir.x, y + 2 * dir.y);
    const oppositeKey = cellKey(x - dir.x, y - dir.y);
    const beyond = poweredTrait(world, beyondKey, conditions, potentials);
    const opposite = poweredTrait(world, oppositeKey, conditions, potentials);
    if (beyond) {
      hold = Math.max(
        hold,
        magneticForce(potentials[beyondKey], beyond.conductivity, topTrait.storage, conditions.electromagnetic, 2),
      );
    }
    if (opposite) {
      hold = Math.max(
        hold,
        magneticForce(
          potentials[oppositeKey],
          opposite.conductivity,
          topTrait.storage,
          conditions.electromagnetic,
          1,
        ),
      );
    }
  }
  return hold;
}

export function cellForces(world, x, y, conditions, potentials) {
  const stack = world.cells[cellKey(x, y)] || [];
  const traits = stack.map((tile) => behaviour(tile, conditions));
  const received = receivedPressure(world, x, y, conditions, potentials);
  const apart = stackApartForce(
    traits.map((trait) => ({ explosive: trait.explosive, reactivity: trait.reactivity })),
    received,
  );
  const hold = holdOnStack(world, x, y, conditions, potentials);
  return { received, apart, hold, height: stack.length };
}

function accountCharge(world, nodes) {
  world.chargeMax = nodes.length;
  world.charge = nodes.reduce((sum, node) => sum + node.charge, 0);
}

// One exchange. Charge that arrives is split by the receiver's conductivity:
// g / (1 + g) becomes heat, and the tile's temperature rises with that loss.
function moveCharge(world, conditions, applied) {
  const appliedQ = appliedChargeOf(applied);
  const nodes = chargeNodes(world, conditions);
  const transfers = planTransfers(nodes, appliedQ);
  const supply = tallySupply(nodes, transfers, appliedQ);
  let heat = 0;
  for (const node of nodes) {
    let debit = 0;
    let credit = 0;
    for (const transfer of transfers) {
      if (transfer.from === node) debit += transfer.moved;
      if (transfer.to === node) credit += transfer.moved;
    }
    const share = node.g / (1 + node.g);
    const lost = share * credit;
    const kept = credit - lost;
    const start = node.charge;
    const next = Math.min(1, Math.max(0, start - debit + kept));
    const stored = Math.max(0, next - (start - debit));
    const actualLost = kept > 0 ? lost * (stored / kept) : 0;
    if (actualLost > 0 && next > start) node.tile.temperature += ENTRY_HEAT * actualLost;
    heat += actualLost;
    node.charge = next;
    node.tile.charge = next;
  }
  accountCharge(world, nodes);
  world.heatLoss = (Number(world.heatLoss) || 0) + heat;
  const originCharge = originNodes(nodes).reduce((max, node) => Math.max(max, node.charge), 0);
  supply.originCharge = originCharge;
  supply.originCurrent = originCharge;
  return {
    potentials: potentialsFrom(nodes),
    supply: { ...supply, heat },
  };
}

// Neighbour and stack exchange is conservative: each pair's deltas sum to
// zero, so heat never leaves the component. A conductive path is not a vent.
function exchangeTemperature(world, conditions) {
  const tiles = [];
  for (const key of sortedCellKeys(world.cells)) {
    world.cells[key].forEach((tile, index) => {
      tiles.push({ key, index, tile, trait: behaviour(tile, conditions) });
    });
  }
  const delta = new Map();
  function add(uid, amount) {
    delta.set(uid, (delta.get(uid) || 0) + amount);
  }
  function flow(a, b) {
    const ka = a.trait.thermal / 100;
    const kb = b.trait.thermal / 100;
    const k = 0.25 * ((ka + kb) / 2);
    const moved = k * (b.tile.temperature - a.tile.temperature);
    add(a.tile.uid, moved);
    add(b.tile.uid, -moved);
  }
  for (let i = 0; i < tiles.length; i += 1) {
    for (let j = i + 1; j < tiles.length; j += 1) {
      const a = tiles[i];
      const b = tiles[j];
      if (a.key === b.key) {
        if (Math.abs(a.index - b.index) === 1) flow(a, b);
        continue;
      }
      const pa = parseKey(a.key);
      const pb = parseKey(b.key);
      const manhattan = Math.abs(pa.x - pb.x) + Math.abs(pa.y - pb.y);
      if (manhattan === 1) flow(a, b);
    }
  }
  for (const entry of tiles) {
    entry.tile.temperature += delta.get(entry.tile.uid) || 0;
  }
}

function applyMagneticMoves(world, conditions, potentials) {
  const moved = new Set();
  const actions = [];
  const powered = sortedCellKeys(world.cells).filter(
    (key) => poweredTrait(world, key, conditions, potentials),
  );
  function consider(mode, fromKey, toX, toY) {
    const stack = world.cells[fromKey];
    if (!stack || stack.length !== 1 || moved.has(stack[0].uid)) return;
    const trait = behaviour(stack[0], conditions);
    if (!trait.magnetic) return;
    moved.add(stack[0].uid);
    actions.push({ uid: stack[0].uid, from: fromKey, toX, toY, mode });
  }
  for (const key of powered) {
    const { x, y } = parseKey(key);
    for (const dir of DIRS) {
      consider("pull", cellKey(x + 2 * dir.x, y + 2 * dir.y), x + dir.x, y + dir.y);
    }
  }
  for (const key of powered) {
    const { x, y } = parseKey(key);
    for (const dir of DIRS) {
      consider("push", cellKey(x + dir.x, y + dir.y), x + 2 * dir.x, y + 2 * dir.y);
    }
  }
  const lifted = new Map();
  for (const action of actions) {
    const stack = world.cells[action.from];
    if (!stack) continue;
    const index = stack.findIndex((tile) => tile.uid === action.uid);
    if (index < 0) continue;
    const [tile] = stack.splice(index, 1);
    if (stack.length === 0) delete world.cells[action.from];
    lifted.set(action.uid, tile);
  }
  for (const action of actions) {
    const tile = lifted.get(action.uid);
    if (!tile) continue;
    const key = cellKey(action.toX, action.toY);
    const stack = world.cells[key] || (world.cells[key] = []);
    stack.push(tile);
  }
  return actions;
}

function resolveStacks(world, conditions, potentials, tick) {
  const breaks = [];
  for (const key of sortedCellKeys(world.cells)) {
    const stack = world.cells[key];
    if (!stack || stack.length < 2) continue;
    const { x, y } = parseKey(key);
    const empty = DIRS.filter((dir) => {
      const neighbour = world.cells[cellKey(x + dir.x, y + dir.y)];
      return !neighbour || neighbour.length === 0;
    });
    if (empty.length === 0) continue;
    const forces = cellForces(world, x, y, conditions, potentials);
    if (forces.hold > forces.apart) continue;
    const top = stack[stack.length - 1];
    const pick = empty[mixHash(`${tick}|${key}|${top.uid}`) % empty.length];
    stack.pop();
    if (stack.length === 0) delete world.cells[key];
    const dest = cellKey(x + pick.x, y + pick.y);
    const landing = world.cells[dest] || (world.cells[dest] = []);
    landing.push(top);
    breaks.push({ uid: top.uid, from: key, to: dest });
  }
  return breaks;
}

export function evaluate(world, conditions, potentials) {
  const failures = [];
  for (const key of sortedCellKeys(world.cells)) {
    const { x, y } = parseKey(key);
    const received = receivedPressure(world, x, y, conditions, potentials);
    for (const tile of world.cells[key]) {
      const trait = behaviour(tile, conditions);
      const { tMin, tMax, pMin, pMax } = trait.envelope;
      if (tile.temperature < tMin || tile.temperature > tMax) {
        failures.push({
          x,
          y,
          uid: tile.uid,
          name: tile.name,
          condition: "environment_out_of_envelope",
          detail: `${tile.temperature.toFixed(1)} K outside ${tMin}–${tMax} K`,
        });
      }
      if (tile.temperature > tMax) {
        failures.push({
          x,
          y,
          uid: tile.uid,
          name: tile.name,
          condition: "thermal_decomposition",
          detail: `${tile.temperature.toFixed(1)} K above ${tMax} K`,
        });
      }
      if (conditions.pressure < pMin || conditions.pressure > pMax) {
        failures.push({
          x,
          y,
          uid: tile.uid,
          name: tile.name,
          condition: "environment_out_of_envelope",
          detail: `${conditions.pressure} bar outside ${pMin}–${pMax} bar`,
        });
      }
      if (trait.breaksAtPin) {
        failures.push({
          x,
          y,
          uid: tile.uid,
          name: tile.name,
          condition: "electrical_breakdown",
          detail: `electromagnetic pin ${conditions.electromagnetic.toFixed(2)}`,
        });
      }
      if (trait.shockVulnerable && received > trait.shockLimit) {
        failures.push({
          x,
          y,
          uid: tile.uid,
          name: tile.name,
          condition: "shock_sensitive",
          detail: `received ${received.toFixed(2)} above ${trait.shockLimit.toFixed(2)}`,
        });
      }
    }
  }
  return failures;
}

export function assess(world, conditions, supply = {}) {
  const solved = solveSupply(world, conditions, supply.applied ?? Infinity);
  accountCharge(world, chargeNodes(world, conditions));
  if (!Number.isFinite(world.heatLoss)) world.heatLoss = 0;
  const failures = evaluate(world, conditions, solved.potentials);
  return {
    potentials: solved.potentials,
    failures,
    unusable: failures.length > 0,
    supply: {
      originCharge: solved.originCharge,
      originConducts: solved.originConducts,
      applied: solved.applied,
      entered: solved.entered,
      sunk: solved.sunk,
      outflow: solved.outflow,
      originCurrent: solved.originCurrent,
      heat: 0,
    },
  };
}

export function failureBounds(world, conditions) {
  let tLow = null;
  let tHigh = null;
  let pLow = null;
  let pHigh = null;
  let breakdown = null;
  let shock = null;
  let count = 0;
  for (const stack of Object.values(world.cells)) {
    for (const tile of stack) {
      count += 1;
      const trait = behaviour(tile, conditions);
      const { tMin, tMax, pMin, pMax } = trait.envelope;
      tLow = tLow === null ? tMin : Math.max(tLow, tMin);
      tHigh = tHigh === null ? tMax : Math.min(tHigh, tMax);
      pLow = pLow === null ? pMin : Math.max(pLow, pMin);
      pHigh = pHigh === null ? pMax : Math.min(pHigh, pMax);
      if (trait.dielectricClass) breakdown = 2.05;
      if (trait.shockVulnerable) {
        shock = shock === null ? trait.shockLimit : Math.min(shock, trait.shockLimit);
      }
    }
  }
  return { count, tLow, tHigh, pLow, pHigh, breakdown, shock };
}

export function step(world, conditions, tick, supply = {}) {
  const applied = supply.applied ?? Infinity;
  const next = cloneWorld(world);
  const moved = moveCharge(next, conditions, applied);
  exchangeTemperature(next, conditions);
  const moves = applyMagneticMoves(next, conditions, moved.potentials);
  const breaks = resolveStacks(next, conditions, moved.potentials, tick);
  const after = solveSupply(next, conditions, applied);
  const failures = evaluate(next, conditions, after.potentials);
  return {
    world: next,
    potentials: after.potentials,
    failures,
    unusable: failures.length > 0,
    moves,
    breaks,
    supply: moved.supply,
  };
}

export function selectionStamp(world, x0, y0, x1, y1) {
  const tiles = [];
  const marks = [];
  const left = Math.min(x0, x1);
  const right = Math.max(x0, x1);
  const bottom = Math.min(y0, y1);
  const top = Math.max(y0, y1);
  for (let y = bottom; y <= top; y += 1) {
    for (let x = left; x <= right; x += 1) {
      const key = cellKey(x, y);
      const stack = world.cells[key];
      if (stack) {
        stack.forEach((tile, z) => {
          tiles.push({
            dx: x - left,
            dy: y - bottom,
            z,
            moleculeId: tile.moleculeId,
            name: tile.name,
            rows: tile.rows.map((row) => ({ ...row })),
          });
        });
      }
      if (world.marks[key] && world.marks[key].length) {
        marks.push({ dx: x - left, dy: y - bottom, kinds: [...world.marks[key]] });
      }
    }
  }
  return { tiles, marks, width: right - left + 1, height: top - bottom + 1 };
}

export function stampAt(world, anchorX, anchorY, stamp, temperature) {
  const ordered = [...stamp.tiles].sort((a, b) => a.z - b.z || a.dy - b.dy || a.dx - b.dx);
  for (const tile of ordered) {
    addTile(world, anchorX + tile.dx, anchorY + tile.dy, {
      moleculeId: tile.moleculeId,
      name: tile.name,
      rows: tile.rows,
      temperature,
    });
  }
  for (const mark of stamp.marks || []) {
    const key = cellKey(anchorX + mark.dx, anchorY + mark.dy);
    const kinds = new Set([...(world.marks[key] || []), ...mark.kinds]);
    world.marks[key] = [...kinds].sort();
  }
}
