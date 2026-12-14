// Tile behaviour is a deterministic function of the chemistry assay and the
// posted conditions. The chemistry bench remains the owner of the assay.

import { ELEMENTS, SHARED_BY_ID, SHARED_MOLECULES } from "../../chemistry/js/atlas.js";
import { simulate } from "../../chemistry/js/simulate.js";

export const CONDUCT_AT = 40;
export const STRUCTURAL_AT = 55;
export const MAGNETIC_AT = 24;
export const POWERED_AT = 0.5;
export const BREAKDOWN_PIN = 2.05;
export const SHOCK_EXPLOSIVE_AT = 60;

export const DEFAULT_CONDITIONS = Object.freeze({
  temperature: 290,
  pressure: 1,
  electromagnetic: 1,
  massScale: 1,
});

const cache = new Map();

function rowsKey(rows) {
  return rows
    .map((row) => `${row.elementId}:${row.count}:${row.isotope || "common"}`)
    .join("|");
}

function conditionsKey(conditions) {
  return [
    conditions.temperature,
    conditions.pressure,
    conditions.electromagnetic,
    conditions.massScale,
  ].join("|");
}

export function assay(rows, conditions) {
  const key = `${rowsKey(rows)}@${conditionsKey(conditions)}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const result = simulate(rows, conditions);
  if (cache.size > 400) cache.clear();
  cache.set(key, result);
  return result;
}

export function shockLimit(explosive) {
  return 0.35 + 0.03 * (100 - Number(explosive));
}

export function behaviourOf(rows, conditions) {
  const result = assay(rows, conditions);
  const vector = result.vector || {
    density: 0,
    structural_strength: 0,
    heat_resistance: 0,
    thermal_conductivity: 0,
    electrical_conductivity: 0,
    electrical_storage: 0,
    chemical_reactivity: 0,
    explosive_behaviour: 0,
    toxicity: 0,
  };
  const envelope = result.envelope || { tMin: 0, tMax: 0, pMin: 0, pMax: 0, empty: true };
  const strength = vector.structural_strength;
  const conductivity = vector.electrical_conductivity;
  const storage = vector.electrical_storage;
  const structural = strength >= STRUCTURAL_AT;
  const conducts = conductivity >= CONDUCT_AT;
  const magnetic = !structural && storage * conditions.electromagnetic >= MAGNETIC_AT;
  const hazards = result.hazards || [];
  const listed = result.conditions || [];
  const shockVulnerable =
    hazards.includes("shock_sensitive") || vector.explosive_behaviour >= SHOCK_EXPLOSIVE_AT;
  const breaksAtPin =
    conditions.electromagnetic >= BREAKDOWN_PIN && storage >= 70 && conductivity <= 20;
  return {
    result,
    vector,
    envelope,
    strength,
    conductivity,
    storage,
    thermal: vector.thermal_conductivity,
    explosive: vector.explosive_behaviour,
    reactivity: vector.chemical_reactivity,
    structural,
    conducts,
    magnetic,
    hazards,
    listed,
    shockVulnerable,
    shockLimit: shockLimit(vector.explosive_behaviour),
    breaksAtPin: breaksAtPin || listed.includes("electrical_breakdown"),
    dielectricClass: storage >= 70 && conductivity <= 20,
  };
}

export function nativeRows(elementId) {
  return [{ elementId, count: 1, isotope: "common" }];
}

export function rowsFromCounts(counts) {
  return Object.keys(counts)
    .sort()
    .map((elementId) => ({ elementId, count: counts[elementId], isotope: "common" }));
}

export function rowsFromChoice(choice) {
  if (!choice) return null;
  if (choice.startsWith("native:")) return nativeRows(choice.slice("native:".length));
  if (choice.startsWith("mix:")) {
    const rows = [];
    for (const part of choice.slice(4).split("+")) {
      const [elementId, countText] = part.split(".");
      const count = Number(countText);
      if (!elementId || !(count > 0)) continue;
      rows.push({ elementId, count, isotope: "common" });
    }
    return rows.length ? rows : null;
  }
  const shared = SHARED_BY_ID[choice];
  if (shared) return rowsFromCounts(shared.counts);
  return null;
}

export function moleculeCatalog(privateList) {
  const entries = [];
  for (const element of ELEMENTS) {
    entries.push({
      id: element.nativeId,
      name: element.name,
      kind: "element",
      formula: element.name,
      note: element.memorable,
      rows: nativeRows(element.id),
    });
  }
  for (const molecule of SHARED_MOLECULES) {
    entries.push({
      id: molecule.id,
      name: molecule.name,
      kind: "shared",
      formula: molecule.name,
      note: molecule.notes[0] || "",
      rows: rowsFromCounts(molecule.counts),
    });
  }
  for (const item of privateList || []) {
    const rows = rowsFromChoice(item.choice);
    if (!rows) continue;
    entries.push({
      id: `yours:${item.name}:${item.choice}`,
      name: item.name,
      kind: "yours",
      formula: item.formula || item.name,
      note: item.description || "",
      rows,
    });
  }
  return entries;
}
