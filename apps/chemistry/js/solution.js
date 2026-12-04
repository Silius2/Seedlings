// One pot. Charged masses become moles, then the pot settles in three layers.
//
// 1. Standard state. A lone element is the material you get for nothing:
//    Hydrol, Fulmin, Pyron, and Halex pair up while they are cool enough.
//    Metals, nobles, and network solids stay elemental.
// 2. Basic fabrication. Listed basics (salts, water, oxides, Hullbond, and
//    the other ordinary solids) form from whatever atoms are present, in
//    affinity order, while the posting is below their split. The formula is
//    the compound's small counts. Leftover atoms stay in their standard state.
//    Water is one Hydrol and one Pyron. Salts, oxides, and Hullbond keep the
//    counts the chemistry asks for: a 1:1 salt stays 1:1, and Ferron halide
//    stays one Ferron to two Halex. Spare metals, with no listed compound of
//    their own, make one equimolar alloy — Auric with Galvan is Auric·Galvan,
//    and the extra Galvan stays Galvan. A kilogram ratio is never a subscript.
//    Bindor does not sit beside a metal. Match cell (Voltis) and Tracebind
//    (Auric) form first. A metal still left is taken one-for-one.
// 3. Advanced processes. These molecules form only inside a process window
//    and come apart outside it. Dense plate needs at least 700 K and 50 bar.
//    Aether wire is one Aetherine and one Cuprel, and only at or below 78 K.
//    Warmer, those metals are the ordinary alloy. A formula you charged
//    yourself is kept while it holds and returns to the basic pieces when
//    it does not.
//
// Nothing is flagged unstable or impossible. Stronger electromagnetic
// interaction and higher pressure hold a listed bond a little further.
// Atomic masses are the real analogues, with Hydrol as 1.

import { ELEMENTS_BY_ID, SHARED_BY_ID } from "./atlas.js";
import { cohesion } from "./geometry.js";

const ATOM = Object.freeze({
  el_hydrol: Object.freeze({ mass: 1, state: "dimer", split: 3200 }),
  el_nullon: Object.freeze({ mass: 4, state: "noble" }),
  el_voltis: Object.freeze({ mass: 7, state: "metal" }),
  el_lattis: Object.freeze({ mass: 9, state: "metal" }),
  el_carbex: Object.freeze({ mass: 12, state: "network" }),
  el_fulmin: Object.freeze({ mass: 14, state: "dimer", split: 4000 }),
  el_pyron: Object.freeze({ mass: 16, state: "dimer", split: 3000 }),
  el_halex: Object.freeze({ mass: 19, state: "dimer", split: 1600 }),
  el_galvan: Object.freeze({ mass: 23, state: "metal" }),
  el_thermis: Object.freeze({ mass: 24, state: "metal" }),
  el_siltex: Object.freeze({ mass: 28, state: "network" }),
  el_vitrin: Object.freeze({ mass: 11, state: "network" }),
  el_bindor: Object.freeze({ mass: 31, state: "network" }),
  el_caustis: Object.freeze({ mass: 32, state: "network" }),
  el_cuprel: Object.freeze({ mass: 64, state: "metal" }),
  el_ferron: Object.freeze({ mass: 56, state: "metal" }),
  el_velin: Object.freeze({ mass: 48, state: "metal" }),
  el_cromis: Object.freeze({ mass: 52, state: "metal" }),
  el_argel: Object.freeze({ mass: 108, state: "metal" }),
  el_refrax: Object.freeze({ mass: 184, state: "metal" }),
  el_plumbite: Object.freeze({ mass: 207, state: "metal" }),
  el_aetherine: Object.freeze({ mass: 119, state: "metal" }),
  el_auric: Object.freeze({ mass: 197, state: "metal" }),
  el_umbral: Object.freeze({ mass: 209, state: "metal" }),
});

// affinity: higher binds first. split: temperature where the bond lets go, at
// 1 bar and electromagnetic 1. Real order of thumb: salts, then oxides, then
// the carbide Hullbond, then the softer shared solids.
const COMPOUNDS = Object.freeze([
  compound("Cell salt", { el_voltis: 1, el_halex: 1 }, 100, 1900),
  compound("Galvan halide", { el_galvan: 1, el_halex: 1 }, 98, 1800),
  compound("Lattis halide", { el_lattis: 1, el_halex: 2 }, 96, 1700),
  compound("Thermis halide", { el_thermis: 1, el_halex: 2 }, 94, 1600),
  compound("Water", { el_hydrol: 1, el_pyron: 1 }, 90, 2200),
  compound("Carbex dioxide", { el_carbex: 1, el_pyron: 2 }, 88, 2500),
  compound("Silica", { el_siltex: 1, el_pyron: 2 }, 86, 2000),
  compound("Ferron oxide", { el_ferron: 2, el_pyron: 3 }, 84, 1800),
  compound("Etch bath", { el_caustis: 1, el_hydrol: 3 }, 72, 480),
  compound("Hullbond", { el_ferron: 2, el_carbex: 1 }, 60, 1500),
  compound("Sparlight", { el_lattis: 2, el_carbex: 1 }, 58, 1400),
  compound("Heattile", { el_vitrin: 2, el_siltex: 1 }, 56, 2200),
  compound("Dielectric", { el_galvan: 1, el_vitrin: 2 }, 40, 1200),
  compound("Crack dust", { el_fulmin: 1, el_siltex: 4 }, 38, 450),
  compound("Aether wire", { el_aetherine: 1, el_cuprel: 1 }, 36, 900, { advanced: "cold", ceiling: 78 }),
  compound("Quiet mass", { el_plumbite: 2, el_umbral: 1 }, 34, 2400),
  compound("Dense plate", { el_ferron: 2, el_plumbite: 2, el_umbral: 1 }, 32, 2400),
  compound("Match cell", { el_voltis: 1, el_bindor: 1 }, 92, 1500),
  compound("Cuprel halide", { el_cuprel: 1, el_halex: 1 }, 80, 1400),
  compound("Argel halide", { el_argel: 1, el_halex: 1 }, 70, 1100),
  compound("Ferron halide", { el_ferron: 1, el_halex: 2 }, 55, 1000),
  compound("Tracebind", { el_bindor: 1, el_auric: 1 }, 30, 1100),
].sort((a, b) => b.affinity - a.affinity));

const SUBSCRIPT = ["₀", "₁", "₂", "₃", "₄", "₅", "₆", "₇", "₈", "₉"];

function compound(name, counts, affinity, split, process) {
  return Object.freeze({
    name,
    counts: Object.freeze({ ...counts }),
    affinity,
    split,
    advanced: process?.advanced || "",
    ceiling: process?.ceiling ?? null,
  });
}

function subscript(value) {
  return String(value).replace(/\d/g, (digit) => SUBSCRIPT[digit]);
}

export function compositionOf(choice, assembledRows) {
  if (!choice) {
    return (assembledRows || [])
      .filter((row) => row.count > 0)
      .map((row) => ({
        elementId: row.elementId,
        count: row.count,
        isotope: row.isotope === "rare" ? "rare" : "common",
      }));
  }
  if (choice.startsWith("native:")) {
    const elementId = choice.slice("native:".length);
    if (!ELEMENTS_BY_ID[elementId]) return [];
    return [{ elementId, count: 1, isotope: "common" }];
  }
  if (choice.startsWith("mix:")) {
    return choice.slice(4).split("+").flatMap((part) => {
      const [elementId, countText] = part.split(".");
      const count = Number(countText);
      if (!ELEMENTS_BY_ID[elementId] || !(count > 0)) return [];
      return [{ elementId, count, isotope: "common" }];
    });
  }
  const record = SHARED_BY_ID[choice];
  if (!record) return [];
  return Object.keys(record.counts)
    .sort()
    .map((elementId) => ({ elementId, count: record.counts[elementId], isotope: "common" }));
}

export function molarMass(composition) {
  return composition.reduce((sum, row) => sum + row.count * (ATOM[row.elementId]?.mass || 1), 0);
}

function formatMass(kg) {
  if (!Number.isFinite(kg)) return "0";
  const abs = Math.abs(kg);
  if (abs >= 100) return String(Math.round(kg));
  if (abs >= 10) return String(Math.round(kg * 10) / 10);
  const rounded = Math.round(kg * 1000) / 1000;
  return String(rounded);
}

function formatMoles(moles) {
  if (!Number.isFinite(moles) || moles <= 0) return "";
  if (moles >= 100) return String(Math.round(moles));
  if (moles >= 10) return String(Math.round(moles * 10) / 10);
  return String(Math.round(moles * 100) / 100);
}

function rowsOf(counts) {
  return Object.entries(counts)
    .filter(([, count]) => count > 0)
    .map(([elementId, count]) => ({ elementId, count, isotope: "common" }));
}

function compositionKey(rows) {
  return rows
    .map((row) => `${row.elementId}:${row.count}`)
    .sort()
    .join("|");
}

export function formulaName(composition) {
  const counts = {};
  for (const row of composition) counts[row.elementId] = (counts[row.elementId] || 0) + row.count;
  const matched = COMPOUNDS.find((item) => sameCounts(item.counts, counts));
  if (matched) return matched.name;
  return Object.entries(counts)
    .sort((a, b) => ELEMENTS_BY_ID[a[0]].name.localeCompare(ELEMENTS_BY_ID[b[0]].name))
    .map(([id, count]) => `${ELEMENTS_BY_ID[id].name}${count > 1 ? subscript(count) : ""}`)
    .join(" · ");
}

function sameCounts(expected, actual) {
  const keys = new Set([...Object.keys(expected), ...Object.keys(actual)]);
  for (const key of keys) {
    if ((expected[key] || 0) !== (actual[key] || 0)) return false;
  }
  return true;
}

function bondLimit(split, environment) {
  const em = Math.min(2.5, Math.max(0.25, Number(environment.electromagnetic) || 1));
  const pressure = Math.max(0.01, Number(environment.pressure) || 1);
  const pressureFactor = 1 + 0.08 * Math.log10(pressure);
  const emFactor = 0.82 + 0.18 * em;
  return split * pressureFactor * emFactor;
}

function holds(split, environment) {
  const temperature = Number(environment.temperature);
  if (!Number.isFinite(temperature)) return true;
  return temperature <= bondLimit(split, environment);
}

function forms(item, environment) {
  if (!holds(item.split, environment)) return false;
  if (item.advanced === "cold") {
    const temperature = Number(environment.temperature);
    return Number.isFinite(temperature) && temperature <= item.ceiling;
  }
  return true;
}

// Dense plate and Quiet mass are the same atoms in two arrangements.
// The posting alone decides. Forge heat is 700 K. High pressure is 50 bar.
// Hot and pressed makes the plate. Hot and slack breaks it back apart.
// In the cold, a charged plate stays a plate and charged feedstock stays feedstock.
const FORGE_TEMPERATURE = 700;
const FORGE_PRESSURE = 50;

function compositionCounts(composition) {
  const counts = {};
  for (const row of composition) counts[row.elementId] = (counts[row.elementId] || 0) + row.count;
  return counts;
}

function isDensePlate(composition) {
  const counts = compositionCounts(composition);
  return counts.el_ferron === 2
    && counts.el_plumbite === 2
    && counts.el_umbral === 1
    && Object.keys(counts).length === 3;
}

function elementFormula(composition) {
  const counts = compositionCounts(composition);
  return Object.entries(counts)
    .sort((a, b) => ELEMENTS_BY_ID[a[0]].name.localeCompare(ELEMENTS_BY_ID[b[0]].name))
    .map(([id, count]) => `${ELEMENTS_BY_ID[id].name}${count > 1 ? subscript(count) : ""}`)
    .join(" · ");
}

function platePhase(charges, assembledRows, environment) {
  const temperature = Number(environment.temperature);
  const pressure = Number(environment.pressure);
  const hot = Number.isFinite(temperature) && temperature >= FORGE_TEMPERATURE;
  const pressed = Number.isFinite(pressure) && pressure >= FORGE_PRESSURE;
  if (hot && pressed) return "plate";
  if (hot && !pressed) return "feedstock";
  const charged = (charges || []).some((charge) => isDensePlate(compositionOf(charge.choice, assembledRows)));
  return charged ? "plate" : "feedstock";
}

function pairMatchmaker(spare, posted, made) {
  const bindor = spare.el_bindor || 0;
  if (!(bindor > 1e-8)) return;
  const metals = Object.entries(spare)
    .filter(([elementId, amount]) => amount > 1e-8 && ATOM[elementId]?.state === "metal")
    .sort((a, b) => {
      const reactivity = (ELEMENTS_BY_ID[b[0]].chemical_reactivity || 0) - (ELEMENTS_BY_ID[a[0]].chemical_reactivity || 0);
      if (reactivity !== 0) return reactivity;
      return ELEMENTS_BY_ID[a[0]].name.localeCompare(ELEMENTS_BY_ID[b[0]].name);
    });
  for (const [metalId, metalAmount] of metals) {
    const counts = { el_bindor: 1, [metalId]: 1 };
    const matched = COMPOUNDS.find((item) => sameCounts(item.counts, counts));
    if (matched && !forms(matched, posted)) continue;
    const rows = rowsOf(counts);
    const facts = cohesion(rows, posted.electromagnetic);
    const temperature = Number(posted.temperature);
    const broken = facts.impossible || (Number.isFinite(temperature) && temperature > facts.limit);
    if (broken) continue;
    const least = Math.min(bindor, metalAmount);
    if (!(least > 1e-8)) return;
    spare.el_bindor = bindor - least;
    spare[metalId] = metalAmount - least;
    if (spare.el_bindor < 1e-8) spare.el_bindor = 0;
    if (spare[metalId] < 1e-8) spare[metalId] = 0;
    made.push({
      name: matched ? matched.name : elementFormula(rows),
      counts,
      moles: least,
      mass: (least * molarMass(rows)) / 1000,
    });
    return;
  }
}

export function balanceSolution(charges, assembledRows, environment) {
  const posted = environment || {};
  const inputs = [];
  const moles = {};
  const sources = [];
  for (const charge of charges || []) {
    const mass = Number(charge.mass);
    if (!(mass > 0)) continue;
    const composition = compositionOf(charge.choice, assembledRows);
    if (composition.length === 0) continue;
    const unitMass = molarMass(composition);
    const formulaMoles = (mass * 1000) / unitMass;
    const name = elementFormula(composition);
    const existing = inputs.find((input) => input.name === name);
    if (existing) existing.mass += mass;
    else inputs.push({ name, mass });
    const owned = {};
    for (const row of composition) {
      const atoms = formulaMoles * row.count;
      moles[row.elementId] = (moles[row.elementId] || 0) + atoms;
      owned[row.elementId] = (owned[row.elementId] || 0) + atoms;
    }
    sources.push({ owned, composition });
  }
  if (inputs.length === 0) return { equations: [], products: [], plate: "" };

  const relevant = (moles.el_plumbite || 0) > 0 && (moles.el_umbral || 0) > 0;
  const phase = relevant ? platePhase(charges, assembledRows, posted) : "";

  const sequence = [];
  if (phase === "plate") {
    const dense = COMPOUNDS.find((item) => item.name === "Dense plate");
    if (dense) sequence.push(dense);
  }
  for (const item of COMPOUNDS) {
    if (item.name === "Dense plate") continue;
    sequence.push(item);
  }

  const made = [];
  for (const item of sequence) {
    if (!forms(item, posted)) continue;
    let amount = Infinity;
    for (const [elementId, coeff] of Object.entries(item.counts)) {
      amount = Math.min(amount, (moles[elementId] || 0) / coeff);
    }
    if (!(amount > 1e-9)) continue;
    for (const [elementId, coeff] of Object.entries(item.counts)) {
      moles[elementId] -= amount * coeff;
      if (moles[elementId] < 1e-8) moles[elementId] = 0;
    }
    made.push({ name: item.name, counts: item.counts, moles: amount });
  }

  const spare = { ...moles };
  for (const source of sources) {
    const kept = {};
    for (const [elementId, owned] of Object.entries(source.owned)) {
      const take = Math.min(owned, spare[elementId] || 0);
      if (take > 1e-8) {
        kept[elementId] = take;
        spare[elementId] -= take;
        if (spare[elementId] < 1e-8) spare[elementId] = 0;
      }
    }
    const kinds = Object.keys(kept);
    if (kinds.length === 0) continue;
    if (kinds.length === 1) {
      spare[kinds[0]] = (spare[kinds[0]] || 0) + kept[kinds[0]];
      continue;
    }
    const missing = source.composition.some((row) => !((kept[row.elementId] || 0) > 1e-8));
    if (missing) {
      for (const [elementId, amount] of Object.entries(kept)) {
        spare[elementId] = (spare[elementId] || 0) + amount;
      }
      continue;
    }
    const counts = {};
    for (const row of source.composition) counts[row.elementId] = (counts[row.elementId] || 0) + row.count;
    const rows = rowsOf(counts);
    const matched = COMPOUNDS.find((item) => sameCounts(item.counts, counts));
    const postedTemperature = Number(posted.temperature);
    const broken = matched
      ? !forms(matched, posted)
      : Number.isFinite(postedTemperature) && postedTemperature > cohesion(rows, posted.electromagnetic).limit;
    if (broken || cohesion(rows, posted.electromagnetic).impossible) {
      for (const [elementId, amount] of Object.entries(kept)) {
        spare[elementId] = (spare[elementId] || 0) + amount;
      }
      continue;
    }
    const mass = Object.entries(kept).reduce((sum, [elementId, amount]) => sum + (amount * (ATOM[elementId]?.mass || 1)) / 1000, 0);
    made.push({
      name: matched ? matched.name : elementFormula(rows),
      counts,
      moles: (mass * 1000) / molarMass(rows),
      mass,
    });
  }

  pairMatchmaker(spare, posted, made);

  // Basic alloy: one formula unit of each spare metal, limited by the
  // scarcest. The rest of each metal stays that metal. Subscripts are 1.
  const metals = Object.entries(spare).filter(([elementId, amount]) => amount > 1e-8 && ATOM[elementId]?.state === "metal");
  if (metals.length > 1) {
    const least = Math.min(...metals.map(([, amount]) => amount));
    const counts = Object.fromEntries(metals.map(([elementId]) => [elementId, 1]));
    const rows = rowsOf(counts);
    const facts = cohesion(rows, posted.electromagnetic);
    const postedTemperature = Number(posted.temperature);
    const broken = facts.impossible || (Number.isFinite(postedTemperature) && postedTemperature > facts.limit);
    if (!broken && least > 1e-8) {
      for (const [elementId, amount] of metals) {
        spare[elementId] = amount - least;
        if (spare[elementId] < 1e-8) spare[elementId] = 0;
      }
      made.push({
        name: elementFormula(rows),
        counts,
        moles: least,
        mass: (least * molarMass(rows)) / 1000,
      });
    }
  }

  for (const [elementId, amount] of Object.entries(spare)) {
    if (!(amount > 1e-8)) continue;
    const atom = ATOM[elementId];
    if (!atom) continue;
    const paired = atom.state === "dimer" && holds(atom.split, posted);
    const count = paired ? 2 : 1;
    const formulaMoles = paired ? amount / 2 : amount;
    made.push({
      name: `${ELEMENTS_BY_ID[elementId].name}${paired ? subscript(2) : ""}`,
      counts: { [elementId]: count },
      moles: formulaMoles,
    });
  }

  const products = made.map((item) => {
    const rows = rowsOf(item.counts);
    const mass = item.mass != null ? item.mass : (item.moles * molarMass(rows)) / 1000;
    return {
      key: compositionKey(rows),
      rows,
      mass,
      moles: item.moles,
      name: item.name,
    };
  });
  products.sort((a, b) => b.mass - a.mass);
  const inputMass = inputs.reduce((sum, input) => sum + input.mass, 0);
  const dust = products.filter((product, index) => index > 0 && product.mass < inputMass * 0.01);
  if (products[0] && dust.length) {
    for (const bit of dust) products[0].mass += bit.mass;
    for (const bit of dust) {
      const at = products.indexOf(bit);
      if (at >= 0) products.splice(at, 1);
    }
  }
  const productMass = products.reduce((sum, product) => sum + product.mass, 0);
  if (products.length > 0) products[0].mass += inputMass - productMass;

  const right = products
    .map((product) => `${formatMass(product.mass)} kg ${product.name}`)
    .join(" + ");
  const totalMoles = products.reduce((sum, product) => sum + product.moles, 0);
  const moleText = formatMoles(totalMoles);
  const left = inputs.map((input) => `${formatMass(input.mass)} kg ${input.name}`).join(" + ");
  const equations = [`${left} → ${right}${moleText ? ` · ${moleText} mol` : ""}`];

  return {
    equations,
    plate: phase,
    products: products.map((product) => ({
      ...product,
      massText: `${formatMass(product.mass)} kg`,
    })),
  };
}
