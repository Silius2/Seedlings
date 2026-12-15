// One tick of a printed component: flow heat, stored charge, magnetic movement, stacks.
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
// Charge a circuit tile can take before the supply has nowhere left to go.
const CHARGE_PER_TILE = 240;
export const INLET_KINDS = Object.freeze(["warp", "strange", "flux"]);
const SOLVE_PASSES = 2000;
const VANISH = 0.002;

// Current on a tile that carries charge. λ is the share storage does not hold.
// I = λφ + Σ g (φ − φ_neighbour)
// g = 2 g_a g_b / (g_a + g_b), g_a = σ / 100
// λ = 0.002 (1 − χ / 100)
// Conductivity carries current between tiles. Storage keeps the rest: χ = 100
// holds the charge (λ = 0). A magnetic tile is on the circuit too.
// When I(0,0) at full entry is higher than the applied current, the excess
// flows out and every potential scales by I_applied / I(0,0).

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
  return { cells: {}, marks: {}, inlets: blankInlets(), nextUid: 1, charge: 0 };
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

function nodeFlow(nodes, index, value, i) {
  let flow = nodes[i].leak * value[i];
  for (const dir of DIRS) {
    const j = index.get(cellKey(nodes[i].x + dir.x, nodes[i].y + dir.y));
    if (j === undefined) continue;
    const gij = linkConductance(nodes[i].g, nodes[j].g);
    flow += gij * (value[i] - value[j]);
  }
  return flow;
}

function relaxPotentials(world, conditions) {
  const nodes = [];
  for (const key of sortedCellKeys(world.cells)) {
    const driver = driverOf(world.cells[key], conditions);
    if (!driver) continue;
    const { x, y } = parseKey(key);
    const storage = driver.trait.storage;
    nodes.push({
      key,
      x,
      y,
      g: driver.trait.conductivity / 100,
      leak: VANISH * (1 - storage / 100),
      conductivity: driver.trait.conductivity,
      strength: driver.trait.strength,
      storage,
    });
  }
  const index = new Map(nodes.map((node, i) => [node.key, i]));
  const source = index.get("0,0");
  const potential = {};
  if (source === undefined) return { nodes, index, value: [], potential, source };
  const value = nodes.map((node) => (node.key === "0,0" ? 1 : 0));
  for (let pass = 0; pass < SOLVE_PASSES; pass += 1) {
    let delta = 0;
    for (let i = 0; i < nodes.length; i += 1) {
      if (i === source) {
        value[i] = 1;
        continue;
      }
      let numer = 0;
      let denom = nodes[i].leak;
      for (const dir of DIRS) {
        const j = index.get(cellKey(nodes[i].x + dir.x, nodes[i].y + dir.y));
        if (j === undefined) continue;
        const gij = linkConductance(nodes[i].g, nodes[j].g);
        numer += gij * value[j];
        denom += gij;
      }
      const next = denom > 0 ? numer / denom : 0;
      delta = Math.max(delta, Math.abs(next - value[i]));
      value[i] = next;
    }
    if (delta < 1e-12) break;
  }
  nodes.forEach((node, i) => {
    potential[node.key] = value[i];
  });
  return { nodes, index, value, potential, source };
}

export function solveSupply(world, conditions, applied = Infinity) {
  const relaxed = relaxPotentials(world, conditions);
  const originCurrent = relaxed.source === undefined
    ? 0
    : nodeFlow(relaxed.nodes, relaxed.index, relaxed.value, relaxed.source);
  const finite = Number.isFinite(applied) ? Math.max(0, Number(applied)) : Infinity;
  let outflow = 0;
  let scale = 1;
  if (originCurrent > finite) {
    outflow = originCurrent - finite;
    scale = originCurrent > 0 ? finite / originCurrent : 0;
  }
  const potentials = {};
  for (const [key, phi] of Object.entries(relaxed.potential)) {
    potentials[key] = phi * scale;
  }
  return { potentials, originCurrent, applied: finite, outflow };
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

function circuitCapacity(world, conditions) {
  let max = 0;
  for (const key of sortedCellKeys(world.cells)) {
    const driver = driverOf(world.cells[key], conditions);
    if (!driver) continue;
    max += CHARGE_PER_TILE + driver.trait.storage;
  }
  return max;
}

function acceptedCurrent(applied) {
  const value = Number.isFinite(applied) ? applied : 1;
  return Math.min(1, Math.max(0, value));
}

// Heat follows the charge that actually entered this tick. A tile's share is
// its share of the electrical flow. Nothing here leaves the component.
function heatFromFlow(world, conditions, potentials, delta) {
  if (!(delta > 0)) return;
  const nodes = [];
  for (const key of sortedCellKeys(world.cells)) {
    const driver = driverOf(world.cells[key], conditions);
    if (!driver) continue;
    const { x, y } = parseKey(key);
    nodes.push({
      key,
      x,
      y,
      tile: driver.tile,
      g: driver.trait.conductivity / 100,
      leak: VANISH * (1 - driver.trait.storage / 100),
    });
  }
  const index = new Map(nodes.map((node, i) => [node.key, i]));
  const value = nodes.map((node) => potentials[node.key] || 0);
  const flows = nodes.map((_, i) => Math.abs(nodeFlow(nodes, index, value, i)));
  const total = flows.reduce((sum, flow) => sum + flow, 0);
  if (!(total > 0)) {
    const origin = nodes.find((node) => node.key === "0,0");
    if (origin) origin.tile.temperature += ENTRY_HEAT * delta;
    return;
  }
  nodes.forEach((node, i) => {
    node.tile.temperature += ENTRY_HEAT * delta * (flows[i] / total);
  });
}

function absorbCharge(world, conditions, applied, solved) {
  const max = circuitCapacity(world, conditions);
  const prev = Number.isFinite(world.charge) ? Math.max(0, world.charge) : 0;
  const room = max > 0 ? Math.max(0, 1 - prev / max) : 0;
  const originOn = Boolean(driverOf(world.cells["0,0"] || [], conditions));
  const phi = solved.potentials["0,0"] || 0;
  const offer = originOn && phi > 0 ? acceptedCurrent(applied) : 0;
  const entered = offer * room;
  world.charge = Math.min(max, prev + entered);
  world.chargeMax = max;
  heatFromFlow(world, conditions, solved.potentials, world.charge - prev);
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
  world.chargeMax = circuitCapacity(world, conditions);
  if (!Number.isFinite(world.charge)) world.charge = 0;
  const failures = evaluate(world, conditions, solved.potentials);
  return {
    potentials: solved.potentials,
    failures,
    unusable: failures.length > 0,
    supply: {
      originCurrent: solved.originCurrent,
      applied: solved.applied,
      outflow: solved.outflow,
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
  const before = solveSupply(next, conditions, applied);
  absorbCharge(next, conditions, applied, before);
  exchangeTemperature(next, conditions);
  const moves = applyMagneticMoves(next, conditions, before.potentials);
  const breaks = resolveStacks(next, conditions, before.potentials, tick);
  const after = solveSupply(next, conditions, applied);
  const failures = evaluate(next, conditions, after.potentials);
  return {
    world: next,
    potentials: after.potentials,
    failures,
    unusable: failures.length > 0,
    moves,
    breaks,
    supply: {
      originCurrent: after.originCurrent,
      applied: after.applied,
      outflow: after.outflow,
    },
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
