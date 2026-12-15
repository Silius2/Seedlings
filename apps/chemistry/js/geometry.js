// Primary-bond geometry for the preview. Not a quantum solver.
// A molecule is one connected graph of covalent, ionic, or metallic bonds.
// Bond length scales with the posted electromagnetic interaction: stronger pulls atoms closer.
// Lone pairs are not drawn. They only set the angle between the bonds that are.

import { ELEMENTS_BY_ID } from "./atlas.js";

// kind: metal | nonmetal | metalloid | noble
// valence: covalent sites. charge/ionic: ionic slots. lone: undrawn pairs for the angle.
const BONDING = Object.freeze({
  el_hydrol: Object.freeze({ kind: "nonmetal", valence: 1, charge: 0, ionic: 0, en: 2.2, radius: 0.31, lone: 0 }),
  el_nullon: Object.freeze({ kind: "noble", valence: 0, charge: 0, ionic: 0, en: 0, radius: 0.28, lone: 0 }),
  el_voltis: Object.freeze({ kind: "metal", valence: 1, charge: 1, ionic: 1, en: 0.98, radius: 0.78, lone: 0 }),
  el_lattis: Object.freeze({ kind: "metal", valence: 2, charge: 2, ionic: 2, en: 1.57, radius: 0.56, lone: 0 }),
  el_carbex: Object.freeze({ kind: "nonmetal", valence: 4, charge: 0, ionic: 0, en: 2.55, radius: 0.46, lone: 0 }),
  el_fulmin: Object.freeze({ kind: "nonmetal", valence: 3, charge: 0, ionic: 3, en: 3.04, radius: 0.42, lone: 1 }),
  el_pyron: Object.freeze({ kind: "nonmetal", valence: 2, charge: 0, ionic: 2, en: 3.44, radius: 0.4, lone: 2 }),
  el_halex: Object.freeze({ kind: "nonmetal", valence: 1, charge: 0, ionic: 1, en: 3.98, radius: 0.36, lone: 3 }),
  el_galvan: Object.freeze({ kind: "metal", valence: 1, charge: 1, ionic: 1, en: 0.93, radius: 0.9, lone: 0 }),
  el_thermis: Object.freeze({ kind: "metal", valence: 2, charge: 2, ionic: 2, en: 1.31, radius: 0.72, lone: 0 }),
  el_siltex: Object.freeze({ kind: "metalloid", valence: 4, charge: 0, ionic: 0, en: 1.9, radius: 0.58, lone: 0 }),
  el_vitrin: Object.freeze({ kind: "metalloid", valence: 3, charge: 0, ionic: 0, en: 2.04, radius: 0.5, lone: 0 }),
  el_bindor: Object.freeze({ kind: "metalloid", valence: 3, charge: 0, ionic: 0, en: 2.19, radius: 0.55, lone: 1 }),
  el_caustis: Object.freeze({ kind: "nonmetal", valence: 6, charge: 0, ionic: 2, en: 2.58, radius: 0.52, lone: 1 }),
  el_cuprel: Object.freeze({ kind: "metal", valence: 2, charge: 1, ionic: 1, en: 1.9, radius: 0.66, lone: 0 }),
  el_ferron: Object.freeze({ kind: "metal", valence: 2, charge: 2, ionic: 2, en: 1.83, radius: 0.68, lone: 0 }),
  el_velin: Object.freeze({ kind: "metal", valence: 4, charge: 2, ionic: 2, en: 1.54, radius: 0.72, lone: 0 }),
  el_cromis: Object.freeze({ kind: "metal", valence: 3, charge: 2, ionic: 2, en: 1.66, radius: 0.64, lone: 0 }),
  el_argel: Object.freeze({ kind: "metal", valence: 1, charge: 1, ionic: 1, en: 1.93, radius: 0.74, lone: 0 }),
  el_refrax: Object.freeze({ kind: "metal", valence: 2, charge: 2, ionic: 2, en: 2.36, radius: 0.7, lone: 0 }),
  el_plumbite: Object.freeze({ kind: "metal", valence: 4, charge: 2, ionic: 2, en: 2.33, radius: 0.86, lone: 0 }),
  el_aetherine: Object.freeze({ kind: "metal", valence: 2, charge: 1, ionic: 1, en: 2.2, radius: 0.62, lone: 0 }),
  el_auric: Object.freeze({ kind: "metal", valence: 1, charge: 1, ionic: 1, en: 2.54, radius: 0.74, lone: 0 }),
  el_umbral: Object.freeze({ kind: "metal", valence: 3, charge: 2, ionic: 2, en: 2.02, radius: 0.8, lone: 0 }),
  el_lanthor: Object.freeze({ kind: "metal", valence: 3, charge: 3, ionic: 3, en: 1.1, radius: 1.06, lone: 0 }),
  el_cerin: Object.freeze({ kind: "metal", valence: 3, charge: 3, ionic: 3, en: 1.12, radius: 1.03, lone: 0 }),
  el_neod: Object.freeze({ kind: "metal", valence: 3, charge: 3, ionic: 3, en: 1.14, radius: 1.0, lone: 0 }),
  el_samar: Object.freeze({ kind: "metal", valence: 3, charge: 3, ionic: 3, en: 1.16, radius: 0.98, lone: 0 }),
  el_europ: Object.freeze({ kind: "metal", valence: 3, charge: 3, ionic: 3, en: 1.18, radius: 0.96, lone: 0 }),
  el_gadol: Object.freeze({ kind: "metal", valence: 3, charge: 3, ionic: 3, en: 1.2, radius: 0.94, lone: 0 }),
  el_dyrex: Object.freeze({ kind: "metal", valence: 3, charge: 3, ionic: 3, en: 1.22, radius: 0.92, lone: 0 }),
  el_lutem: Object.freeze({ kind: "metal", valence: 3, charge: 3, ionic: 3, en: 1.27, radius: 0.86, lone: 0 }),
});

const IONIC_DELTA = 1.6;

export function bondLabel(kind, order) {
  if (kind === "covalent" && order === 3) return "Covalent triple";
  if (kind === "covalent" && order === 2) return "Covalent double";
  if (kind === "covalent") return "Covalent single";
  if (kind === "ionic") return "Ionic";
  if (kind === "metallic") return "Metallic";
  return "Bond";
}

function pairKey(a, b) {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function bondClass(a, b) {
  if (a.kind === "noble" || b.kind === "noble") return null;
  if (a.kind === "metal" && b.kind === "metal") return "metallic";
  const metal = a.kind === "metal" ? a : b.kind === "metal" ? b : null;
  const other = metal === a ? b : metal === b ? a : null;
  if (metal && other && other.kind === "nonmetal") {
    if (Math.abs(a.en - b.en) >= IONIC_DELTA && other.ionic > 0 && metal.charge > 0) return "ionic";
  }
  return "covalent";
}

// One order for every pair. The smaller valence sets the span, and the
// electronegativity difference pulls that span back toward a single bond.
export function bondOrder(a, b) {
  if (!a || !b || a.valence < 1 || b.valence < 1) return 0;
  const span = Math.min(3, a.valence, b.valence);
  const polarity = Math.min(1, Math.abs(a.en - b.en) / IONIC_DELTA);
  return 1 + (span - 1) * (1 - polarity);
}

function displayedBondOrder(a, b) {
  const order = bondOrder(a, b);
  if (!(order > 0)) return 1;
  return Math.max(1, Math.min(3, Math.round(order)));
}

function bondEnergy(a, b) {
  const order = bondOrder(a, b);
  if (!(order > 0)) return 0;
  return 0.5 * order + Math.abs(a.en - b.en);
}

const SHELL_DRIVE = 8;
const ENERGY_SCALE = 480;

function readPosting(environment) {
  const posted = environment && typeof environment === "object" ? environment : { electromagnetic: environment };
  const em = Math.min(2.5, Math.max(0.25, Number(posted.electromagnetic) || 1));
  const temperature = Number(posted.temperature);
  const t = Number.isFinite(temperature) ? temperature : 290;
  return { posted, em, t: t > 0 ? t : 0 };
}

// State energy is negative when the bond is stable. The pin multiplies it.
// Occupancy is the van't Hoff weight against the unbound state, 1 / (1 + exp(E/T)).
export function occupancyOf(stateEnergy, environment) {
  const { em, t } = readPosting(environment);
  const energy = stateEnergy * em;
  if (!(t > 0)) return energy < 0 ? 1 : 0;
  const factor = Math.exp(energy / t);
  return 1 / (1 + factor);
}

// Atoms link while valence remains. The lowest energy edge goes in first.
// A new edge that still extends a chain or a ring beats raising the order.
// Closing a shell with a different kind of atom is a strong drive.
// A valence-4 scaffold is different: the same rules pick the counts, and the
// bonds are then a ring, a fused ring, a chain, a tetrahedron, a crown, or a
// bridged pair. The name is applied later, after those counts exist.
function linkBonds(atoms) {
  const scaffold = linkScaffold(atoms);
  if (scaffold) return scaffold;
  return openCluster(atoms, linkClassic(atoms));
}

// A 3-by-4 complete cluster draws as spokes through the middle. Keep the nine
// face bonds of an open tetrahedron and drop the three that cross the body.
function openCluster(atoms, linked) {
  if (!linked || linked.bonds.length !== 12 || atoms.length !== 7) return linked;
  const adj = adjacencyOf(atoms.length, linked.bonds);
  const color = new Map([[0, 0]]);
  const queue = [0];
  let odd = false;
  while (queue.length && !odd) {
    const current = queue.shift();
    for (const next of adj[current]) {
      if (!color.has(next)) {
        color.set(next, 1 - color.get(current));
        queue.push(next);
      } else if (color.get(next) === color.get(current)) odd = true;
    }
  }
  if (odd || color.size !== atoms.length) return linked;
  const parts = [[], []];
  for (let index = 0; index < atoms.length; index += 1) parts[color.get(index)].push(index);
  parts.forEach((part) => part.sort((a, b) => a - b));
  const four = parts.find((part) => part.length === 4);
  const three = parts.find((part) => part.length === 3);
  if (!four || !three) return linked;
  const faces = [[0, 1, 2], [0, 1, 3], [0, 2, 3]];
  const keep = new Set();
  three.forEach((cap, index) => {
    for (const vertex of faces[index]) keep.add(pairKey(cap, four[vertex]));
  });
  const bonds = linked.bonds.filter((bond) => keep.has(pairKey(bond.i, bond.j)));
  if (bonds.length !== 9) return linked;
  return { bonds, lattice: linked.lattice };
}

function elementGroups(atoms) {
  const groups = new Map();
  atoms.forEach((atom, index) => {
    if (!groups.has(atom.elementId)) groups.set(atom.elementId, []);
    groups.get(atom.elementId).push(index);
  });
  return groups;
}

function sameCounts(actual, expected) {
  const keys = new Set([...Object.keys(actual), ...Object.keys(expected)]);
  for (const key of keys) {
    if ((actual[key] || 0) !== (expected[key] || 0)) return false;
  }
  return true;
}

function atomCounts(atoms) {
  const counts = {};
  for (const atom of atoms) counts[atom.elementId] = (counts[atom.elementId] || 0) + 1;
  return counts;
}

// Counts the equilibrium may offer. Each one is a valence pattern, not a name:
// a valence-4 nonmetal with monovalent caps, a heterocycle closed by a
// valence-3 or valence-6 partner, or a valence-4 metalloid with a valence-2
// bridge. The pot still has to choose them.
export function scaffoldFormulas(elementIds) {
  const have = new Set(elementIds);
  const ids = Object.keys(BONDING).filter((id) => have.has(id));
  const formulas = [];
  const carbons = ids.filter((id) => BONDING[id].kind === "nonmetal" && BONDING[id].valence === 4);
  const silicons = ids.filter((id) => BONDING[id].kind === "metalloid" && BONDING[id].valence === 4);
  const caps = ids.filter((id) => BONDING[id].valence === 1 && BONDING[id].kind !== "noble");
  const tris = ids.filter((id) => BONDING[id].kind === "nonmetal" && BONDING[id].valence === 3);
  const hexas = ids.filter((id) => BONDING[id].kind === "nonmetal" && BONDING[id].valence >= 6);
  const bridges = ids.filter((id) => BONDING[id].valence === 2 && BONDING[id].kind !== "metal" && BONDING[id].kind !== "noble");
  for (const backbone of carbons) {
    for (const cap of caps) {
      formulas.push({ [backbone]: 6, [cap]: 6 });
      formulas.push({ [backbone]: 5, [cap]: 5 });
      formulas.push({ [backbone]: 4, [cap]: 10 });
      formulas.push({ [backbone]: 2, [cap]: 6 });
      formulas.push({ [backbone]: 1, [cap]: 4 });
      formulas.push({ [backbone]: 10, [cap]: 8 });
    }
    for (const partner of tris) {
      for (const cap of caps) formulas.push({ [backbone]: 5, [partner]: 1, [cap]: 5 });
    }
    for (const partner of hexas) {
      for (const cap of caps) formulas.push({ [backbone]: 5, [partner]: 1, [cap]: 5 });
    }
  }
  for (const center of silicons) {
    for (const cap of caps) formulas.push({ [center]: 1, [cap]: 4 });
    for (const bridge of bridges) {
      formulas.push({ [center]: 3, [bridge]: 9 });
      formulas.push({ [center]: 2, [bridge]: 7 });
    }
  }
  return formulas;
}

function magFor(atoms, used, i, j) {
  let mag = 0.5 + Math.abs(atoms[i].en - atoms[j].en);
  if (used[i] < 2 || used[j] < 2) mag += 0.4;
  if (used[i] === 0 || used[j] === 0) mag += 0.6;
  const closes = (atoms[i].valence > 0 && used[i] + 1 === atoms[i].valence)
    || (atoms[j].valence > 0 && used[j] + 1 === atoms[j].valence);
  if (closes && atoms[i].kind !== atoms[j].kind) mag += SHELL_DRIVE;
  return mag;
}

function createLinker(atoms) {
  const used = atoms.map(() => 0);
  const bonds = [];
  const between = new Map();
  function add(i, j) {
    if (i === j || !atoms[i] || !atoms[j]) return false;
    if (atoms[i].valence - used[i] < 1 || atoms[j].valence - used[j] < 1) return false;
    const kind = bondClass(atoms[i], atoms[j]);
    if (!kind) return false;
    const key = pairKey(i, j);
    const current = between.get(key);
    if (current && current.order >= 2) return false;
    const mag = current ? 0.5 : magFor(atoms, used, i, j);
    const closes = (atoms[i].valence > 0 && used[i] + 1 === atoms[i].valence)
      || (atoms[j].valence > 0 && used[j] + 1 === atoms[j].valence);
    const extra = current && closes && atoms[i].kind !== atoms[j].kind ? SHELL_DRIVE : 0;
    used[i] += 1;
    used[j] += 1;
    if (current) {
      current.order += 1;
      current.stabilization += mag + extra;
      return true;
    }
    const bond = { i, j, kind, order: 1, stabilization: mag };
    bonds.push(bond);
    between.set(key, bond);
    return true;
  }
  function bumpRing(ring) {
    const ringBonds = [];
    for (let index = 0; index < ring.length; index += 1) {
      const bond = between.get(pairKey(ring[index], ring[(index + 1) % ring.length]));
      if (bond) ringBonds.push(bond);
    }
    for (let step = 0; step < ringBonds.length; step += 2) {
      const bond = ringBonds[step];
      add(bond.i, bond.j);
    }
  }
  function attachCaps(hosts, caps) {
    const ordered = caps.slice().sort((a, b) => a - b);
    for (const cap of ordered) {
      let best = null;
      for (const index of hosts) {
        const free = atoms[index].valence - used[index];
        if (free <= 1) continue;
        const candidate = { index, valence: atoms[index].valence, free };
        const better = !best
          || candidate.valence < best.valence
          || (candidate.valence === best.valence && candidate.free > best.free)
          || (candidate.valence === best.valence && candidate.free === best.free && candidate.index < best.index);
        if (better) best = candidate;
      }
      if (!best || !add(best.index, cap)) return false;
    }
    return true;
  }
  return {
    used,
    add,
    bumpRing,
    attachCaps,
    finish() {
      return { bonds, lattice: false };
    },
  };
}

function graphConnected(atomCount, bonds) {
  if (atomCount <= 1) return true;
  const adj = Array.from({ length: atomCount }, () => []);
  for (const bond of bonds) {
    adj[bond.i].push(bond.j);
    adj[bond.j].push(bond.i);
  }
  const seen = new Set([0]);
  const queue = [0];
  while (queue.length) {
    const current = queue.pop();
    for (const next of adj[current]) {
      if (!seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return seen.size === atomCount;
}

function linkScaffold(atoms) {
  const counts = atomCounts(atoms);
  const match = scaffoldFormulas(Object.keys(counts)).find((formula) => sameCounts(counts, formula));
  if (!match) return null;
  const groups = elementGroups(atoms);
  const roles = Object.entries(match).map(([id, count]) => ({
    id,
    count,
    valence: BONDING[id].valence,
    kind: BONDING[id].kind,
    indices: groups.get(id) || [],
  }));
  const caps = roles.filter((role) => role.valence === 1);
  const bridges = roles.filter((role) => role.valence === 2 && role.kind !== "metal");
  const heavy = roles.filter((role) => role.valence >= 3 && role.kind !== "metal");
  let built = null;
  if (heavy.length === 1 && heavy[0].valence === 4 && caps.length === 1 && bridges.length === 0) {
    const spine = heavy[0].indices;
    const capIndices = caps[0].indices;
    const api = createLinker(atoms);
    if (spine.length === 1) {
      for (const cap of capIndices) if (!api.add(spine[0], cap)) return null;
      built = api.finish();
    } else if (spine.length === 10 && capIndices.length === 8) {
      const ring = spine.slice(0, 6);
      const extra = spine.slice(6);
      for (let index = 0; index < ring.length; index += 1) {
        if (!api.add(ring[index], ring[(index + 1) % ring.length])) return null;
      }
      if (!api.add(ring[0], extra[0]) || !api.add(extra[0], extra[1]) || !api.add(extra[1], extra[2]) || !api.add(extra[2], extra[3]) || !api.add(extra[3], ring[5])) return null;
      if (!api.attachCaps(spine, capIndices)) return null;
      api.bumpRing(ring);
      api.bumpRing([ring[0], extra[0], extra[1], extra[2], extra[3], ring[5]]);
      built = api.finish();
    } else if ((spine.length === 6 || spine.length === 5) && capIndices.length === spine.length) {
      for (let index = 0; index < spine.length; index += 1) {
        if (!api.add(spine[index], spine[(index + 1) % spine.length])) return null;
      }
      if (!api.attachCaps(spine, capIndices)) return null;
      api.bumpRing(spine);
      built = api.finish();
    } else if (spine.length >= 2 && spine.length <= 4) {
      for (let index = 0; index < spine.length - 1; index += 1) {
        if (!api.add(spine[index], spine[index + 1])) return null;
      }
      const ordered = capIndices.slice().sort((a, b) => a - b);
      for (const cap of ordered) {
        let best = null;
        for (const index of spine) {
          const free = atoms[index].valence - api.used[index];
          if (free < 1) continue;
          if (!best || free > best.free || (free === best.free && index < best.index)) best = { index, free };
        }
        if (!best || !api.add(best.index, cap)) return null;
      }
      built = api.finish();
    }
  } else if (heavy.length === 2 && caps.length === 1 && bridges.length === 0) {
    const backbone = heavy.find((role) => role.valence === 4 && role.count >= 5);
    const partner = heavy.find((role) => role !== backbone);
    if (!backbone || !partner || partner.count !== 1 || caps[0].count !== 5) return null;
    const ring = backbone.indices.concat(partner.indices);
    const api = createLinker(atoms);
    for (let index = 0; index < ring.length; index += 1) {
      if (!api.add(ring[index], ring[(index + 1) % ring.length])) return null;
    }
    if (!api.attachCaps(ring, caps[0].indices)) return null;
    api.bumpRing(ring);
    built = api.finish();
  } else if (heavy.length === 1 && heavy[0].valence === 4 && bridges.length === 1 && caps.length === 0) {
    const centers = heavy[0].indices;
    const oxygens = bridges[0].indices;
    const api = createLinker(atoms);
    if (centers.length === 3 && oxygens.length === 9) {
      const ringO = oxygens.slice(0, 3);
      const termO = oxygens.slice(3);
      for (let index = 0; index < centers.length; index += 1) {
        if (!api.add(centers[index], ringO[index])) return null;
        if (!api.add(ringO[index], centers[(index + 1) % centers.length])) return null;
      }
      let cursor = 0;
      for (const center of centers) {
        if (!api.add(center, termO[cursor]) || !api.add(center, termO[cursor + 1])) return null;
        cursor += 2;
      }
      built = api.finish();
    } else if (centers.length === 2 && oxygens.length === 7) {
      if (!api.add(centers[0], oxygens[0]) || !api.add(oxygens[0], centers[1])) return null;
      let cursor = 1;
      for (const center of centers) {
        for (let site = 0; site < 3; site += 1) {
          if (!api.add(center, oxygens[cursor])) return null;
          cursor += 1;
        }
      }
      built = api.finish();
    }
  }
  if (!built || !graphConnected(atoms.length, built.bonds)) return null;
  // One six-membered ring is the aromatic case. Two of them is the fused ring,
  // and that one keeps its own weight so each stoichiometry can stay put.
  const sixes = findCycles(atoms.length, built.bonds).filter((cycle) => cycle.length === 6);
  if (sixes.length === 1 && sixes[0].filter((index) => atoms[index].elementId === "el_carbex").length >= 5) {
    const cycle = sixes[0];
    for (let index = 0; index < cycle.length; index += 1) {
      const left = cycle[index];
      const right = cycle[(index + 1) % cycle.length];
      const bond = built.bonds.find((item) => (
        (item.i === left && item.j === right) || (item.i === right && item.j === left)
      ));
      if (bond) bond.stabilization += 0.06;
    }
  }
  if (bridges.length === 1 && heavy.length === 1 && heavy[0].count === 2) {
    for (const bond of built.bonds) bond.stabilization += 1.15;
  }
  return built;
}

function linkClassic(atoms) {
  const bonds = [];
  const used = atoms.map(() => 0);
  const between = new Map();
  const parent = atoms.map((_, index) => index);
  const find = (index) => {
    let cursor = index;
    while (parent[cursor] !== cursor) {
      parent[cursor] = parent[parent[cursor]];
      cursor = parent[cursor];
    }
    return cursor;
  };
  let lattice = false;
  while (true) {
    let best = null;
    for (let i = 0; i < atoms.length; i += 1) {
      for (let j = i + 1; j < atoms.length; j += 1) {
        const room = Math.min(atoms[i].valence - used[i], atoms[j].valence - used[j]);
        if (room < 1) continue;
        const key = pairKey(i, j);
        const current = between.get(key);
        const nextOrder = current ? current.order + 1 : 1;
        if (nextOrder > 3) continue;
        const kind = bondClass(atoms[i], atoms[j]);
        if (!kind) continue;
        let mag = 0.5;
        if (nextOrder === 1) mag += Math.abs(atoms[i].en - atoms[j].en);
        if (nextOrder === 1 && (used[i] < 2 || used[j] < 2)) mag += 0.4;
        if (nextOrder === 1 && find(i) !== find(j)) mag += 0.6;
        mag -= 0.08 * (used[i] + used[j]);
        const closes = (atoms[i].valence > 0 && used[i] + 1 === atoms[i].valence)
          || (atoms[j].valence > 0 && used[j] + 1 === atoms[j].valence);
        if (closes && atoms[i].kind !== atoms[j].kind) mag += SHELL_DRIVE;
        const energy = -mag;
        const existing = nextOrder > 1 ? 1 : 0;
        if (!best
          || energy < best.energy - 1e-12
          || (Math.abs(energy - best.energy) <= 1e-12 && (existing > best.existing
            || (existing === best.existing && (i < best.i || (i === best.i && j < best.j)))))) {
          best = { i, j, key, nextOrder, kind, mag, energy, existing };
        }
      }
    }
    if (!best) break;
    used[best.i] += 1;
    used[best.j] += 1;
    const rootA = find(best.i);
    const rootB = find(best.j);
    if (rootA !== rootB) parent[rootB] = rootA;
    const current = between.get(best.key);
    if (current) {
      current.order = best.nextOrder;
      current.stabilization += best.mag;
    } else {
      const bond = {
        i: best.i,
        j: best.j,
        kind: best.kind,
        order: 1,
        stabilization: best.mag,
      };
      bonds.push(bond);
      between.set(best.key, bond);
    }
    if (best.kind === "ionic" && (atoms[best.i].elementId === "el_halex" || atoms[best.j].elementId === "el_halex")) {
      lattice = true;
    }
  }
  return { bonds, lattice };
}

export function graphSignature(geometry) {
  if (!geometry || !geometry.bonds || geometry.bonds.length === 0) return "";
  const atoms = geometry.atoms.map((atom) => atom.elementId).join(",");
  const bonds = geometry.bonds.map((bond) => {
    const left = Math.min(bond.i, bond.j);
    const right = Math.max(bond.i, bond.j);
    return `${left}.${right}.${bond.order}`;
  }).sort();
  return `${atoms}|${bonds.join(",")}`;
}

// One pressure factor for every phase threshold.
export function pressureFactor(environment) {
  const pressure = Number(environment && environment.pressure);
  const p = Number.isFinite(pressure) ? Math.max(0.01, pressure) : 1;
  return 1 + 0.08 * Math.log10(p);
}

function postingScale(base, environment) {
  const posted = environment && typeof environment === "object" ? environment : { electromagnetic: environment };
  const em = Math.min(2.5, Math.max(0.25, Number(posted.electromagnetic) || 1));
  const emFactor = 0.82 + 0.18 * em;
  return base * pressureFactor(posted) * emFactor;
}

function maxCovalentOrder(a, b) {
  return displayedBondOrder(a, b);
}

function gcd(a, b) {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y) {
    const next = x % y;
    x = y;
    y = next;
  }
  return x || 1;
}

// One recipe for every pair, including an element with itself and metal with
// metal. Counts are the reduced valence ratio, or the charge ratio when the
// electronegativity difference makes the bond ionic. Nothing here is a name.
export function pairRecipe(idA, idB) {
  const rawA = BONDING[idA];
  const rawB = BONDING[idB];
  if (!rawA || !rawB) return null;
  const a = { ...rawA, elementId: idA };
  const b = { ...rawB, elementId: idB };
  const kind = bondClass(a, b);
  if (!kind) return null;
  const order = bondOrder(a, b);
  const energy = bondEnergy(a, b);
  if (!(energy > 0)) return null;
  const polarity = Math.min(1, Math.abs(a.en - b.en) / IONIC_DELTA);
  // 800 stays above 500 K even at 0 bar (the pressure term floors at 0.01)
  // and at the low end of the electromagnetic pin.
  return { kind, order, energy, counts: pairCounts(a, b, kind) };
}

// Stabilization in kelvin. The hold temperature is separate: it is the point
// where the pot stops offering the graph.
export function scoreRecipe(recipe) {
  if (!recipe || !(recipe.energy > 0)) return 0;
  return recipe.energy * ENERGY_SCALE;
}

// K = exp(−E/T), with E = −(stabilization × pin). The pin multiplies E.
export function equilibriumConstant(recipe, environment) {
  const score = scoreRecipe(recipe);
  if (!(score > 0)) return 0;
  const { em, t } = readPosting(environment);
  if (!(t > 0)) return Infinity;
  return Math.exp(score * em / t);
}

function pairCounts(a, b, kind) {
  if (a.elementId === b.elementId) return { [a.elementId]: 2 };
  if (kind === "ionic") {
    const metal = a.kind === "metal" ? a : b;
    const other = metal === a ? b : a;
    const g = gcd(metal.charge || 1, other.ionic || 1);
    return {
      [metal.elementId]: (other.ionic || 1) / g,
      [other.elementId]: (metal.charge || 1) / g,
    };
  }
  const va = Math.max(1, a.valence);
  const vb = Math.max(1, b.valence);
  // A valence of 1 has one site, so the pair is one and one. Water is Hydrol₁Pyron₁.
  if (va === 1 || vb === 1) return { [a.elementId]: 1, [b.elementId]: 1 };
  const g = gcd(va, vb);
  return { [a.elementId]: vb / g, [b.elementId]: va / g };
}

function idealLength(a, b, kind, order, electromagnetic) {
  const orderScale = order === 3 ? 0.78 : order === 2 ? 0.86 : 1;
  const kindScale = kind === "ionic" ? 0.94 : kind === "metallic" ? 1.12 : 1;
  const em = Math.min(2.5, Math.max(0.25, electromagnetic));
  return (a.radius + b.radius) * orderScale * kindScale / Math.pow(em, 0.55);
}

function emptyModel() {
  return {
    impossible: false,
    reason: "",
    shape: "",
    atoms: [],
    bonds: [],
    meanLength: null,
  };
}

// Temperature where this graph stops holding, at the posted pin and pressure.
// A bare atom uses its element ceiling. A bonded graph stays near its coolest
// atom. It climbs toward the hotter atom only when that cool atom is an
// oxidizer (the oxide and salt case). A hydride cap does not inherit a
// ceramic ceiling. The result stays under the conditions slider so heat can
// still break the most refractory graph.
export function holdOf(geometry, environment) {
  const atoms = geometry && geometry.atoms ? geometry.atoms : [];
  if (atoms.length === 0) return 0;
  const ceilings = atoms.map((atom) => {
    const element = ELEMENTS_BY_ID[atom.elementId];
    return element ? element.envelope.tMax : 0;
  });
  const coolest = Math.min(...ceilings);
  const hottest = Math.max(...ceilings);
  if (!geometry.bonds || geometry.bonds.length === 0) {
    return Math.round(Math.min(9600, postingScale(coolest, environment)));
  }
  let polarity = 0;
  for (const bond of geometry.bonds) {
    const left = atoms[bond.i];
    const right = atoms[bond.j];
    polarity += Math.abs(left.en - right.en) + 0.15 * ((bond.order || 1) - 1);
  }
  polarity /= geometry.bonds.length;
  const strength = Math.min(1, Math.max(0, (polarity - 0.4) / 1.6));
  const cool = [];
  for (let index = 0; index < ceilings.length; index += 1) {
    if (ceilings[index] === coolest) cool.push(atoms[index]);
  }
  const oxidizer = cool.every((atom) => atom.en >= 3);
  const climb = oxidizer ? strength : 0;
  const raw = Math.min(9000, Math.max(480, coolest + (hottest - coolest) * climb + 180));
  return Math.round(Math.min(9600, postingScale(raw, environment)));
}

export function cohesion(rows, environment) {
  const posted = environment && typeof environment === "object" ? environment : { electromagnetic: environment };
  const em = Number.isFinite(Number(posted.electromagnetic)) ? Number(posted.electromagnetic) : 1;
  const geometry = buildGeometry(rows, em);
  let energy = 0;
  for (const bond of geometry.bonds) energy += bond.stabilization || Math.abs(bond.energy || 0);
  const count = Math.max(1, geometry.atoms.length);
  const perBond = geometry.bonds.length ? energy / geometry.bonds.length : 0;
  const raw = geometry.bonds.length === 0 ? 4000 : 350 + perBond * 900 + (energy / count) * 500;
  return {
    energy,
    limit: postingScale(raw, posted),
    impossible: geometry.impossible,
    shape: geometry.shape,
    atoms: geometry.atoms,
    bonds: geometry.bonds,
  };
}

export function buildGeometry(rows, electromagnetic) {
  const posting = readPosting(electromagnetic);
  const em = posting.em;
  const atoms = [];
  for (const row of rows || []) {
    const spec = BONDING[row.elementId];
    const element = ELEMENTS_BY_ID[row.elementId];
    if (!spec || !element || !(row.count > 0)) continue;
    const rare = row.isotope === "rare";
    for (let n = 0; n < row.count; n += 1) {
      atoms.push({
        elementId: row.elementId,
        name: element.name,
        family: element.family,
        isotope: rare ? "rare" : "common",
        kind: spec.kind,
        valence: spec.valence,
        charge: spec.charge,
        ionic: spec.ionic,
        en: spec.en,
        radius: spec.radius * (rare ? 0.97 : 1),
        lone: spec.lone,
        valenceLeft: Math.max(spec.valence, spec.charge),
        ionicLeft: spec.kind === "metal" ? spec.charge : spec.ionic,
        metalLeft: spec.kind === "metal" ? 8 : 0,
        x: 0,
        y: 0,
        z: 0,
      });
    }
  }
  if (atoms.length === 0) return emptyModel();
  atoms.sort((a, b) => a.elementId.localeCompare(b.elementId) || a.isotope.localeCompare(b.isotope) || a.name.localeCompare(b.name));

  const nobles = atoms.filter((atom) => atom.kind === "noble");
  if (nobles.length > 0 && (nobles.length !== atoms.length || atoms.length > 1)) {
    placeApart(atoms);
    return finish(atoms, [], true, "Nullon does not form a primary bond.", em);
  }

  const linked = linkBonds(atoms);
  const bonds = linked.bonds;
  const parent = atoms.map((_, index) => index);
  const find = (index) => {
    let cursor = index;
    while (parent[cursor] !== cursor) {
      parent[cursor] = parent[parent[cursor]];
      cursor = parent[cursor];
    }
    return cursor;
  };
  for (const bond of bonds) {
    const a = find(bond.i);
    const b = find(bond.j);
    if (a !== b) parent[b] = a;
  }
  const components = new Set(atoms.map((_, index) => find(index)));
  const impossible = atoms.length > 1 && components.size > 1;
  const reason = impossible ? "No primary bond joins every atom into one molecule." : "";
  layout(atoms, bonds, em);
  return finish(atoms, bonds, impossible, reason, em, linked.lattice, posting);
}

function finish(atoms, bonds, impossible, reason, em, lattice = false, posting = null) {
  const environment = posting ? posting.posted : { electromagnetic: em, temperature: 290 };
  for (const bond of bonds) {
    bond.length = idealLength(atoms[bond.i], atoms[bond.j], bond.kind, bond.order, em);
    bond.label = bondLabel(bond.kind, bond.order);
    if (!(bond.stabilization > 0)) bond.stabilization = 0.5 * bond.order + Math.abs(atoms[bond.i].en - atoms[bond.j].en);
    bond.energy = -bond.stabilization * ENERGY_SCALE;
    bond.occupancy = occupancyOf(bond.energy, environment);
  }
  const meanLength = bonds.length
    ? bonds.reduce((sum, bond) => sum + bond.length, 0) / bonds.length
    : null;
  const occupancy = bonds.length
    ? bonds.reduce((sum, bond) => sum + bond.occupancy, 0) / bonds.length
    : 0;
  const shape = impossible && atoms.length > 1 ? "Fragments" : shapeName(atoms, bonds);
  return {
    impossible,
    reason,
    shape,
    lattice: Boolean(lattice),
    occupancy,
    energy: bonds.reduce((sum, bond) => sum + bond.energy, 0) * (posting ? posting.em : em),
    atoms: atoms.map((atom) => ({
      elementId: atom.elementId,
      name: atom.name,
      family: atom.family,
      isotope: atom.isotope,
      kind: atom.kind,
      valence: atom.valence,
      charge: atom.charge,
      ionic: atom.ionic,
      en: atom.en,
      radius: atom.radius,
      x: atom.x,
      y: atom.y,
      z: atom.z,
    })),
    bonds: bonds.map((bond) => ({
      i: bond.i,
      j: bond.j,
      kind: bond.kind,
      order: bond.order,
      label: bond.label,
      length: bond.length,
      energy: bond.energy,
      stabilization: bond.stabilization,
      occupancy: bond.occupancy,
    })),
    meanLength,
  };
}

function valenceRoom(geometry, index) {
  const atom = geometry.atoms[index];
  if (!atom || !(atom.valence > 0)) return 0;
  const used = geometry.bonds.reduce((sum, bond) => (
    sum + ((bond.i === index || bond.j === index) ? bond.order : 0)
  ), 0);
  return atom.valence - used;
}

export function withBonds(geometry, specs, environment) {
  const posting = readPosting(environment || { electromagnetic: 1, temperature: 290 });
  const atoms = geometry.atoms;
  const bonds = [];
  let lattice = false;
  for (const spec of specs || []) {
    const i = spec.i;
    const j = spec.j;
    const order = spec.order;
    if (!(order > 0) || !atoms[i] || !atoms[j]) continue;
    const kind = bondClass(atoms[i], atoms[j]);
    if (!kind) continue;
    let stabilization = 0.5 * order + (order > 0 ? Math.abs(atoms[i].en - atoms[j].en) : 0);
    bonds.push({ i, j, kind, order, stabilization });
    if (kind === "ionic" && (atoms[i].elementId === "el_halex" || atoms[j].elementId === "el_halex")) lattice = true;
  }
  const next = finish(atoms, bonds, geometry.impossible, geometry.reason, posting.em, lattice, posting);
  next.atoms = next.atoms.map((atom, index) => ({ ...atom, x: atoms[index].x, y: atoms[index].y, z: atoms[index].z }));
  return next;
}

export function toggleBond(geometry, i, j, environment) {
  const a = Math.min(i, j);
  const b = Math.max(i, j);
  if (a === b || !geometry.atoms[a] || !geometry.atoms[b]) return geometry;
  const existing = geometry.bonds.find((bond) => Math.min(bond.i, bond.j) === a && Math.max(bond.i, bond.j) === b);
  const specs = geometry.bonds
    .filter((bond) => bond !== existing)
    .map((bond) => ({ i: bond.i, j: bond.j, order: bond.order }));
  if (!existing) {
    if (valenceRoom(geometry, a) < 1 || valenceRoom(geometry, b) < 1) return geometry;
    specs.push({ i: a, j: b, order: 1 });
  }
  return withBonds(geometry, specs, environment);
}

function openTetraCounts(atoms, bonds) {
  if (atoms.length < 5 || bonds.length < 8) return false;
  const adj = adjacencyOf(atoms.length, bonds);
  const color = new Map([[0, 0]]);
  const queue = [0];
  while (queue.length) {
    const current = queue.shift();
    for (const next of adj[current]) {
      if (!color.has(next)) {
        color.set(next, 1 - color.get(current));
        queue.push(next);
      } else if (color.get(next) === color.get(current)) return false;
    }
  }
  if (color.size !== atoms.length) return false;
  const sizes = [0, 0];
  for (const tone of color.values()) sizes[tone] += 1;
  return sizes.includes(4) && sizes.includes(3);
}

function shapeName(atoms, bonds) {
  if (atoms.length === 1) return "Single atom";
  if (atoms.length === 2) return "Linear";
  if (bonds.length >= atoms.length + 2 && openTetraCounts(atoms, bonds)) return "Open tetrahedron";
  const cycles = findCycles(atoms.length, bonds);
  const long = cycles.filter((cycle) => cycle.length >= 5);
  if (long.length >= 2) {
    const share = long[0].filter((index) => long[1].includes(index)).length;
    if (share >= 2) return "Fused ring";
  }
  if (long.length >= 1) {
    const cycle = long.slice().sort((a, b) => b.length - a.length || a[0] - b[0])[0];
    const firstId = atoms[cycle[0]].elementId;
    const secondId = atoms[cycle[1]].elementId;
    const alternating = firstId !== secondId && cycle.length % 2 === 0 && cycle.every((index, order) => (
      atoms[index].elementId === (order % 2 === 0 ? firstId : secondId)
    ));
    const leaves = atoms.length > cycle.length;
    if (alternating && leaves && cycle.some((index, order) => atoms[index].valence >= 4 && atoms[cycle[(order + 1) % cycle.length]].valence === 2)) {
      return "Crown";
    }
    return "Ring";
  }
  const adj = adjacencyOf(atoms.length, bonds);
  const hubs = atoms.map((_, index) => index).filter((index) => adj[index].length >= 4);
  if (hubs.length === 2) {
    const bridge = atoms.findIndex((_, index) => adj[index].includes(hubs[0]) && adj[index].includes(hubs[1]) && adj[index].length === 2);
    if (bridge >= 0) return "Bridged";
  }
  if (bonds.length >= 8) {
    const color = new Map([[0, 0]]);
    const queue = [0];
    let odd = false;
    while (queue.length && !odd) {
      const current = queue.shift();
      for (const next of adj[current]) {
        if (!color.has(next)) {
          color.set(next, 1 - color.get(current));
          queue.push(next);
        } else if (color.get(next) === color.get(current)) odd = true;
      }
    }
    if (!odd && color.size === atoms.length) {
      const sizes = [0, 0];
      for (const tone of color.values()) sizes[tone] += 1;
      if (sizes.includes(4) && sizes.includes(3)) return "Open tetrahedron";
    }
  }
  const spine = atoms.map((_, index) => index).filter((index) => adj[index].length > 1);
  if (spine.length >= 2 && spine.every((index) => adj[index].filter((next) => spine.includes(next)).length <= 2)) {
    const ends = spine.filter((index) => adj[index].filter((next) => spine.includes(next)).length === 1);
    if (ends.length === 2 && atoms.length > spine.length) return "Chain";
  }
  const neighbors = atoms.map(() => []);
  for (const bond of bonds) {
    neighbors[bond.i].push(bond.j);
    neighbors[bond.j].push(bond.i);
  }
  let root = 0;
  for (let i = 1; i < atoms.length; i += 1) {
    const richer = neighbors[i].length > neighbors[root].length;
    const tie = neighbors[i].length === neighbors[root].length;
    const preferNonmetal = tie && atoms[root].kind === "metal" && atoms[i].kind !== "metal";
    if (richer || preferNonmetal) root = i;
  }
  const local = vsepr(neighbors[root].length, steerFor(atoms[root], neighbors[root].length));
  const degrees = neighbors.map((list) => list.length);
  const path = bonds.length === atoms.length - 1 && degrees.every((degree) => degree <= 2);
  if (path) {
    const bent = atoms.some((atom, index) => degrees[index] === 2 && steerFor(atom, 2) > 0);
    return bent ? local : "Linear";
  }
  return local;
}

function steerFor(atom, bondCount) {
  const unused = atom.kind === "metal" ? 0 : Math.max(0, atom.valenceLeft);
  const steric = Math.min(Math.max(bondCount, 4), bondCount + atom.lone + unused);
  return Math.max(0, steric - bondCount);
}

function vsepr(neighbors, lone) {
  const steric = neighbors + lone;
  if (neighbors === 2 && steric === 2) return "Linear";
  if (neighbors === 2 && steric === 3) return "Bent";
  if (neighbors === 2 && steric === 4) return "Bent";
  if (neighbors === 2 && steric === 5) return "Linear";
  if (neighbors === 3 && steric === 3) return "Trigonal planar";
  if (neighbors === 3 && steric === 4) return "Trigonal pyramidal";
  if (neighbors === 3 && steric === 5) return "T-shaped";
  if (neighbors === 4 && steric === 4) return "Tetrahedral";
  if (neighbors === 4 && steric === 5) return "Seesaw";
  if (neighbors === 4 && steric === 6) return "Square planar";
  if (neighbors === 5 && steric === 5) return "Trigonal bipyramidal";
  if (neighbors === 6) return "Octahedral";
  if (neighbors >= 7) return "Cluster";
  return "Branched";
}

function placeApart(atoms) {
  atoms.forEach((atom, index) => {
    atom.x = (index - (atoms.length - 1) / 2) * 1.8;
    atom.y = 0;
    atom.z = 0;
  });
}

function layout(atoms, bonds, em) {
  if (atoms.length === 1 || bonds.length === 0) {
    placeApart(atoms);
    return;
  }
  const groups = new Map();
  const seen = new Set();
  const adjacency = atoms.map(() => []);
  for (const bond of bonds) {
    adjacency[bond.i].push(bond.j);
    adjacency[bond.j].push(bond.i);
    bond.length = idealLength(atoms[bond.i], atoms[bond.j], bond.kind, bond.order, em);
  }
  for (let start = 0; start < atoms.length; start += 1) {
    if (seen.has(start)) continue;
    const group = [];
    const queue = [start];
    seen.add(start);
    while (queue.length) {
      const current = queue.shift();
      group.push(current);
      for (const next of adjacency[current]) {
        if (!seen.has(next)) {
          seen.add(next);
          queue.push(next);
        }
      }
    }
    groups.set(start, group);
  }

  let cursor = 0;
  for (const group of groups.values()) {
    const localBonds = bonds.filter((bond) => group.includes(bond.i) && group.includes(bond.j));
    embedGroup(atoms, group, localBonds);
    let minX = Infinity;
    let maxX = -Infinity;
    for (const index of group) {
      minX = Math.min(minX, atoms[index].x);
      maxX = Math.max(maxX, atoms[index].x);
    }
    const shift = cursor - minX;
    for (const index of group) atoms[index].x += shift;
    cursor += maxX - minX + 1.6;
  }
  recenter(atoms);
}

function findCycles(atomCount, bonds) {
  const adj = Array.from({ length: atomCount }, () => []);
  for (const bond of bonds) {
    adj[bond.i].push(bond.j);
    adj[bond.j].push(bond.i);
  }
  for (const list of adj) list.sort((a, b) => a - b);
  const found = [];
  for (let start = 0; start < atomCount; start += 1) {
    const path = [start];
    const used = new Set([start]);
    const walk = (current) => {
      for (const next of adj[current]) {
        if (next === start && path.length >= 3 && path.length <= 8) {
          if (path.every((node, index) => index === 0 || node > start) && path[1] < path[path.length - 1]) {
            found.push(path.slice());
          }
        } else if (next > start && !used.has(next) && path.length < 8) {
          used.add(next);
          path.push(next);
          walk(next);
          path.pop();
          used.delete(next);
        }
      }
    };
    walk(start);
  }
  return found;
}

function bondLengthOf(bonds, i, j) {
  const bond = bonds.find((item) => (item.i === i && item.j === j) || (item.i === j && item.j === i));
  return bond && bond.length ? bond.length : 1;
}

function placeRegular(atoms, cycle, bonds) {
  const count = cycle.length;
  let length = 0;
  for (let index = 0; index < count; index += 1) length += bondLengthOf(bonds, cycle[index], cycle[(index + 1) % count]);
  length /= count;
  const radius = length / (2 * Math.sin(Math.PI / count));
  cycle.forEach((atomIndex, order) => {
    const angle = -Math.PI / 2 + order * (2 * Math.PI / count);
    atoms[atomIndex].x = radius * Math.cos(angle);
    atoms[atomIndex].y = radius * Math.sin(angle);
    atoms[atomIndex].z = 0;
  });
}

function rotate2(x, y, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [x * c - y * s, x * s + y * c];
}

function placeNextRing(atoms, cycle, placed, bonds) {
  const count = cycle.length;
  const directions = [cycle, cycle.slice().reverse()];
  let ordered = null;
  for (const direction of directions) {
    for (let shift = 0; shift < direction.length; shift += 1) {
      const rotated = direction.slice(shift).concat(direction.slice(0, shift));
      if (placed.has(rotated[0]) && placed.has(rotated[1]) && !placed.has(rotated[2])) {
        ordered = rotated;
        break;
      }
    }
    if (ordered) break;
  }
  if (!ordered) return false;
  const origin = atoms[ordered[0]];
  const next = atoms[ordered[1]];
  let dx = next.x - origin.x;
  let dy = next.y - origin.y;
  let cx = 0;
  let cy = 0;
  for (const index of placed) {
    cx += atoms[index].x;
    cy += atoms[index].y;
  }
  cx /= placed.size;
  cy /= placed.size;
  const midX = (origin.x + next.x) / 2 - cx;
  const midY = (origin.y + next.y) / 2 - cy;
  const turn = 2 * Math.PI / count;
  const left = rotate2(dx, dy, turn);
  const right = rotate2(dx, dy, -turn);
  const angle = left[0] * midX + left[1] * midY >= right[0] * midX + right[1] * midY ? turn : -turn;
  let px = next.x;
  let py = next.y;
  for (let index = 2; index < ordered.length; index += 1) {
    const stepped = rotate2(dx, dy, angle);
    const edge = bondLengthOf(bonds, ordered[index - 1], ordered[index]);
    const span = Math.hypot(stepped[0], stepped[1]) || 1;
    dx = stepped[0] / span * edge;
    dy = stepped[1] / span * edge;
    const atomIndex = ordered[index];
    atoms[atomIndex].x = px + dx;
    atoms[atomIndex].y = py + dy;
    atoms[atomIndex].z = 0;
    px = atoms[atomIndex].x;
    py = atoms[atomIndex].y;
    placed.add(atomIndex);
  }
  return true;
}

function adjacencyOf(atomCount, bonds) {
  const adj = Array.from({ length: atomCount }, () => []);
  for (const bond of bonds) {
    adj[bond.i].push(bond.j);
    adj[bond.j].push(bond.i);
  }
  return adj;
}

function placeFans(atoms, group, bonds, placed) {
  const adj = adjacencyOf(atoms.length, bonds);
  let guard = group.length * 3;
  while (placed.size < group.length && guard > 0) {
    guard -= 1;
    let progressed = false;
    for (const parent of group) {
      if (!placed.has(parent)) continue;
      const kids = adj[parent].filter((index) => !placed.has(index)).sort((a, b) => a - b);
      if (!kids.length) continue;
      const siblings = adj[parent].filter((index) => placed.has(index));
      let dx = 0;
      let dy = 0;
      const here = atoms[parent];
      for (const index of siblings) {
        dx += here.x - atoms[index].x;
        dy += here.y - atoms[index].y;
      }
      if (siblings.length === 0) {
        dx = 1;
        dy = 0;
      }
      const base = Math.atan2(dy, dx);
      const spread = kids.length === 1 ? 0 : 0.65;
      kids.forEach((index, order) => {
        const angle = base + (order - (kids.length - 1) / 2) * spread;
        const length = bondLengthOf(bonds, parent, index);
        atoms[index].x = here.x + Math.cos(angle) * length;
        atoms[index].y = here.y + Math.sin(angle) * length;
        atoms[index].z = 0;
        placed.add(index);
      });
      progressed = true;
    }
    if (!progressed) break;
  }
  return placed.size === group.length;
}

function placeStar(atoms, group, bonds) {
  const adj = adjacencyOf(atoms.length, bonds);
  const hubs = group.filter((index) => adj[index].length >= 3);
  if (hubs.length !== 1) return false;
  const hub = hubs[0];
  const leaves = group.filter((index) => index !== hub).sort((a, b) => a - b);
  if (!leaves.every((index) => adj[index].length === 1)) return false;
  atoms[hub].x = 0;
  atoms[hub].y = 0;
  atoms[hub].z = 0;
  const dirs = directionsFor(leaves.length, 0);
  leaves.forEach((index, order) => {
    const dir = dirs[Math.min(order, dirs.length - 1)] || [1, 0, 0];
    const length = bondLengthOf(bonds, hub, index);
    atoms[index].x = dir[0] * length;
    atoms[index].y = dir[1] * length;
    atoms[index].z = dir[2] * length;
  });
  return true;
}

function placeChain(atoms, group, bonds) {
  const adj = adjacencyOf(atoms.length, bonds);
  const spine = group.filter((index) => adj[index].length > 1).sort((a, b) => a - b);
  if (spine.length < 2) return false;
  const spineSet = new Set(spine);
  const spineNeighbors = (index) => adj[index].filter((next) => spineSet.has(next));
  const ends = spine.filter((index) => spineNeighbors(index).length === 1);
  if (ends.length !== 2) return false;
  const start = Math.min(...ends);
  const ordered = [start];
  const seen = new Set([start]);
  while (ordered.length < spine.length) {
    const next = spineNeighbors(ordered[ordered.length - 1]).find((index) => !seen.has(index));
    if (next == null) return false;
    seen.add(next);
    ordered.push(next);
  }
  const span = bondLengthOf(bonds, ordered[0], ordered[1]);
  ordered.forEach((index, order) => {
    atoms[index].x = order * span * 0.88;
    atoms[index].y = (order % 2 === 0 ? 0.42 : -0.42) * span;
    atoms[index].z = 0;
  });
  const placed = new Set(ordered);
  return placeFans(atoms, group, bonds, placed);
}

function placeBridged(atoms, group, bonds) {
  const adj = adjacencyOf(atoms.length, bonds);
  const hubs = group.filter((index) => adj[index].length >= 4).sort((a, b) => a - b);
  if (hubs.length !== 2) return false;
  const bridge = group.find((index) => adj[index].includes(hubs[0]) && adj[index].includes(hubs[1]) && adj[index].length === 2);
  if (bridge == null) return false;
  const span = bondLengthOf(bonds, hubs[0], bridge);
  atoms[hubs[0]].x = -span;
  atoms[hubs[0]].y = 0;
  atoms[hubs[0]].z = 0;
  atoms[bridge].x = 0;
  atoms[bridge].y = 0;
  atoms[bridge].z = 0;
  atoms[hubs[1]].x = span;
  atoms[hubs[1]].y = 0;
  atoms[hubs[1]].z = 0;
  const dirs = directionsFor(4, 0);
  for (const hub of hubs) {
    const toward = normalize([
      atoms[bridge].x - atoms[hub].x,
      atoms[bridge].y - atoms[hub].y,
      atoms[bridge].z - atoms[hub].z,
    ]);
    const rotation = rotationFromTo(dirs[0], toward);
    const leaves = adj[hub].filter((index) => index !== bridge).sort((a, b) => a - b);
    leaves.forEach((index, order) => {
      const local = dirs[order + 1] || dirs[dirs.length - 1];
      const world = transform(rotation, local);
      const length = bondLengthOf(bonds, hub, index);
      atoms[index].x = atoms[hub].x + world[0] * length;
      atoms[index].y = atoms[hub].y + world[1] * length;
      atoms[index].z = atoms[hub].z + world[2] * length;
    });
  }
  return true;
}

function placeOpenTetra(atoms, group, bonds) {
  if (bonds.length < 8) return false;
  const adj = adjacencyOf(atoms.length, bonds);
  const color = new Map();
  const start = group[0];
  color.set(start, 0);
  const queue = [start];
  while (queue.length) {
    const current = queue.shift();
    for (const next of adj[current]) {
      if (!group.includes(next)) continue;
      if (!color.has(next)) {
        color.set(next, 1 - color.get(current));
        queue.push(next);
      } else if (color.get(next) === color.get(current)) return false;
    }
  }
  if (color.size !== group.length) return false;
  const parts = [[], []];
  for (const index of group) parts[color.get(index)].push(index);
  parts.forEach((part) => part.sort((a, b) => a - b));
  const four = parts.find((part) => part.length === 4);
  const three = parts.find((part) => part.length === 3);
  if (!four || !three) return false;
  const verts = [
    [1, 1, 1],
    [1, -1, -1],
    [-1, 1, -1],
    [-1, -1, 1],
  ].map((point) => normalize(point));
  const faces = [[0, 1, 2], [0, 1, 3], [0, 2, 3]];
  const scale = bondLengthOf(bonds, four[0], three[0]);
  four.forEach((index, order) => {
    atoms[index].x = verts[order][0] * scale * 0.95;
    atoms[index].y = verts[order][1] * scale * 0.95;
    atoms[index].z = verts[order][2] * scale * 0.95;
  });
  three.forEach((index, order) => {
    const face = faces[order];
    const normal = normalize([
      verts[face[0]][0] + verts[face[1]][0] + verts[face[2]][0],
      verts[face[0]][1] + verts[face[1]][1] + verts[face[2]][1],
      verts[face[0]][2] + verts[face[1]][2] + verts[face[2]][2],
    ]);
    atoms[index].x = normal[0] * scale * 1.35;
    atoms[index].y = normal[1] * scale * 1.35;
    atoms[index].z = normal[2] * scale * 1.35;
  });
  return true;
}

function placeMotif(atoms, group, bonds) {
  if (group.length < 3 || bonds.length === 0) return false;
  if (bonds.length >= group.length + 2 && placeOpenTetra(atoms, group, bonds)) return true;
  const rings = findCycles(atoms.length, bonds).filter((cycle) => cycle.length >= 5 && cycle.every((index) => group.includes(index)));
  if (rings.length) {
    rings.sort((a, b) => b.length - a.length || a[0] - b[0]);
    const placed = new Set();
    placeRegular(atoms, rings[0], bonds);
    rings[0].forEach((index) => placed.add(index));
    for (let index = 1; index < rings.length; index += 1) {
      const shared = rings[index].filter((atomIndex) => placed.has(atomIndex)).length;
      if (shared >= 2) placeNextRing(atoms, rings[index], placed, bonds);
    }
    return placeFans(atoms, group, bonds, placed);
  }
  if (placeBridged(atoms, group, bonds)) return true;
  if (placeStar(atoms, group, bonds)) return true;
  if (placeChain(atoms, group, bonds)) return true;
  if (placeOpenTetra(atoms, group, bonds)) return true;
  return false;
}

function embedGroup(atoms, group, bonds) {
  if (placeMotif(atoms, group, bonds)) return;
  const indexOf = new Map(group.map((index, order) => [index, order]));
  const adjacency = group.map(() => []);
  for (const bond of bonds) {
    adjacency[indexOf.get(bond.i)].push(bond);
    adjacency[indexOf.get(bond.j)].push(bond);
  }

  let root = group[0];
  for (const index of group) {
    const here = adjacency[indexOf.get(index)].length;
    const there = adjacency[indexOf.get(root)].length;
    const prefer = here === there && atoms[root].kind === "metal" && atoms[index].kind !== "metal";
    if (here > there || prefer) root = index;
  }
  const placed = new Set();
  atoms[root].x = 0;
  atoms[root].y = 0;
  atoms[root].z = 0;
  placed.add(root);
  const queue = [root];
  while (queue.length) {
    const current = queue.shift();
    const bonded = adjacency[indexOf.get(current)];
    const open = bonded.filter((bond) => !placed.has(bond.i === current ? bond.j : bond.i));
    if (open.length === 0) {
      for (const bond of bonded) {
        const other = bond.i === current ? bond.j : bond.i;
        if (!queue.includes(other) && placed.has(other)) continue;
      }
      continue;
    }
    const parentBond = bonded.find((bond) => {
      const other = bond.i === current ? bond.j : bond.i;
      return placed.has(other) && other !== current;
    });
    const bondCount = open.length + (parentBond ? 1 : 0);
    const steer = steerFor(atoms[current], bondCount) + (atoms[current].kind === "metal" && bondCount === 3 ? 1 : 0);
    const dirs = directionsFor(bondCount, steer);
    const bondSlots = dirs.slice(Math.min(steer, Math.max(0, dirs.length - bondCount)));
    let slot = 0;
    let rotation = identity();
    if (parentBond) {
      const parent = parentBond.i === current ? parentBond.j : parentBond.i;
      const toward = normalize([
        atoms[parent].x - atoms[current].x,
        atoms[parent].y - atoms[current].y,
        atoms[parent].z - atoms[current].z,
      ]);
      rotation = rotationFromTo(bondSlots[0] || [1, 0, 0], toward);
      slot = 1;
    }
    for (const bond of open) {
      const other = bond.i === current ? bond.j : bond.i;
      const local = bondSlots[Math.min(slot, bondSlots.length - 1)] || [1, 0, 0];
      const world = transform(rotation, local);
      const length = bond.length || 1;
      atoms[other].x = atoms[current].x + world[0] * length;
      atoms[other].y = atoms[current].y + world[1] * length;
      atoms[other].z = atoms[current].z + world[2] * length;
      placed.add(other);
      queue.push(other);
      slot += 1;
    }
  }

  const snapshot = group.map((index) => [atoms[index].x, atoms[index].y, atoms[index].z]);
  const before = minAngle(atoms, bonds);
  for (let iter = 0; iter < 10; iter += 1) {
    for (const bond of bonds) {
      const a = atoms[bond.i];
      const b = atoms[bond.j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dz = b.z - a.z;
      const dist = Math.hypot(dx, dy, dz) || 1e-6;
      const shift = ((dist - bond.length) / dist) * 0.18;
      a.x += dx * shift;
      a.y += dy * shift;
      a.z += dz * shift;
      b.x -= dx * shift;
      b.y -= dy * shift;
      b.z -= dz * shift;
    }
  }
  if (before > 70 && minAngle(atoms, bonds) < 40) {
    group.forEach((index, order) => {
      atoms[index].x = snapshot[order][0];
      atoms[index].y = snapshot[order][1];
      atoms[index].z = snapshot[order][2];
    });
  }
}

function minAngle(atoms, bonds) {
  const neighbors = atoms.map(() => []);
  for (const bond of bonds) {
    neighbors[bond.i].push(bond.j);
    neighbors[bond.j].push(bond.i);
  }
  let worst = 180;
  for (let center = 0; center < atoms.length; center += 1) {
    const list = neighbors[center];
    for (let a = 0; a < list.length; a += 1) {
      for (let b = a + 1; b < list.length; b += 1) {
        const va = [
          atoms[list[a]].x - atoms[center].x,
          atoms[list[a]].y - atoms[center].y,
          atoms[list[a]].z - atoms[center].z,
        ];
        const vb = [
          atoms[list[b]].x - atoms[center].x,
          atoms[list[b]].y - atoms[center].y,
          atoms[list[b]].z - atoms[center].z,
        ];
        const denom = Math.hypot(...va) * Math.hypot(...vb) || 1;
        const dot = (va[0] * vb[0] + va[1] * vb[1] + va[2] * vb[2]) / denom;
        const angle = Math.acos(Math.min(1, Math.max(-1, dot))) * (180 / Math.PI);
        worst = Math.min(worst, angle);
      }
    }
  }
  return worst;
}

function directionsFor(bondCount, lone) {
  const steric = Math.min(8, Math.max(bondCount, bondCount + lone));
  if (steric <= 1) return [[1, 0, 0]];
  if (steric === 2) return [[1, 0, 0], [-1, 0, 0]];
  if (steric === 3) {
    return [
      [1, 0, 0],
      [-0.5, 0.86602540378, 0],
      [-0.5, -0.86602540378, 0],
    ];
  }
  if (steric === 4) {
    const s = 1 / Math.sqrt(3);
    return [
      [s, s, s],
      [s, -s, -s],
      [-s, s, -s],
      [-s, -s, s],
    ];
  }
  if (steric === 5) {
    return [
      [0, 1, 0],
      [0, -1, 0],
      [1, 0, 0],
      [-0.5, 0, 0.86602540378],
      [-0.5, 0, -0.86602540378],
    ];
  }
  if (steric === 6) {
    return [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1],
    ];
  }
  const points = [];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < steric; i += 1) {
    const y = 1 - (i / (steric - 1)) * 2;
    const ring = Math.sqrt(1 - y * y);
    const theta = golden * i;
    points.push([Math.cos(theta) * ring, y, Math.sin(theta) * ring]);
  }
  return points;
}

function recenter(atoms) {
  const c = atoms.reduce((sum, atom) => [sum[0] + atom.x, sum[1] + atom.y, sum[2] + atom.z], [0, 0, 0]);
  c[0] /= atoms.length;
  c[1] /= atoms.length;
  c[2] /= atoms.length;
  for (const atom of atoms) {
    atom.x -= c[0];
    atom.y -= c[1];
    atom.z -= c[2];
  }
}

function normalize(v) {
  const m = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / m, v[1] / m, v[2] / m];
}

function identity() {
  return [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
}

function transform(matrix, v) {
  return [
    matrix[0][0] * v[0] + matrix[0][1] * v[1] + matrix[0][2] * v[2],
    matrix[1][0] * v[0] + matrix[1][1] * v[1] + matrix[1][2] * v[2],
    matrix[2][0] * v[0] + matrix[2][1] * v[1] + matrix[2][2] * v[2],
  ];
}

function rotationFromTo(from, to) {
  const a = normalize(from);
  const b = normalize(to);
  const c = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  if (c > 0.9999) return identity();
  if (c < -0.9999) {
    const axis = Math.abs(a[0]) < 0.9 ? normalizeVec(cross(a, [1, 0, 0])) : normalizeVec(cross(a, [0, 1, 0]));
    return rotationAround(axis, Math.PI);
  }
  const v = cross(a, b);
  const k = 1 / (1 + c);
  return [
    [c + v[0] * v[0] * k, v[0] * v[1] * k - v[2], v[0] * v[2] * k + v[1]],
    [v[1] * v[0] * k + v[2], c + v[1] * v[1] * k, v[1] * v[2] * k - v[0]],
    [v[2] * v[0] * k - v[1], v[2] * v[1] * k + v[0], c + v[2] * v[2] * k],
  ];
}

function normalizeVec(v) {
  return normalize(v);
}

function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function rotationAround(axis, angle) {
  const [x, y, z] = axis;
  const co = Math.cos(angle);
  const si = Math.sin(angle);
  const ic = 1 - co;
  return [
    [co + x * x * ic, x * y * ic - z * si, x * z * ic + y * si],
    [y * x * ic + z * si, co + y * y * ic, y * z * ic - x * si],
    [z * x * ic - y * si, z * y * ic + x * si, co + z * z * ic],
  ];
}

for (const id of Object.keys(ELEMENTS_BY_ID)) {
  if (!BONDING[id]) throw new Error(`${id} has no bonding record.`);
}
