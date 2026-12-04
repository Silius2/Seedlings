// Mass in, formula out, under the posted environment.
// A single atom of Hydrol, Fulmin, Pyron, or Halex pairs with itself when that
// dimer sits inside the envelope: 1 kg Hydrol → 1 kg Hydrol₂. Mass is conserved.
// Above the envelope a compound splits into its elements. Bench molar masses
// are illustrative; Hydrol is 1.

import { ELEMENTS_BY_ID, SHARED_BY_ID, SHARED_MOLECULES } from "./atlas.js";
import { simulate } from "./simulate.js";

const ATOMIC_MASS = Object.freeze({
  el_hydrol: 1,
  el_nullon: 4,
  el_voltis: 7,
  el_lattis: 9,
  el_carbex: 12,
  el_fulmin: 14,
  el_pyron: 16,
  el_halex: 19,
  el_galvan: 23,
  el_thermis: 24,
  el_siltex: 28,
  el_vitrin: 11,
  el_bindor: 31,
  el_caustis: 32,
  el_cuprel: 64,
  el_ferron: 56,
  el_velin: 48,
  el_cromis: 52,
  el_argel: 108,
  el_refrax: 184,
  el_plumbite: 207,
  el_aetherine: 119,
  el_auric: 197,
  el_umbral: 209,
});

const DIMER = new Set(["el_hydrol", "el_fulmin", "el_pyron", "el_halex"]);

const SUBSCRIPT = ["₀", "₁", "₂", "₃", "₄", "₅", "₆", "₇", "₈", "₉"];

function subscript(value) {
  return String(value).replace(/\d/g, (digit) => SUBSCRIPT[digit]);
}

function countKey(counts) {
  return Object.keys(counts)
    .sort()
    .map((id) => `${id}=${counts[id]}`)
    .join("&");
}

function countsOf(composition) {
  const counts = {};
  for (const row of composition) counts[row.elementId] = (counts[row.elementId] || 0) + row.count;
  return counts;
}

export function compositionOf(choice, assembledRows) {
  if (!choice) {
    return (assembledRows || [])
      .filter((row) => row.count > 0)
      .map((row) => ({ elementId: row.elementId, count: row.count, isotope: row.isotope === "rare" ? "rare" : "common" }));
  }
  if (choice.startsWith("native:")) {
    const elementId = choice.slice("native:".length);
    if (!ELEMENTS_BY_ID[elementId]) return [];
    return [{ elementId, count: 1, isotope: "common" }];
  }
  const shared = SHARED_BY_ID[choice];
  if (!shared) return [];
  return Object.keys(shared.counts)
    .sort()
    .map((elementId) => ({ elementId, count: shared.counts[elementId], isotope: "common" }));
}

export function formulaName(composition) {
  const counts = countsOf(composition);
  const shared = SHARED_MOLECULES.find((molecule) => countKey(molecule.counts) === countKey(counts));
  if (shared && Object.keys(counts).length > 1) return shared.name;
  return Object.entries(counts)
    .sort((a, b) => ELEMENTS_BY_ID[a[0]].name.localeCompare(ELEMENTS_BY_ID[b[0]].name))
    .map(([id, count]) => `${ELEMENTS_BY_ID[id].name}${count > 1 ? subscript(count) : ""}`)
    .join(" · ");
}

export function molarMass(composition) {
  return composition.reduce((sum, row) => sum + row.count * (ATOMIC_MASS[row.elementId] || 1), 0);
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

function compositionKey(composition) {
  return composition
    .map((row) => `${row.elementId}:${row.count}:${row.isotope}`)
    .sort()
    .join("|");
}

function isLoneAtom(composition) {
  return composition.length === 1 && composition[0].count === 1;
}

function dimerOf(composition) {
  if (!isLoneAtom(composition) || !DIMER.has(composition[0].elementId)) return null;
  return [{ ...composition[0], count: 2 }];
}

function elementParts(composition, mass) {
  const weights = composition.map((row) => ({
    row,
    weight: row.count * (ATOMIC_MASS[row.elementId] || 1),
  }));
  const total = weights.reduce((sum, part) => sum + part.weight, 0) || 1;
  let used = 0;
  return weights.map((part, index) => {
    const share = index === weights.length - 1
      ? Math.round((mass - used) * 1000) / 1000
      : Math.round(((mass * part.weight) / total) * 1000) / 1000;
    used += share;
    return {
      rows: [{ elementId: part.row.elementId, count: 1, isotope: part.row.isotope }],
      mass: Math.max(0, share),
    };
  });
}

function settle(composition, mass, environment) {
  const dimer = dimerOf(composition);
  if (dimer && simulate(dimer, environment).inside) {
    return [{ rows: dimer, mass }];
  }
  const result = simulate(composition, environment);
  const many = composition.reduce((sum, row) => sum + row.count, 0) > 1 || composition.length > 1;
  if (!result.inside && result.failures.includes("thermal_decomposition") && many) {
    return elementParts(composition, mass).flatMap((part) => settle(part.rows, part.mass, environment));
  }
  return [{ rows: composition, mass }];
}

export function balanceSolution(charges, assembledRows, environment) {
  const equations = [];
  const products = new Map();
  for (const charge of charges || []) {
    const mass = Number(charge.mass);
    if (!(mass > 0)) continue;
    const composition = compositionOf(charge.choice, assembledRows);
    if (composition.length === 0) continue;
    const parts = settle(composition, mass, environment).filter((part) => part.mass > 0 && part.rows.length > 0);
    if (parts.length === 0) continue;
    const moles = parts.reduce((sum, part) => sum + (part.mass * 1000) / molarMass(part.rows), 0);
    const right = parts
      .map((part) => `${formatMass(part.mass)} kg ${formulaName(part.rows)}`)
      .join(" + ");
    const moleText = formatMoles(moles);
    equations.push(`${formatMass(mass)} kg ${formulaName(composition)} → ${right}${moleText ? ` · ${moleText} mol` : ""}`);
    for (const part of parts) {
      const key = compositionKey(part.rows);
      const existing = products.get(key);
      if (existing) existing.mass += part.mass;
      else products.set(key, { rows: part.rows, mass: part.mass, key });
    }
  }
  return {
    equations,
    products: [...products.values()].map((product) => ({
      ...product,
      name: formulaName(product.rows),
      massText: `${formatMass(product.mass)} kg`,
    })),
  };
}
