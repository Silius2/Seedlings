// One pot. Every charged formula is turned into moles of elements, then the
// pot settles the way a simplified real mixture would.
//
// Oxides and halide salts form before carbides. Hullbond is the iron carbide
// (Ferron₂Carbex), so Ferron and Carbex at a working temperature come back
// mostly as Hullbond. Elemental Hydrol, Fulmin, Pyron, and Halex take their
// diatomic standard states: Hydrol alone is Hydrol₂.
//
// Past a bond limit the compound is not made. The same atoms leave as the
// pieces: metal, network solid, or the diatomic gas. Nothing is flagged
// unstable or impossible. Stronger electromagnetic interaction and higher
// pressure hold a bond a little further.
//
// Atomic masses are the real analogues, with Hydrol as 1.

import { ELEMENTS_BY_ID, SHARED_BY_ID } from "./atlas.js";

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
  compound("Water", { el_hydrol: 2, el_pyron: 1 }, 90, 2200),
  compound("Carbex dioxide", { el_carbex: 1, el_pyron: 2 }, 88, 2500),
  compound("Silica", { el_siltex: 1, el_pyron: 2 }, 86, 2000),
  compound("Ferron oxide", { el_ferron: 2, el_pyron: 3 }, 84, 1800),
  compound("Etch bath", { el_caustis: 1, el_hydrol: 3 }, 72, 480),
  compound("Hullbond", { el_ferron: 2, el_carbex: 1 }, 60, 1500),
  compound("Sparlight", { el_lattis: 2, el_carbex: 1 }, 58, 1400),
  compound("Heattile", { el_vitrin: 2, el_siltex: 1 }, 56, 2200),
  compound("Dielectric", { el_galvan: 1, el_vitrin: 2 }, 40, 1200),
  compound("Crack dust", { el_fulmin: 1, el_siltex: 4 }, 38, 450),
  compound("Aether wire", { el_aetherine: 1, el_cuprel: 2 }, 36, 900),
  compound("Quiet mass", { el_plumbite: 2, el_umbral: 1 }, 34, 2400),
  compound("Dense plate", { el_ferron: 2, el_plumbite: 2, el_umbral: 1 }, 32, 2400),
  compound("Tracebind", { el_bindor: 1, el_auric: 1 }, 30, 1100),
].sort((a, b) => b.affinity - a.affinity));

const SUBSCRIPT = ["₀", "₁", "₂", "₃", "₄", "₅", "₆", "₇", "₈", "₉"];

function compound(name, counts, affinity, split) {
  return Object.freeze({ name, counts: Object.freeze({ ...counts }), affinity, split });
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

// Dense plate and Quiet mass are the same atoms in two arrangements.
// Forge heat is 700 K. High pressure is 50 bar.
// Feedstock (Quiet mass + Ferron) becomes plate only when both are posted.
// Plate breaks only when it is forged-hot and the pressure is low.
// Below the forge heat the plate stays, including after the pressure comes down.
// The bench keeps which arrangement this pot is in. There is no clock.
const FORGE_TEMPERATURE = 700;
const FORGE_PRESSURE = 50;

function chargeSignature(charges, assembledRows) {
  return (charges || [])
    .map((charge) => `${charge.choice || ""}:${charge.mass}:${compositionKey(compositionOf(charge.choice, assembledRows))}`)
    .join("||");
}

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

function plateTransition(phase, environment) {
  const temperature = Number(environment.temperature);
  const pressure = Number(environment.pressure);
  const hot = Number.isFinite(temperature) && temperature >= FORGE_TEMPERATURE;
  const pressed = Number.isFinite(pressure) && pressure >= FORGE_PRESSURE;
  if (phase !== "plate" && hot && pressed) return "plate";
  if (phase === "plate" && hot && !pressed) return "feedstock";
  return phase === "plate" ? "plate" : "feedstock";
}

export function balanceSolution(charges, assembledRows, environment, memory) {
  const posted = environment || {};
  const inputs = [];
  const moles = {};
  for (const charge of charges || []) {
    const mass = Number(charge.mass);
    if (!(mass > 0)) continue;
    const composition = compositionOf(charge.choice, assembledRows);
    if (composition.length === 0) continue;
    const unitMass = molarMass(composition);
    const formulaMoles = (mass * 1000) / unitMass;
    const name = formulaName(composition);
    const existing = inputs.find((input) => input.name === name);
    if (existing) existing.mass += mass;
    else inputs.push({ name, mass });
    for (const row of composition) {
      moles[row.elementId] = (moles[row.elementId] || 0) + formulaMoles * row.count;
    }
  }
  if (inputs.length === 0) return { equations: [], products: [], plate: "" };

  const relevant = (moles.el_plumbite || 0) > 0 && (moles.el_umbral || 0) > 0;
  const signature = chargeSignature(charges, assembledRows);
  let phase = "";
  if (relevant) {
    const remembered = memory && memory.signature === signature && memory.phase;
    phase = remembered
      ? memory.phase
      : (charges || []).some((charge) => isDensePlate(compositionOf(charge.choice, assembledRows)))
        ? "plate"
        : "feedstock";
    phase = plateTransition(phase, posted);
    if (memory) {
      memory.signature = signature;
      memory.phase = phase;
    }
  } else if (memory) {
    memory.signature = signature;
    memory.phase = "";
  }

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
    if (!holds(item.split, posted)) continue;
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

  for (const [elementId, amount] of Object.entries(moles)) {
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
    const mass = (item.moles * molarMass(rows)) / 1000;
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
