// One pot. Products are a fixed function of the charged formulas, temperature,
// pressure, and the electromagnetic pin. Mass scale does not enter.
// Every pair has one score. The equilibrium constant is that score over
// temperature, so heat and pressure move every reaction the same way.
// The pot keeps the combination with the greatest total constant. A molecule
// remains only when that beats the pieces it could split into. Names are
// applied after the amounts exist. Listing never decides the pot.

import { ELEMENTS_BY_ID, SHARED_BY_ID, SHARED_MOLECULES } from "./atlas.js";
import { equilibriumConstant, pairRecipe, pressureFactor, scoreRecipe } from "./geometry.js";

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

function postedTemperature(environment) {
  const temperature = Number(environment && environment.temperature);
  return Number.isFinite(temperature) ? temperature : 290;
}

// One threshold per substance, at 1 bar, from its listed phase and density.
// Pressure shifts it with the same factor that shifts every bond ceiling.
export function phasePoint(element) {
  const density = Number(element && element.density) || 1;
  if (!element) return 0;
  if (element.phase === "gas") return 50 + density * 4;
  if (element.phase === "liquid") return 320 + density * 2;
  return 700 + density * 4;
}

export function phaseOf(counts, environment) {
  const ids = Object.keys(counts || {}).filter((id) => counts[id] > 0 && ELEMENTS_BY_ID[id]);
  if (ids.length === 0) return "";
  let weight = 0;
  let point = 0;
  let anySolid = false;
  let anyGas = false;
  let anyLiquid = false;
  for (const id of ids) {
    const element = ELEMENTS_BY_ID[id];
    const count = counts[id];
    weight += count;
    point += count * phasePoint(element);
    if (element.phase === "solid") anySolid = true;
    else if (element.phase === "gas") anyGas = true;
    else anyLiquid = true;
  }
  const threshold = (point / weight) * pressureFactor(environment);
  const below = postedTemperature(environment) < threshold;
  if (below) return anySolid ? "solid" : "liquid";
  return anySolid && !anyGas && !anyLiquid ? "liquid" : "gas";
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

function formatPlain(value) {
  if (!Number.isFinite(value) || Math.abs(value) < 1e-6) return "0";
  const abs = Math.abs(value);
  if (abs >= 100) return String(Math.round(value));
  if (abs >= 10) return String(Math.round(value * 10) / 10);
  if (abs >= 0.01) return String(Math.round(value * 100) / 100);
  return value.toFixed(Math.min(6, Math.ceil(-Math.log10(abs)) + 1));
}

// One linear equilibrium. Variables are bare atoms and every pair whose
// constant is positive. The objective is the sum of constant × formula units.
// Atom rows are equalities, so the result conserves every element. Bland's
// rule keeps the pivots deterministic.
function equilibrate(pool, posted) {
  const ids = Object.keys(pool).filter((id) => pool[id] > 1e-12).sort();
  const m = ids.length;
  if (m === 0) return [];
  const at = Object.fromEntries(ids.map((id, index) => [id, index]));
  const species = ids.map((id) => ({
    counts: { [id]: 1 },
    score: 0,
    k: 0,
    column: ids.map((other) => (other === id ? 1 : 0)),
  }));
  for (let i = 0; i < m; i += 1) {
    for (let j = i; j < m; j += 1) {
      const recipe = pairRecipe(ids[i], ids[j]);
      if (!recipe) continue;
      const score = scoreRecipe(recipe, posted);
      const k = equilibriumConstant(recipe, posted);
      if (!(k > 0)) continue;
      const column = Array(m).fill(0);
      for (const [id, count] of Object.entries(recipe.counts)) column[at[id]] = count;
      species.push({ counts: recipe.counts, score, k, column });
    }
  }
  const supply = ids.map((id) => pool[id]);
  const amounts = maximizeConstant(species, supply);
  const made = [];
  for (let index = 0; index < species.length; index += 1) {
    if (!(amounts[index] > 1e-9)) continue;
    made.push({ ...species[index], moles: amounts[index] });
  }
  return made;
}

function maximizeConstant(species, supply) {
  const m = supply.length;
  const n = species.length;
  const basis = Array.from({ length: m }, (_, index) => index);
  let inverse = Array.from({ length: m }, (_, row) => Array.from({ length: m }, (_, col) => (row === col ? 1 : 0)));
  let basic = supply.slice();
  const limit = n * m + m;
  for (let step = 0; step < limit; step += 1) {
    const price = Array(m).fill(0);
    for (let row = 0; row < m; row += 1) {
      const weight = species[basis[row]].k;
      for (let col = 0; col < m; col += 1) price[col] += weight * inverse[row][col];
    }
    let entering = -1;
    for (let index = 0; index < n; index += 1) {
      if (basis.includes(index)) continue;
      let reduced = species[index].k;
      for (let col = 0; col < m; col += 1) reduced -= price[col] * species[index].column[col];
      if (reduced > 1e-9) {
        entering = index;
        break;
      }
    }
    if (entering < 0) break;
    const direction = Array(m).fill(0);
    for (let row = 0; row < m; row += 1) {
      for (let col = 0; col < m; col += 1) direction[row] += inverse[row][col] * species[entering].column[col];
    }
    let leave = -1;
    let ratio = Infinity;
    let leaveIndex = Infinity;
    for (let row = 0; row < m; row += 1) {
      if (!(direction[row] > 1e-10)) continue;
      const next = basic[row] / direction[row];
      const marker = basis[row];
      if (next < ratio - 1e-9 || (Math.abs(next - ratio) <= 1e-9 && marker < leaveIndex)) {
        ratio = next;
        leaveIndex = marker;
        leave = row;
      }
    }
    if (leave < 0) break;
    const pivot = direction[leave];
    const nextInverse = inverse.map((row) => row.slice());
    for (let col = 0; col < m; col += 1) nextInverse[leave][col] = inverse[leave][col] / pivot;
    for (let row = 0; row < m; row += 1) {
      if (row === leave) continue;
      const factor = direction[row];
      for (let col = 0; col < m; col += 1) nextInverse[row][col] = inverse[row][col] - factor * nextInverse[leave][col];
    }
    inverse = nextInverse;
    basis[leave] = entering;
    basic = Array(m).fill(0);
    for (let row = 0; row < m; row += 1) {
      for (let col = 0; col < m; col += 1) basic[row] += inverse[row][col] * supply[col];
      if (basic[row] < 0 && basic[row] > -1e-8) basic[row] = 0;
    }
  }
  const amounts = Array(n).fill(0);
  for (let row = 0; row < m; row += 1) amounts[basis[row]] = Math.max(0, basic[row]);
  return amounts;
}

export function balanceSolution(charges, assembledRows, environment) {
  const posted = environment || {};
  const inputs = [];
  const pool = {};
  const batches = new Map();
  for (const charge of charges || []) {
    const mass = Number(charge.mass);
    if (!(mass > 0)) continue;
    const composition = compositionOf(charge.choice, assembledRows);
    if (composition.length === 0) continue;
    const unitMass = molarMass(composition);
    const formulaMoles = (mass * 1000) / unitMass;
    const counts = compositionCounts(composition);
    const name = labelCounts(counts);
    const phase = phaseOf(counts, posted);
    const existing = inputs.find((input) => input.name === name && input.phase === phase);
    if (existing) {
      existing.mass += mass;
      existing.moles += formulaMoles;
    } else inputs.push({ name, mass, moles: formulaMoles, counts, phase });
    for (const [elementId, count] of Object.entries(counts)) {
      pool[elementId] = (pool[elementId] || 0) + formulaMoles * count;
    }
  }
  inputs.sort((a, b) => a.name.localeCompare(b.name) || b.moles - a.moles);
  if (inputs.length === 0) return { equations: [], products: [], inputs: [], balance: [], balanceError: 0, plate: "" };

  for (const made of equilibrate(pool, posted)) {
    addBatch(batches, made.counts, made.moles);
    const batch = batches.get(compositionKey(rowsOf(made.counts)));
    if (batch && batch.score == null) {
      batch.score = made.score;
      batch.k = made.k;
    }
  }

  const products = [...batches.values()].map((item) => {
    const rows = rowsOf(item.counts);
    const mass = (item.moles * molarMass(rows)) / 1000;
    return {
      key: compositionKey(rows),
      rows,
      counts: item.counts,
      mass,
      moles: item.moles,
      name: labelCounts(item.counts),
      score: item.score || 0,
      k: item.k || 0,
      phase: phaseOf(item.counts, posted),
      massText: `${formatMass(mass)} kg`,
      molesText: formatPlain(item.moles),
      scoreText: formatPlain(item.score || 0),
      kText: formatPlain(item.k || 0),
    };
  });
  products.sort((a, b) => b.mass - a.mass || a.name.localeCompare(b.name) || a.key.localeCompare(b.key));

  const elementIds = new Set();
  for (const input of inputs) Object.keys(input.counts).forEach((id) => elementIds.add(id));
  for (const product of products) Object.keys(product.counts).forEach((id) => elementIds.add(id));
  const balance = [...elementIds].sort((a, b) => ELEMENTS_BY_ID[a].name.localeCompare(ELEMENTS_BY_ID[b].name)).map((elementId) => {
    let molesIn = 0;
    let molesOut = 0;
    for (const input of inputs) molesIn += (input.counts[elementId] || 0) * input.moles;
    for (const product of products) molesOut += (product.counts[elementId] || 0) * product.moles;
    return {
      elementId,
      name: ELEMENTS_BY_ID[elementId].name,
      molesIn,
      molesOut,
      delta: molesOut - molesIn,
      inText: formatPlain(molesIn),
      outText: formatPlain(molesOut),
      deltaText: formatPlain(molesOut - molesIn),
    };
  });
  const balanceError = balance.reduce((sum, row) => sum + Math.abs(row.delta), 0);

  const right = products.map((product) => `${formatMass(product.mass)} kg ${product.name}`).join(" + ");
  const left = inputs.map((input) => `${formatMass(input.mass)} kg ${input.name}`).join(" + ");
  const equations = [`${left} → ${right}`];
  for (const input of inputs) {
    input.molesText = formatPlain(input.moles);
    input.massText = `${formatMass(input.mass)} kg`;
  }

  return { equations, products, inputs, balance, balanceError, plate: "" };
}
