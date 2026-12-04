// Qualitative molecule bench. Not a quantum solver and not a curve.
// Inside the temperature/pressure envelope the published vector is flat.
// Outside it, the vector is withheld and a closed-vocabulary failure is posted.
// Named rules below are the editable interior. The atlas never gave magnitudes.

import {
  CONTAINMENT_ORDER,
  ELEMENTS_BY_ID,
  HAZARD_ORDER,
  SCHEMA_VERSION,
  SHARED_MOLECULES,
  VECTOR_FIELDS,
} from "./atlas.js";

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

function bagFrom(counts) {
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  return {
    total,
    counts,
    kinds: Object.keys(counts).length,
    has(id) {
      return (counts[id] || 0) > 0;
    },
    fraction(id) {
      return (counts[id] || 0) / total;
    },
  };
}

// Unnamed partners do not average in. A trace barely moves the vector,
// a real share moves it part way, and a majority still does not land on
// the arithmetic mean. Hazards are copied on any presence so a quiet
// majority cannot launder them. Envelope intersection starts at a
// meaningful share; Fulmin and Aetherine apply their own envelopes later.
function nudge(profile, element, fraction) {
  const gain = fraction >= 0.5 ? 0.62 : fraction >= 0.2 ? 0.28 : 0.08;
  for (const field of FIELD_IDS) {
    profile[field] += (element[field] - profile[field]) * gain;
  }
  if (fraction >= 0.2) {
    profile.envelope.tMin = Math.max(profile.envelope.tMin, element.envelope.tMin);
    profile.envelope.tMax = Math.min(profile.envelope.tMax, element.envelope.tMax);
    profile.envelope.pMin = Math.max(profile.envelope.pMin, element.envelope.pMin);
    profile.envelope.pMax = Math.min(profile.envelope.pMax, element.envelope.pMax);
    for (const token of element.containment) add(profile.containment, token);
  }
  for (const token of element.hazards) add(profile.hazards, token);
}

function setPhase(profile, bag) {
  if (
    bag.fraction("el_hydrol") >= 0.45 ||
    bag.fraction("el_caustis") >= 0.45 ||
    bag.fraction("el_pyron") >= 0.45
  ) {
    profile.phase = "liquid";
  } else if (bag.fraction("el_nullon") >= 0.5) {
    profile.phase = "gas";
  } else {
    profile.phase = "solid";
  }
}

function combine(counts) {
  const bag = bagFrom(counts);
  const dominantId = Object.entries(counts).sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
  )[0][0];
  const profile = profileFromSource(ELEMENTS_BY_ID[dominantId], [
    "Seed-local molecule on the twenty-four-element table. It is not in the shared atlas. This bench cannot diffuse it.",
  ]);

  for (const [id, count] of Object.entries(counts)) {
    if (id === dominantId) continue;
    nudge(profile, ELEMENTS_BY_ID[id], count / bag.total);
  }
  setPhase(profile, bag);
  applyCharacterRules(profile, bag);
  return profile;
}

function applyCharacterRules(profile, bag) {
  const ferron = bag.counts.el_ferron || 0;
  const carbex = bag.counts.el_carbex || 0;
  const lattis = bag.counts.el_lattis || 0;

  if (bag.has("el_ferron") && bag.has("el_carbex") && ferron >= carbex && !bag.has("el_umbral")) {
    profile.structural_strength = Math.max(profile.structural_strength, 88);
    profile.heat_resistance = Math.max(profile.heat_resistance, 74);
    profile.notes.push("Tougher, and less heat-soft, than either Ferron or Carbex native.");
  }

  if (bag.has("el_lattis") && bag.has("el_carbex") && lattis >= carbex && !bag.has("el_ferron")) {
    profile.density = Math.min(profile.density, 30);
    profile.structural_strength = Math.max(profile.structural_strength, 78);
    profile.heat_resistance = Math.min(profile.heat_resistance, 42);
    profile.notes.push("Light lattice: strength-to-weight beats Ferron native. Heat resistance is worse than hullbond.");
  }

  if (bag.has("el_vitrin") && bag.has("el_siltex") && !bag.has("el_aetherine") && !bag.has("el_fulmin")) {
    profile.heat_resistance = Math.max(profile.heat_resistance, 95);
    profile.structural_strength = Math.min(profile.structural_strength, 24);
    profile.envelope.tMax = Math.max(profile.envelope.tMax, 2500);
    profile.envelope.tMin = Math.min(profile.envelope.tMin, 50);
    add(profile.containment, "thermal_rated");
    profile.notes.push("Thermal ceramic: survives heat that melts hullbond, and stays brittle.");
  }

  if (bag.has("el_voltis") && bag.has("el_halex") && !bag.has("el_hydrol")) {
    profile.electrical_storage = Math.max(profile.electrical_storage, 84);
    profile.electrical_conductivity = Math.min(profile.electrical_conductivity, 16);
    profile.phase = "solid";
    add(profile.containment, "dry");
    profile.notes.push("Cell salt: electrical storage in a solid. The containment need is dry, because Hydrol contact is how it dies.");
  }

  if (bag.has("el_galvan") && bag.has("el_vitrin")) {
    profile.electrical_storage = Math.max(profile.electrical_storage, 86);
    profile.electrical_conductivity = Math.min(profile.electrical_conductivity, 8);
    profile.notes.push("Field jar: high electrical storage, low electrical conductivity. Chemistry still does not know what a shield is.");
  }

  if (bag.has("el_voltis") && bag.has("el_halex") && bag.has("el_hydrol")) {
    profile.electrical_storage = Math.min(profile.electrical_storage, 8);
    add(profile.containment, "dry");
    profile.notes.push("Voltis and Halex would store charge, but Hydrol built into the formula kills the cell.");
  }

  if (bag.has("el_pyron") && bag.has("el_hydrol") && !bag.has("el_fulmin")) {
    profile.explosive_behaviour = Math.max(profile.explosive_behaviour, 55);
    profile.phase = "liquid";
    add(profile.hazards, "explosive");
    add(profile.containment, "inert_blanketed");
    add(profile.containment, "pressure_rated");
    profile.notes.push("Hydrol and Pyron prefer water. Anything past that ratio stays in its elemental form.");
  }

  if (bag.has("el_pyron") && bag.has("el_hydrol") && bag.has("el_fulmin")) {
    profile.notes.push("Fulmin in a burn-oil formula is a bomb, not a milder fuel.");
  }

  if (bag.has("el_caustis") && bag.has("el_hydrol")) {
    profile.phase = "liquid";
    profile.chemical_reactivity = Math.max(profile.chemical_reactivity, 80);
    profile.toxicity = Math.max(profile.toxicity, 66);
    add(profile.hazards, "corrosive");
    add(profile.hazards, "toxic");
    add(profile.containment, "inert_blanketed");
    profile.notes.push("Etch bath. A Nullon blanket is what keeps it still. Eating Ferron is a reaction contract, and this bench does not run it.");
  }

  if (bag.has("el_plumbite") && bag.has("el_umbral") && !bag.has("el_ferron")) {
    profile.density = Math.max(profile.density, 84);
    add(profile.containment, "field_quiet");
    profile.notes.push("Quiet mass: damping and liner feedstock. Not a forge.");
  }

  if (
    bag.has("el_ferron") &&
    bag.has("el_plumbite") &&
    bag.has("el_umbral") &&
    bag.kinds === 3
  ) {
    profile.density = Math.max(profile.density, 95);
    profile.structural_strength = Math.max(profile.structural_strength, 92);
    add(profile.containment, "field_quiet");
    add(profile.containment, "pressure_rated");
    profile.notes.push("Ferron, Plumbite, and Umbral together are non-linear dense plate: armour stock, not a blend and not a forge.");
  }

  if (bag.has("el_umbral") && bag.kinds >= 4) {
    profile.structural_strength = Math.min(profile.structural_strength, 28);
    profile.electrical_conductivity = Math.min(profile.electrical_conductivity, 14);
    profile.notes.push("Umbral hates careless alloying. A fourth element and the structure falls off.");
  }

  if (bag.has("el_halex") && bag.has("el_cuprel")) {
    add(profile.hazards, "corrosive");
    profile.chemical_reactivity = Math.max(profile.chemical_reactivity, 62);
    profile.notes.push("Halex corrodes Cuprel.");
  }

  if (bag.has("el_halex") && bag.has("el_ferron")) {
    profile.chemical_reactivity = Math.max(profile.chemical_reactivity, 34);
    profile.notes.push("Ferron rusts slowly with Halex. Slow is not a failure token.");
  }

  if (
    bag.has("el_pyron") &&
    !bag.has("el_hydrol") &&
    (bag.has("el_caustis") || bag.has("el_halex") || bag.has("el_bindor"))
  ) {
    profile.chemical_reactivity = Math.max(profile.chemical_reactivity, 76);
    profile.explosive_behaviour = Math.max(profile.explosive_behaviour, 50);
    profile.notes.push("Pyron wants reactive partners. This is fuel character, not a thruster.");
  }

  const spice = ["el_bindor", "el_auric"].filter(
    (id) => bag.has(id) && bag.fraction(id) > 0 && bag.fraction(id) < 0.2,
  );
  if (spice.length > 0 && bag.total >= 3) {
    profile.chemical_reactivity = Math.max(profile.chemical_reactivity, 70);
    profile.notes.push("A trace of Bindor or Auric rewrites reactivity. The grain is the hook; bulk spice is just the metal.");
  }

  if (bag.fraction("el_nullon") >= 0.35 && !bag.has("el_fulmin")) {
    profile.explosive_behaviour = Math.min(profile.explosive_behaviour, 10);
    profile.chemical_reactivity = Math.min(profile.chemical_reactivity, 16);
    profile.notes.push("Nullon in quantity smothers fuel and bite. It would not smother Fulmin.");
  }

  if (bag.has("el_galvan") && !bag.has("el_vitrin") && (bag.has("el_voltis") || bag.has("el_halex"))) {
    profile.electrical_storage = Math.max(profile.electrical_storage, 70);
    profile.notes.push("Galvan's compounds store charge. The native metal does not.");
  }

  // Aetherine replaces the temperature envelope. It does not publish a warm vector.
  if (bag.has("el_aetherine")) {
    const aetherine = ELEMENTS_BY_ID.el_aetherine;
    profile.envelope.tMin = aetherine.envelope.tMin;
    profile.envelope.tMax = aetherine.envelope.tMax;
    profile.electrical_conductivity = Math.max(
      profile.electrical_conductivity,
      aetherine.electrical_conductivity,
    );
    add(profile.containment, "thermal_rated");
    profile.notes.push(
      "Aetherine pins this molecule to the narrow cold envelope and raises electrical conductivity there. Outside it, the bench posts a failure and withholds a vector.",
    );
  }

  // Fulmin is never diluted, and its narrow envelope still binds after Aetherine.
  if (bag.has("el_fulmin")) {
    const fulmin = ELEMENTS_BY_ID.el_fulmin;
    profile.explosive_behaviour = Math.max(profile.explosive_behaviour, fulmin.explosive_behaviour);
    add(profile.hazards, "explosive");
    add(profile.hazards, "shock_sensitive");
    add(profile.hazards, "toxic");
    add(profile.containment, "shock_isolated");
    profile.envelope.tMin = Math.max(profile.envelope.tMin, fulmin.envelope.tMin);
    profile.envelope.tMax = Math.min(profile.envelope.tMax, fulmin.envelope.tMax);
    profile.envelope.pMin = Math.max(profile.envelope.pMin, fulmin.envelope.pMin);
    profile.envelope.pMax = Math.min(profile.envelope.pMax, fulmin.envelope.pMax);
    profile.notes.push("Fulmin keeps the molecule shock-explosive. A larger quiet fraction does not hide it.");
  }
}

const EMPTY_ENVELOPE_NOTE =
  "The validity envelope is empty. No posted temperature and pressure can make a vector legal, so every environment is a failure.";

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
    else if (field === "structural_strength") value += (electromagnetic - 1) * 18;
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
      count: clamp(count, 1, 8),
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
  const profile = identity.profile ? cloneProfile(identity.profile) : combine(counts);
  applyIsotope(profile, rows);
  closeEnvelope(profile);
  finishProfile(profile);

  const departure = departureOf(profile, environment);
  const inside = departure.temperature === "inside" && departure.pressure === "inside";
  const failures = [];
  if (!inside) {
    failures.push("environment_out_of_envelope");
    if (departure.temperature === "above") failures.push("thermal_decomposition");
  }
  vet(failures, HAZARD_OK, "failure");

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

  if (!inside) {
    return {
      schema_version: SCHEMA_VERSION,
      empty: false,
      identity: baseIdentity,
      composition: rows.map((row) => ({ ...row })),
      environment: postedEnvironment(environment),
      envelope,
      inside: false,
      departure,
      failures,
      conditions: [],
      vector: null,
      baseline: null,
      phase_at_reference: null,
      containment_needs: [],
      hazards: [],
      reactions: [...identity.reactions],
      notes,
    };
  }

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
