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
function linkBonds(atoms) {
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

// Stabilization in kelvin. There is no temperature ceiling.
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

export function cohesion(rows, environment) {
  const posted = environment && typeof environment === "object" ? environment : { electromagnetic: environment };
  const em = Number.isFinite(Number(posted.electromagnetic)) ? Number(posted.electromagnetic) : 1;
  const geometry = buildGeometry(rows, em);
  let energy = 0;
  for (const bond of geometry.bonds) energy += bond.stabilization || Math.abs(bond.energy || 0);
  const count = Math.max(1, geometry.atoms.length);
  const perBond = geometry.bonds.length ? energy / geometry.bonds.length : 0;
  const raw = geometry.bonds.length === 0 ? 4000 : 350 + perBond * 900 + (energy / count) * 500;
  return { energy, limit: postingScale(raw, posted), impossible: geometry.impossible };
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

function shapeName(atoms, bonds) {
  if (atoms.length === 1) return "Single atom";
  if (atoms.length === 2) return "Linear";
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

function embedGroup(atoms, group, bonds) {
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
