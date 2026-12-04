// One pot. Every charge is atoms. The name list does not decide what forms.
// A known name is applied afterwards, when the counts match.
//
// Bonds come from the same rules as the preview. Ionic pairs take the
// charge-balanced counts. Other pairs are equimolar, or a valence ratio of
// 1 or 2. Each bond has a strength. A polar bond is strong in the cold and
// lets go as the pot heats; a less polar bond declines more slowly. Atoms
// are shared across the bonds that are still close in strength, so a hotter
// posting lets Bindor take Voltis off Cell salt and free some Halex.
//
// Leftover dimer-formers pair. Leftover metals make one equimolar alloy.
// Plumbite, Umbral, and Ferron still have two arrangements: Quiet mass, or
// Dense plate at or above 700 K and 50 bar. Aether wire is the cold name of
// the Aetherine–Cuprel alloy, and only at or below 78 K.
//
// Stronger electromagnetic interaction and higher pressure hold a bond a
// little further. Atomic masses are the real analogues, with Hydrol as 1.

import { ELEMENTS_BY_ID, SHARED_BY_ID, SHARED_MOLECULES } from "./atlas.js";
import { cohesion, pairRecipe } from "./geometry.js";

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
const AETHER_COLD = 78;
const SHARE = 4;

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
  return labelCounts(compositionCounts(composition), null);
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

function postedTemperature(environment) {
  const temperature = Number(environment.temperature);
  return Number.isFinite(temperature) ? temperature : 290;
}

function bondScore(recipe, environment) {
  const polar = recipe.kind === "ionic";
  const base = polar ? 900 + recipe.energy * 160 : 1900 + recipe.energy * 280;
  const ceiling = bondLimit(base, environment);
  const temperature = postedTemperature(environment);
  if (temperature >= ceiling) return 0;
  return recipe.energy * recipe.energy * (1 - temperature / ceiling);
}

function knownName(counts) {
  const found = SHARED_MOLECULES.find((molecule) => sameCounts(molecule.counts, counts));
  return found ? found.name : "";
}

function labelCounts(counts, temperature) {
  const named = knownName(counts);
  if (named === "Aether wire" && Number.isFinite(temperature) && temperature > AETHER_COLD) {
    return elementFormula(rowsOf(counts));
  }
  if (named) return named;
  return elementFormula(rowsOf(counts));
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

function presentIds(pool) {
  return Object.keys(pool).filter((id) => pool[id] > 1e-8).sort();
}

function candidateBonds(pool, posted) {
  const ids = presentIds(pool);
  const bonds = [];
  for (let i = 0; i < ids.length; i += 1) {
    for (let j = i + 1; j < ids.length; j += 1) {
      const recipe = pairRecipe(ids[i], ids[j]);
      if (!recipe) continue;
      const score = bondScore(recipe, posted);
      if (!(score > 0)) continue;
      bonds.push({
        counts: recipe.counts,
        score,
        claim: {},
        key: [ids[i], ids[j]].join("|"),
      });
    }
  }
  bonds.sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
  return bonds;
}

function assignClaims(pool, bonds) {
  for (const id of presentIds(pool)) {
    const options = bonds.filter((bond) => bond.counts[id]);
    if (options.length === 0) continue;
    const best = options[0].score;
    const live = options.filter((bond) => bond.score * SHARE >= best);
    const weight = live.reduce((sum, bond) => sum + bond.score, 0);
    for (const bond of live) bond.claim[id] = (pool[id] * bond.score) / weight;
  }
}

function consumeBond(pool, bond, capped, batches) {
  let units = Infinity;
  for (const [id, coeff] of Object.entries(bond.counts)) {
    let available = pool[id] || 0;
    if (capped) available = Math.min(available, bond.claim[id] || 0);
    units = Math.min(units, available / coeff);
  }
  if (!(units > 1e-8)) return;
  for (const [id, coeff] of Object.entries(bond.counts)) {
    pool[id] -= units * coeff;
    if (pool[id] < 1e-8) pool[id] = 0;
    if (capped) bond.claim[id] = Math.max(0, (bond.claim[id] || 0) - units * coeff);
  }
  const key = compositionKey(rowsOf(bond.counts));
  const existing = batches.get(key);
  if (existing) existing.moles += units;
  else batches.set(key, { counts: bond.counts, moles: units });
}

function settleBonds(pool, posted, batches) {
  const bonds = candidateBonds(pool, posted);
  assignClaims(pool, bonds);
  for (const bond of bonds) consumeBond(pool, bond, true, batches);
  for (const bond of bonds) consumeBond(pool, bond, false, batches);
}

export function balanceSolution(charges, assembledRows, environment) {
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
    const counts = compositionCounts(composition);
    const name = knownName(counts) || elementFormula(composition);
    const existing = inputs.find((input) => input.name === name);
    if (existing) existing.mass += mass;
    else inputs.push({ name, mass });
    for (const row of composition) {
      moles[row.elementId] = (moles[row.elementId] || 0) + formulaMoles * row.count;
    }
  }
  if (inputs.length === 0) return { equations: [], products: [], plate: "" };

  const relevant = (moles.el_plumbite || 0) > 0 && (moles.el_umbral || 0) > 0;
  const phase = relevant ? platePhase(charges, assembledRows, posted) : "";
  const batches = new Map();
  const takePhase = (counts) => {
    let amount = Infinity;
    for (const [elementId, coeff] of Object.entries(counts)) {
      amount = Math.min(amount, (moles[elementId] || 0) / coeff);
    }
    if (!(amount > 1e-9)) return;
    for (const [elementId, coeff] of Object.entries(counts)) {
      moles[elementId] -= amount * coeff;
      if (moles[elementId] < 1e-8) moles[elementId] = 0;
    }
    batches.set(compositionKey(rowsOf(counts)), { counts, moles: amount });
  };
  if (phase === "plate") takePhase({ el_ferron: 2, el_plumbite: 2, el_umbral: 1 });
  else if (phase === "feedstock") takePhase({ el_plumbite: 2, el_umbral: 1 });

  settleBonds(moles, posted, batches);

  const metals = Object.entries(moles).filter(([elementId, amount]) => amount > 1e-8 && ATOM[elementId]?.state === "metal");
  if (metals.length > 1) {
    const least = Math.min(...metals.map(([, amount]) => amount));
    const counts = Object.fromEntries(metals.map(([elementId]) => [elementId, 1]));
    const rows = rowsOf(counts);
    const facts = cohesion(rows, posted.electromagnetic);
    const broken = facts.impossible || postedTemperature(posted) > facts.limit;
    if (!broken && least > 1e-8) {
      for (const [elementId, amount] of metals) {
        moles[elementId] = amount - least;
        if (moles[elementId] < 1e-8) moles[elementId] = 0;
      }
      batches.set(compositionKey(rows), { counts, moles: least });
    }
  }

  for (const [elementId, amount] of Object.entries(moles)) {
    if (!(amount > 1e-8)) continue;
    const atom = ATOM[elementId];
    if (!atom) continue;
    const paired = atom.state === "dimer" && bondScore({ kind: "covalent", energy: 0.8 }, posted) > 0;
    const count = paired ? 2 : 1;
    const formulaMoles = paired ? amount / 2 : amount;
    const counts = { [elementId]: count };
    batches.set(compositionKey(rowsOf(counts)), { counts, moles: formulaMoles });
  }

  const made = [...batches.values()].map((batch) => ({
    ...batch,
    name: labelCounts(batch.counts, postedTemperature(posted)),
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
