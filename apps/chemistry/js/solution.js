// One pot. Products are a fixed function of the charged formulas, temperature,
// pressure, and the electromagnetic pin. Mass scale does not enter.
// Every pair has one score, including an element with itself and metal with
// metal. A single formula left alone stays itself while those bonds score.
// Mixed formulas split each element in proportion to the scores. Names are
// applied only after the amounts exist. A charged Dense plate stays intact
// unless that charge is hot and below 50 bar; the same atoms under another
// formula are just atoms.

import { ELEMENTS_BY_ID, SHARED_BY_ID, SHARED_MOLECULES } from "./atlas.js";
import { pairRecipe, scoreRecipe } from "./geometry.js";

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

const SUBSCRIPT = ["₀", "₁", "₂", "₃", "₄", "₅", "₆", "₇", "₈", "₉"];
const PLATE_HOT = 700;
const PLATE_PRESSURE = 50;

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
  if (!Number.isFinite(kg) || kg === 0) return "0";
  const abs = Math.abs(kg);
  if (abs >= 100) return String(Math.round(kg));
  if (abs >= 10) return String(Math.round(kg * 10) / 10);
  if (abs >= 0.001) return String(Math.round(kg * 1000) / 1000);
  const digits = Math.min(6, Math.ceil(-Math.log10(abs)));
  return kg.toFixed(digits);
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
  return labelCounts(compositionCounts(composition), null);
}

function sameCounts(expected, actual) {
  const keys = new Set([...Object.keys(expected), ...Object.keys(actual)]);
  for (const key of keys) {
    if ((expected[key] || 0) !== (actual[key] || 0)) return false;
  }
  return true;
}

function countsKey(counts) {
  return Object.keys(counts).sort().map((id) => `${id}:${counts[id]}`).join("|");
}

// A lone formula stays while every bond in it still scores. Dense plate also
// breaks on its own hot, low-pressure rule. Mixtures do not take this path.
function formulaHolds(counts, environment) {
  if (isDensePlate(counts)) return plateHolds(environment);
  const ids = Object.keys(counts).filter((id) => counts[id] > 0).sort();
  if (ids.length === 0) return false;
  if (ids.length === 1 && counts[ids[0]] < 2) return true;
  const pairs = [];
  if (ids.length === 1) pairs.push([ids[0], ids[0]]);
  else {
    for (let i = 0; i < ids.length; i += 1) {
      for (let j = i + 1; j < ids.length; j += 1) pairs.push([ids[i], ids[j]]);
    }
  }
  let live = 0;
  for (const [left, right] of pairs) {
    const recipe = pairRecipe(left, right);
    if (!recipe) continue;
    if (!(scoreRecipe(recipe, environment) > 0)) return false;
    live += 1;
  }
  return live > 0;
}

function knownName(counts) {
  const found = SHARED_MOLECULES.find((molecule) => sameCounts(molecule.counts, counts));
  return found ? found.name : "";
}

function labelCounts(counts) {
  const named = knownName(counts);
  if (named) return named;
  return elementFormula(rowsOf(counts));
}

function compositionCounts(composition) {
  const counts = {};
  for (const row of composition) counts[row.elementId] = (counts[row.elementId] || 0) + row.count;
  return counts;
}

function isDensePlate(counts) {
  return counts.el_ferron === 2
    && counts.el_plumbite === 2
    && counts.el_umbral === 1
    && Object.keys(counts).length === 3;
}

// The charged formula is the memory. Hot and below 50 bar breaks that charge.
// Any other formula with the same atoms is scored with everything else.
function plateHolds(environment) {
  const temperature = Number(environment && environment.temperature);
  const pressure = Number(environment && environment.pressure);
  const t = Number.isFinite(temperature) ? temperature : 290;
  const p = Number.isFinite(pressure) ? pressure : 1;
  return !(t >= PLATE_HOT && p < PLATE_PRESSURE);
}

function elementFormula(composition) {
  const counts = compositionCounts(composition);
  return Object.entries(counts)
    .sort((a, b) => ELEMENTS_BY_ID[a[0]].name.localeCompare(ELEMENTS_BY_ID[b[0]].name))
    .map(([id, count]) => `${ELEMENTS_BY_ID[id].name}${count > 1 ? subscript(count) : ""}`)
    .join(" · ");
}

function addBatch(batches, counts, moles) {
  if (!(moles > 1e-12)) return;
  const key = compositionKey(rowsOf(counts));
  const existing = batches.get(key);
  if (existing) existing.moles += moles;
  else batches.set(key, { counts, moles });
}

// One proportional split. Self pairs and metal pairs use the same score.
// A bond forms at the minimum of the two claims. Unfulfilled claim stays
// the bare element. There is no second pass and no cutoff.
function settleScores(pool, posted, batches) {
  const ids = Object.keys(pool).filter((id) => pool[id] > 0).sort();
  const bonds = [];
  for (let i = 0; i < ids.length; i += 1) {
    for (let j = i; j < ids.length; j += 1) {
      const recipe = pairRecipe(ids[i], ids[j]);
      if (!recipe) continue;
      const score = scoreRecipe(recipe, posted);
      if (!(score > 0)) continue;
      bonds.push({ counts: recipe.counts, score, key: [ids[i], ids[j]].join("|") });
    }
  }
  bonds.sort((a, b) => a.key.localeCompare(b.key));
  const sum = {};
  for (const id of ids) sum[id] = 0;
  for (const bond of bonds) {
    for (const id of Object.keys(bond.counts)) sum[id] += bond.score;
  }
  const consumed = {};
  for (const id of ids) consumed[id] = 0;
  for (const bond of bonds) {
    let units = Infinity;
    for (const [id, coeff] of Object.entries(bond.counts)) {
      const claim = pool[id] * bond.score / sum[id];
      units = Math.min(units, claim / coeff);
    }
    if (!(units > 0)) continue;
    addBatch(batches, bond.counts, units);
    for (const [id, coeff] of Object.entries(bond.counts)) consumed[id] += units * coeff;
  }
  for (const id of ids) {
    const left = pool[id] - (consumed[id] || 0);
    if (left > 1e-9) addBatch(batches, { [id]: 1 }, left);
  }
}

export function balanceSolution(charges, assembledRows, environment) {
  const posted = environment || {};
  const inputs = [];
  const pool = {};
  const batches = new Map();
  const kept = [];
  for (const charge of charges || []) {
    const mass = Number(charge.mass);
    if (!(mass > 0)) continue;
    const composition = compositionOf(charge.choice, assembledRows);
    if (composition.length === 0) continue;
    const unitMass = molarMass(composition);
    const formulaMoles = (mass * 1000) / unitMass;
    const counts = compositionCounts(composition);
    const name = labelCounts(counts);
    const existing = inputs.find((input) => input.name === name);
    if (existing) existing.mass += mass;
    else inputs.push({ name, mass });
    kept.push({ counts, formulaMoles });
  }
  if (inputs.length === 0) return { equations: [], products: [], plate: "" };

  const loneKey = kept.length > 0 ? countsKey(kept[0].counts) : "";
  const lone = kept.length > 0 && kept.every((item) => countsKey(item.counts) === loneKey);
  if (lone && formulaHolds(kept[0].counts, posted)) {
    const moles = kept.reduce((sum, item) => sum + item.formulaMoles, 0);
    addBatch(batches, kept[0].counts, moles);
  } else {
    for (const item of kept) {
      if (isDensePlate(item.counts) && plateHolds(posted)) {
        addBatch(batches, item.counts, item.formulaMoles);
        continue;
      }
      for (const [elementId, count] of Object.entries(item.counts)) {
        pool[elementId] = (pool[elementId] || 0) + item.formulaMoles * count;
      }
    }
    settleScores(pool, posted, batches);
  }

  const made = [...batches.values()].map((batch) => ({
    ...batch,
    name: labelCounts(batch.counts),
  }));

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
  products.sort((a, b) => b.mass - a.mass || a.name.localeCompare(b.name) || a.key.localeCompare(b.key));

  const right = products
    .map((product) => `${formatMass(product.mass)} kg ${product.name}`)
    .join(" + ");
  const totalMoles = products.reduce((sum, product) => sum + product.moles, 0);
  const moleText = formatMoles(totalMoles);
  const left = inputs.map((input) => `${formatMass(input.mass)} kg ${input.name}`).join(" + ");
  const equations = [`${left} → ${right}${moleText ? ` · ${moleText} mol` : ""}`];

  return {
    equations,
    plate: "",
    products: products.map((product) => ({
      ...product,
      massText: `${formatMass(product.mass)} kg`,
    })),
  };
}
