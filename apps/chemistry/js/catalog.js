// One molecule list and one assay body, shared by the chemistry bench and the
// printing bench. A click is the caller's business.

import {
  ELEMENTS,
  ELEMENTS_BY_ID,
  SHARED_MOLECULES,
  VECTOR_FIELDS,
  band,
} from "./atlas.js";
import { buildGeometry } from "./geometry.js";
import { simulate } from "./simulate.js";
import { formatOccupancy, formatPlain, phaseOf } from "./solution.js";

export const PRIVATE_KEY = "seedlings-chemistry-private";

export const SHELF = Object.freeze({
  temperature: 290,
  pressure: 1,
  electromagnetic: 1,
  massScale: 1,
});

const FIELD_LABEL = Object.fromEntries(VECTOR_FIELDS);
const SUBSCRIPT = ["₀", "₁", "₂", "₃", "₄", "₅", "₆", "₇", "₈", "₉"];
const behaviourCache = new Map();

export function esc(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[char]);
}

function subscript(value) {
  return String(value).replace(/\d/g, (digit) => SUBSCRIPT[digit]);
}

export function formulaOfCounts(counts) {
  return Object.keys(counts)
    .sort((a, b) => ELEMENTS_BY_ID[a].name.localeCompare(ELEMENTS_BY_ID[b].name))
    .map((id) => `${ELEMENTS_BY_ID[id].name}${counts[id] > 1 ? subscript(counts[id]) : ""}`)
    .join(" · ");
}

export function loadPrivate() {
  try {
    const parsed = JSON.parse(localStorage.getItem(PRIVATE_KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function storePrivate(list) {
  localStorage.setItem(PRIVATE_KEY, JSON.stringify(list));
}

function rowsOfCounts(counts) {
  return Object.keys(counts)
    .sort()
    .map((elementId) => ({ elementId, count: counts[elementId], isotope: "common" }));
}

export function rowsOfChoice(choice) {
  if (!choice) return null;
  if (choice.startsWith("native:")) {
    const elementId = choice.slice("native:".length);
    return ELEMENTS_BY_ID[elementId] ? [{ elementId, count: 1, isotope: "common" }] : null;
  }
  if (choice.startsWith("mix:")) {
    const rows = [];
    for (const part of choice.slice(4).split("+")) {
      const [elementId, countText] = part.split(".");
      const count = Number(countText);
      if (!ELEMENTS_BY_ID[elementId] || !(count > 0)) continue;
      rows.push({ elementId, count, isotope: "common" });
    }
    return rows.length ? rows : null;
  }
  const shared = SHARED_MOLECULES.find((molecule) => molecule.id === choice);
  return shared ? rowsOfCounts(shared.counts) : null;
}

function countsOfRows(rows) {
  const counts = {};
  for (const row of rows) counts[row.elementId] = (counts[row.elementId] || 0) + row.count;
  return counts;
}

function countsOfChoice(choice) {
  const rows = rowsOfChoice(choice);
  return rows ? countsOfRows(rows) : {};
}

export function leadingBehaviour(counts) {
  const key = Object.keys(counts).sort().map((id) => `${id}=${counts[id]}`).join("&");
  if (behaviourCache.has(key)) return behaviourCache.get(key);
  const rows = Object.entries(counts)
    .filter(([, count]) => count > 0)
    .map(([elementId, count]) => ({ elementId, count }));
  let best = "";
  if (rows.length) {
    const vector = simulate(rows, SHELF).vector || {};
    let bestValue = -Infinity;
    for (const [field] of VECTOR_FIELDS) {
      const value = Number(vector[field]);
      if (value > bestValue) {
        best = field;
        bestValue = value;
      } else if (value === bestValue && best === "electrical_conductivity") {
        best = field;
      }
    }
  }
  behaviourCache.set(key, best);
  return best;
}

function entryFromCounts({ choice, title, formula, text, source, counts, rows, kind }) {
  const behaviour = leadingBehaviour(counts);
  return {
    id: choice,
    choice,
    title,
    name: title,
    formula,
    text,
    source,
    kind,
    behaviour,
    category: source === "yours" ? "Yours" : (FIELD_LABEL[behaviour] || "Shared"),
    rows,
  };
}

// Saved molecules, named molecules, and elemental molecules. Both benches
// render this list. Search matches name, formula, and description.
export function catalogEntries() {
  const saved = loadPrivate().map((item) => {
    const rows = rowsOfChoice(item.choice);
    if (!rows) return null;
    const counts = countsOfRows(rows);
    const formula = item.formula || formulaOfCounts(counts);
    return entryFromCounts({
      choice: item.choice,
      title: item.name,
      formula,
      text: `${item.name} ${item.description || ""} ${formula}`,
      source: "yours",
      kind: "yours",
      counts,
      rows,
    });
  }).filter(Boolean);
  const named = SHARED_MOLECULES.map((molecule) => {
    const formula = formulaOfCounts(molecule.counts);
    return entryFromCounts({
      choice: molecule.id,
      title: molecule.name,
      formula,
      text: `${molecule.name} ${formula} ${molecule.notes.join(" ")}`,
      source: "shared",
      kind: "shared",
      counts: molecule.counts,
      rows: rowsOfCounts(molecule.counts),
    });
  });
  const elemental = ELEMENTS.map((element) => entryFromCounts({
    choice: `native:${element.id}`,
    title: element.name,
    formula: element.name,
    text: `${element.name} ${element.epithet} ${element.memorable} ${element.job}`,
    source: "shared",
    kind: "element",
    counts: { [element.id]: 1 },
    rows: [{ elementId: element.id, count: 1, isotope: "common" }],
  }));
  return [...saved, ...named, ...elemental];
}

export function catalogMarkup(entries, { query = "", behaviour = "", source = "all", sort = "name", pressed = "" } = {}) {
  const needle = query.trim().toLowerCase();
  const sortKey = sort === "formula" ? "formula" : "title";
  const visible = entries.filter((entry) => {
    if (source !== "all" && entry.source !== source) return false;
    if (behaviour && entry.behaviour !== behaviour) return false;
    return !needle || entry.text.toLowerCase().includes(needle);
  });
  const categories = [];
  for (const entry of visible) {
    let group = categories.find((item) => item.name === entry.category);
    if (!group) {
      group = { name: entry.category, entries: [] };
      categories.push(group);
    }
    group.entries.push(entry);
  }
  const order = ["Yours", ...VECTOR_FIELDS.map(([, label]) => label)];
  categories.sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));
  for (const group of categories) {
    group.entries.sort((a, b) => a[sortKey].localeCompare(b[sortKey]));
  }
  return categories.map((group) => {
    const open = needle || behaviour || group.name === "Yours" || source === "yours";
    return `<details ${open ? "open" : ""}>
      <summary>${esc(group.name)} <span class="hint">${group.entries.length}</span></summary>
      <ul class="catalog-items">${group.entries.map((entry) => {
        const armed = pressed && pressed === entry.choice ? ` aria-pressed="true"` : "";
        return `<li>
        <button type="button" data-choose="${esc(entry.choice)}"${armed}>
          <strong>${esc(entry.title)}</strong>
          <span>${esc(entry.formula)}</span>
        </button>
      </li>`;
      }).join("")}</ul>
    </details>`;
  }).join("") || `<p class="hint">No molecules match. Save one from the assay, or clear the filters.</p>`;
}

function formatPressure(value) {
  const abs = Math.abs(value);
  const digits = abs >= 100 ? 0 : abs >= 10 ? 1 : abs >= 1 ? 2 : 3;
  return `${value.toFixed(digits)} bar`;
}

function meter(field, label, vector, baseline) {
  const value = vector[field] ?? 0;
  const width = Math.min(100, Math.max(0, value));
  const delta = baseline && baseline[field] !== value
    ? ` <span class="delta">baseline ${baseline[field]}</span>`
    : "";
  return `<div class="meter">
    <div class="meter-top">
      <span class="meter-name">${esc(label)}</span>
      <span class="meter-val" data-field="${field}">${value} · ${band(Math.min(value, 100))}${delta}</span>
    </div>
    <div class="track"><div class="fill" style="width: ${width}%"></div></div>
  </div>`;
}

function notesBlock(notes) {
  if (!notes.length) return "";
  return `<div class="group"><h3>Behaviour</h3><ul class="notes">${notes.map((note) => `<li>${esc(note)}</li>`).join("")}</ul></div>`;
}

// The assay body the chemistry bench posts for one molecule. Labels, character
// meters, and behaviour notes stay this markup on both benches.
export function assayBodyHtml(result, subject) {
  const env = result.environment;
  const posted = `<p class="posted">
      <span>Posted <b id="posted-temperature">${Math.round(env.temperature)}</b> K</span>
      <span><b id="posted-pressure">${esc(formatPressure(env.pressure).replace(" bar", ""))}</b> bar</span>
      <span>electromagnetic <b id="posted-electromagnetic">${env.electromagnetic.toFixed(2)}</b></span>
      <span>mass scale <b id="posted-mass">${env.massScale.toFixed(2)}</b></span>
    </p>`;
  const formulaLine = result.composition.map((row) => {
    const element = ELEMENTS_BY_ID[row.elementId];
    return `${esc(element.name)}${row.count > 1 ? `<sub>${subscript(row.count)}</sub>` : ""}`;
  }).join(" · ");
  const equilibrium = `<p class="verdict ok">${esc(subject.phase)} · E ${esc(subject.energyText)} · occupancy ${esc(subject.occupancyText)}</p>`;
  if (result.composition.length === 1) {
    const element = ELEMENTS_BY_ID[result.composition[0].elementId];
    return `<p class="formula">${formulaLine}</p>
      <p class="position">${esc(element.epithet)}. ${esc(element.memorable)}</p>
      ${posted}
      ${equilibrium}
      <p class="flat">${esc(element.job)}</p>`;
  }
  const vectorBlock = result.vector
    ? `<div class="group"><h3>Character</h3>${VECTOR_FIELDS.map(([field, label]) => meter(field, label, result.vector, result.baseline)).join("")}</div>`
    : "";
  return `<p class="formula">${formulaLine}</p>
    ${posted}
    ${equilibrium}
    ${vectorBlock}
    ${notesBlock(result.notes)}`;
}

export function assayFor(rows, environment) {
  const result = simulate(rows, environment);
  if (!result || result.empty) {
    return {
      result,
      geometry: null,
      html: `<p class="hint">Add an element, then click a molecule in the preview.</p>`,
    };
  }
  const counts = countsOfRows(rows);
  const geometry = buildGeometry(rows, environment);
  const subject = {
    phase: phaseOf(counts, environment),
    energyText: formatPlain(geometry.energy || 0),
    occupancyText: formatOccupancy(geometry.occupancy || 0),
  };
  return { result, geometry, html: assayBodyHtml(result, subject) };
}
