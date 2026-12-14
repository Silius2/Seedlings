// Qualitative molecule bench. Not a quantum solver and not a curve.
// The pot already broke what does not hold, so an assayed molecule publishes
// its vector. The catalog envelope does not overrule that.
// Named rules below are the editable interior. The atlas never gave magnitudes.

import {
  CONTAINMENT_ORDER,
  ELEMENTS_BY_ID,
  HAZARD_ORDER,
  SCHEMA_VERSION,
  SHARED_MOLECULES,
  VECTOR_FIELDS,
} from "./atlas.js";
import { cohesion } from "./geometry.js";

const FIELD_IDS = VECTOR_FIELDS.map(([id]) => id);
const CONTAINMENT_OK = new Set(CONTAINMENT_ORDER);
const HAZARD_OK = new Set(HAZARD_ORDER);
const STANDING_HAZARDS = new Set(["toxic", "explosive", "corrosive", "shock_sensitive"]);

const BASELINE = Object.freeze({
  temperature: 290,
  pressure: 1,
  electromagnetic: 1,
  massScale: 1,
});

// Each published attribute is a fraction of a ceiling the bench does not reach.
// Element character in the atlas is 0–100; ordinary bond graphs sit near 11
// per atom. A perfect element and a shell twice as stable as any pair here
// would still land short of the top of the meter.
const ELEMENT_CEILING = 240;
const BOND_CEILING = 36;

function finite(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function countKey(counts) {
  return Object.keys(counts)
    .sort()
    .map((id) => `${id}=${counts[id]}`)
    .join("&");
}

function tally(rows) {
  const counts = {};
  for (const row of rows) {
    counts[row.elementId] = (counts[row.elementId] || 0) + row.count;
  }
  return counts;
}

function sortTokens(tokens, order) {
  const rank = new Map(order.map((token, index) => [token, index]));
  return [...tokens].sort((a, b) => (rank.get(a) ?? 99) - (rank.get(b) ?? 99));
}

function vet(tokens, allowed, label) {
  for (const token of tokens) {
    if (!allowed.has(token)) {
      throw new Error(`${label} rejected an open string: ${token}`);
    }
  }
}

function add(list, token) {
  if (!list.includes(token)) list.push(token);
}

function copyEnvelope(envelope) {
  return {
    tMin: envelope.tMin,
    tMax: envelope.tMax,
    pMin: envelope.pMin,
    pMax: envelope.pMax,
  };
}

function profileFromSource(source, notes) {
  const profile = {
    phase: source.phase,
    envelope: copyEnvelope(source.envelope),
    containment: [...source.containment],
    hazards: [...source.hazards],
    notes: [...notes],
    empty: false,
  };
  for (const field of FIELD_IDS) profile[field] = source[field];
  return profile;
}

function nativeRecord(element) {
  return {
    id: element.nativeId,
    name: `${element.name} native`,
    scope: "shared",
    origin_seed: null,
    kind: "native",
    reactions: [],
    profile: profileFromSource(element, [
      `${element.name}, ${element.epithet}. ${element.memorable}`,
      "Native molecule: the elemental form a separator may emit. Engineering binds this molecule id, not the element.",
      "Boring on purpose. The interesting numbers live on compounds.",
    ]),
  };
}

function sharedRecord(molecule) {
  return {
    id: molecule.id,
    name: molecule.name,
    scope: "shared",
    origin_seed: null,
    kind: "shared",
    reactions: [...molecule.reactions],
    profile: profileFromSource(molecule, molecule.notes),
  };
}

const SHARED_BY_KEY = new Map(
  SHARED_MOLECULES.map((molecule) => [countKey(molecule.counts), sharedRecord(molecule)]),
);

function seedId(counts) {
  const parts = Object.keys(counts)
    .sort()
    .map((id) => `${ELEMENTS_BY_ID[id].name.toLowerCase()}${counts[id]}`);
  return `mol_seed_${parts.join("_")}`;
}

function identify(counts) {
  const shared = SHARED_BY_KEY.get(countKey(counts));
  if (shared) return shared;
  const ids = Object.keys(counts);
  if (ids.length === 1 && counts[ids[0]] === 1) return nativeRecord(ELEMENTS_BY_ID[ids[0]]);
  return {
    id: seedId(counts),
    name: null,
    scope: "seed-local",
    origin_seed: "seed_bench",
    kind: "seed-local",
    reactions: [],
    profile: null,
  };
}




function emergeProfile(rows, environment) {
  const facts = cohesion(rows, environment);
  const tallyCounts = tally(rows);
  const total = Object.values(tallyCounts).reduce((sum, count) => sum + count, 0) || 1;
  const dominantId = Object.entries(tallyCounts).sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
  )[0][0];
  const profile = profileFromSource(ELEMENTS_BY_ID[dominantId], [
    "Unlisted molecule. Its bonds, attributes, and shape are fixed by the elements and the posting.",
  ]);
  const mix = {};
  for (const field of FIELD_IDS) {
    let mixed = 0;
    for (const [id, count] of Object.entries(tallyCounts)) mixed += ELEMENTS_BY_ID[id][field] * count;
    mix[field] = mixed / total;
  }
  const perAtom = facts.energy / Math.max(1, total);
  const electromagnetic = finite(environment && environment.electromagnetic, 1);
  const pin = 0.86 + 0.14 * clamp(electromagnetic, 0.25, 2.5);
  const bond = (perAtom * pin) / BOND_CEILING;
  const share = (raw) => raw / ELEMENT_CEILING;
  for (const field of FIELD_IDS) profile[field] = 100 * share(mix[field]);
  profile.structural_strength = 100 * (0.55 * share(mix.structural_strength) + 1.85 * bond);
  profile.heat_resistance = 100 * (0.85 * share(mix.heat_resistance) + 1.55 * bond);
  profile.chemical_reactivity = Math.max(0, profile.chemical_reactivity * (1 - 0.35 * (perAtom / BOND_CEILING)));
  if (facts.impossible) {
    profile.structural_strength *= 0.35;
    profile.notes.push("The primary bonds do not join every atom, so the attributes are those of the fragments.");
  }
  for (const id of Object.keys(tallyCounts).sort()) {
    for (const token of ELEMENTS_BY_ID[id].hazards) add(profile.hazards, token);
    for (const token of ELEMENTS_BY_ID[id].containment) add(profile.containment, token);
  }
  const hottest = Math.max(...Object.keys(tallyCounts).map((id) => ELEMENTS_BY_ID[id].envelope.tMax));
  const coldest = Math.min(...Object.keys(tallyCounts).map((id) => ELEMENTS_BY_ID[id].envelope.tMin));
  profile.envelope.tMin = Math.round(Math.min(coldest, 20));
  profile.envelope.tMax = Math.round(Math.min(hottest, Math.max(facts.limit, profile.envelope.tMin + 1)));
  profile.envelope.pMin = 0.01;
  profile.envelope.pMax = 500;
  profile.phase = total <= 2 && perAtom < 1.2 ? "gas" : "solid";
  return profile;
}

function combine(counts, environment) {
  const rows = Object.keys(counts)
    .sort()
    .map((elementId) => ({ elementId, count: counts[elementId], isotope: "common" }));
  return emergeProfile(rows, environment);
}


function closeEnvelope(profile) {
  const inverted =
    profile.envelope.tMin > profile.envelope.tMax ||
    profile.envelope.pMin > profile.envelope.pMax;
  profile.empty = inverted;
  if (inverted && !profile.notes.includes(EMPTY_ENVELOPE_NOTE)) {
    profile.notes.push(EMPTY_ENVELOPE_NOTE);
  }
}

function cloneProfile(profile) {
  const copy = {
    phase: profile.phase,
    envelope: copyEnvelope(profile.envelope),
    containment: [...profile.containment],
    hazards: [...profile.hazards],
    notes: [...profile.notes],
    empty: profile.empty,
  };
  for (const field of FIELD_IDS) copy[field] = profile[field];
  return copy;
}

function applyIsotope(profile, rows) {
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  const rare = rows.reduce((sum, row) => sum + (row.isotope === "rare" ? row.count : 0), 0);
  if (total === 0 || rare === 0) return;
  const share = rare / total;
  profile.density += 6 * share;
  profile.chemical_reactivity += 5 * share;
  profile.electrical_conductivity += 3 * share;
  profile.notes.push(
    "Isotope tag on an element inside the composition. Same molecule id. The delta is small, and it is not a new substance.",
  );
}

function publishVector(profile, environment) {
  const electromagnetic = environment.electromagnetic;
  const vector = {};
  for (const field of FIELD_IDS) {
    let value = profile[field];
    if (field === "density") value *= environment.massScale;
    else if (field === "electrical_conductivity") value *= 0.5 + 0.5 * electromagnetic;
    else if (field === "electrical_storage") value *= 0.65 + 0.35 * electromagnetic;
    else if (field === "chemical_reactivity") value *= 0.75 + 0.25 * electromagnetic;
    vector[field] = field === "density" ? Math.round(value) : clamp(Math.round(value), 0, 100);
  }
  return vector;
}

function normalizeRows(composition, rejected) {
  if (!Array.isArray(composition)) return [];
  const rows = [];
  for (const raw of composition) {
    if (!raw || typeof raw.elementId !== "string") continue;
    if (raw.elementId.startsWith("xt_")) {
      rejected.push(raw.elementId);
      continue;
    }
    const element = ELEMENTS_BY_ID[raw.elementId];
    if (!element) continue;
    const count = Math.round(finite(raw.count, 1));
    if (count <= 0) continue;
    rows.push({
      elementId: element.id,
      count: clamp(count, 1, 12),
      isotope: raw.isotope === "rare" ? "rare" : "common",
    });
  }
  return rows;
}

function normalizeEnvironment(environment) {
  const source = environment && typeof environment === "object" ? environment : {};
  return {
    temperature: finite(source.temperature, BASELINE.temperature),
    pressure: finite(source.pressure, BASELINE.pressure),
    electromagnetic: finite(source.electromagnetic, BASELINE.electromagnetic),
    massScale: finite(source.massScale, BASELINE.massScale),
  };
}

function departureOf(profile, environment) {
  if (profile.empty) return { temperature: "empty", pressure: "empty" };
  const { tMin, tMax, pMin, pMax } = profile.envelope;
  return {
    temperature:
      environment.temperature < tMin ? "below" : environment.temperature > tMax ? "above" : "inside",
    pressure:
      environment.pressure < pMin ? "below" : environment.pressure > pMax ? "above" : "inside",
  };
}

function finishProfile(profile) {
  for (const field of FIELD_IDS) {
    if (field === "density") continue;
    profile[field] = clamp(profile[field], 0, 100);
  }
  profile.containment = sortTokens(profile.containment, CONTAINMENT_ORDER);
  profile.hazards = sortTokens(
    profile.hazards.filter((token) => STANDING_HAZARDS.has(token)),
    HAZARD_ORDER,
  );
  vet(profile.containment, CONTAINMENT_OK, "containment_needs");
  vet(profile.hazards, HAZARD_OK, "hazards");
  if (profile.containment.includes("extra_table")) {
    throw new Error("A table molecule cannot carry extra_table containment.");
  }
}

function emptyResult(environment, rejected) {
  const notes = ["Add elements from the table. A molecule is a formula on those twenty-four, not a new element."];
  if (rejected.length > 0) {
    notes.unshift(refusalNote(rejected));
  }
  return {
    schema_version: SCHEMA_VERSION,
    empty: true,
    identity: null,
    composition: [],
    environment: postedEnvironment(environment),
    envelope: null,
    inside: false,
    departure: null,
    failures: [],
    conditions: [],
    vector: null,
    baseline: null,
    phase_at_reference: null,
    containment_needs: [],
    hazards: [],
    reactions: [],
    notes,
  };
}

function refusalNote(rejected) {
  const ids = [...new Set(rejected)].join(", ");
  return `Refused ${ids}. Extra-table matter cannot join a molecule, and this bench will not publish a mixed tank.`;
}

function postedEnvironment(environment) {
  return {
    temperature: environment.temperature,
    pressure: environment.pressure,
    electromagnetic: environment.electromagnetic,
    massScale: environment.massScale,
    atmosphere: "reserved-unused",
  };
}

function constantConditions(vector, environment) {
  const dielectric =
    environment.electromagnetic >= 2.05 &&
    vector.electrical_storage >= 70 &&
    vector.electrical_conductivity <= 20;
  if (!dielectric) return [];
  return ["electrical_breakdown"];
}

export function simulate(composition, environmentInput) {
  const rejected = [];
  const rows = normalizeRows(composition, rejected);
  const environment = normalizeEnvironment(environmentInput);
  if (rows.length === 0) return emptyResult(environment, rejected);

  const counts = tally(rows);
  const identity = identify(counts);
  const emerged = combine(counts, environment);
  const profile = identity.profile ? cloneProfile(identity.profile) : emerged;
  if (identity.profile) {
    for (const field of FIELD_IDS) profile[field] = emerged[field];
    const fragment = emerged.notes.find((note) => note.startsWith("The primary bonds"));
    if (fragment && !profile.notes.includes(fragment)) profile.notes.push(fragment);
  }
  applyIsotope(profile, rows);
  closeEnvelope(profile);
  finishProfile(profile);

  const departure = departureOf(profile, environment);
  const notes = [...profile.notes];
  if (rejected.length > 0) notes.unshift(refusalNote(rejected));
  if (identity.kind === "native") {
    const total = rows.reduce((sum, row) => sum + row.count, 0);
    if (total !== 1) {
      notes.push("Formula count does not scale the native vector. It is still the one elemental molecule.");
    }
  }

  const envelope = {
    tMin: profile.envelope.tMin,
    tMax: profile.envelope.tMax,
    pMin: profile.envelope.pMin,
    pMax: profile.envelope.pMax,
    empty: profile.empty,
    atmosphere: "reserved-unused",
  };

  const baseIdentity = {
    id: identity.id,
    name: identity.name,
    scope: identity.scope,
    origin_seed: identity.origin_seed,
    class: "molecule",
    kind: identity.kind,
  };

  const baselineEnv = { ...environment, electromagnetic: 1, massScale: 1 };
  const vector = publishVector(profile, environment);
  const baseline = publishVector(profile, baselineEnv);
  const conditions = constantConditions(vector, environment);
  vet(conditions, HAZARD_OK, "condition");
  if (conditions.includes("electrical_breakdown")) {
    notes.push(
      "Stub condition: this electromagnetic pin breaks a dielectric charge path. It is not an envelope failure, and the vector is still published.",
    );
  }

  return {
    schema_version: SCHEMA_VERSION,
    empty: false,
    identity: baseIdentity,
    composition: rows.map((row) => ({ ...row })),
    environment: postedEnvironment(environment),
    envelope,
    inside: true,
    departure,
    failures: [],
    conditions,
    vector,
    baseline,
    phase_at_reference: profile.phase,
    containment_needs: [...profile.containment],
    hazards: [...profile.hazards],
    reactions: [...identity.reactions],
    notes,
  };
}
