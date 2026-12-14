import {
  ELEMENTS,
  ELEMENTS_BY_ID,
  SHARED_MOLECULES,
  TABLE_SEATS,
  VECTOR_FIELDS,
  band,
} from "./atlas.js";
import { buildGeometry, toggleBond, withBonds } from "./geometry.js";
import { mountPreview } from "./preview.js";
import { simulate } from "./simulate.js";
import { balanceSolution, compositionOf, knownGraphName } from "./solution.js";

const P_MIN = 0.01;
const P_MAX = 500;
const PRIVATE_KEY = "seedlings-chemistry-private";

const palette = document.querySelector("#palette");
const moleculeSearch = document.querySelector("#molecule-search");
const moleculeBehaviour = document.querySelector("#molecule-behaviour");
const moleculeSort = document.querySelector("#molecule-sort");
const moleculeList = document.querySelector("#molecule-list");
let catalogSource = "all";
const readout = document.querySelector("#readout");
const summary = document.querySelector("#live-summary");
const assayBody = document.querySelector("#assay-body");
const saveForm = document.querySelector("#save-molecule");
const saveName = document.querySelector("#save-name");
const saveNote = document.querySelector("#save-note");
const saveStatus = document.querySelector("#save-status");
const previewRoot = document.querySelector("#preview");
const previewShape = document.querySelector("#preview-shape");
const previewLength = document.querySelector("#preview-length");
const previewCanvas = document.querySelector("#preview-canvas");
let assayKey = "";
const graphEdits = new Map();
let arm = null;
const previewView = mountPreview(previewCanvas, document.querySelector("#preview-tip"), (event) => {
  const key = event && event.key ? event.key : event;
  assayKey = key || "";
  const environment = readEnvironment();
  const solution = balanceSolution(charges, [], environment);
  const product = solution.products.find((item) => item.key === key);
  if (product && event && event.action === "remove") {
    const geometry = geometryFor(product, environment);
    const next = toggleBond(geometry, event.i, event.j, environment);
    graphEdits.set(key, next.bonds.map((bond) => ({ i: bond.i, j: bond.j, order: bond.order })));
    arm = null;
  } else if (product && event && event.action === "atom") {
    if (arm && arm.key === key && arm.index !== event.index) {
      const geometry = geometryFor(product, environment);
      const next = toggleBond(geometry, arm.index, event.index, environment);
      graphEdits.set(key, next.bonds.map((bond) => ({ i: bond.i, j: bond.j, order: bond.order })));
      arm = null;
    } else if (arm && arm.key === key && arm.index === event.index) {
      arm = null;
    } else {
      arm = { key, index: event.index };
    }
  }
  renderReadout();
});
const chargesBox = document.querySelector("#charges");
const solutionFormula = document.querySelector("#solution-formula");
const stoichiometry = document.querySelector("#stoichiometry");
const structureBox = document.querySelector("#structure");
let previewKey = "";
let charges = [];
let assayed = null;

const temperature = document.querySelector("#temperature");
const temperatureNum = document.querySelector("#temperature-num");
const pressure = document.querySelector("#pressure");
const pressureNum = document.querySelector("#pressure-num");
const electromagnetic = document.querySelector("#electromagnetic");
const electromagneticNum = document.querySelector("#electromagnetic-num");
const mass = document.querySelector("#mass");
const massNum = document.querySelector("#mass-num");

const SUBSCRIPT = ["₀", "₁", "₂", "₃", "₄", "₅", "₆", "₇", "₈", "₉"];

function subscript(value) {
  return String(value).replace(/\d/g, (digit) => SUBSCRIPT[digit]);
}

function esc(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[char]);
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function formatPressure(value) {
  const abs = Math.abs(value);
  const digits = abs >= 100 ? 0 : abs >= 10 ? 1 : abs >= 1 ? 2 : 3;
  return `${value.toFixed(digits)} bar`;
}

function pressureInputString(value) {
  const abs = Math.abs(value);
  const digits = abs >= 100 ? 0 : abs >= 10 ? 1 : abs >= 1 ? 2 : 3;
  return value.toFixed(digits);
}

function pressureToSlider(value) {
  const clamped = clamp(value, P_MIN, P_MAX);
  const t = (Math.log(clamped) - Math.log(P_MIN)) / (Math.log(P_MAX) - Math.log(P_MIN));
  return String(Math.round(t * 1000));
}

function sliderToPressure(slider) {
  const t = Number(slider) / 1000;
  return Math.exp(Math.log(P_MIN) + t * (Math.log(P_MAX) - Math.log(P_MIN)));
}

function readEnvironment() {
  return {
    temperature: clamp(Number(temperatureNum.value), 0, 2400),
    pressure: clamp(Number(pressureNum.value), P_MIN, P_MAX),
    electromagnetic: clamp(Number(electromagneticNum.value), 0.25, 2.5),
    massScale: clamp(Number(massNum.value), 0.5, 2),
  };
}

function buildPalette() {
  const cells = TABLE_SEATS.map((place) => {
    const element = ELEMENTS_BY_ID[place.id];
    const transition = place.transition ? " transition" : "";
    return `<button type="button" class="element${transition}" data-add="${element.id}" data-spot="${place.spot}" style="--swatch: var(--${element.family}); grid-column: ${place.column}; grid-row: ${place.period}" title="${esc(place.gloss)} ${esc(element.memorable)}">
      <span class="spot">${place.spot}</span>
      <span class="el-name">${esc(element.name)}</span>
      <span class="el-tag">${esc(element.epithet)}</span>
    </button>`;
  }).join("");

  palette.classList.add("collapsed");
  palette.innerHTML = `<div class="panel-head title-row">
      <h2 id="palette-title">Periodic table</h2>
      <button type="button" class="fold" data-fold="palette" aria-expanded="false" aria-controls="palette-body">Show</button>
    </div>
    <div id="palette-body">
    <p class="table-note">The second shell holds six electrons, so a full row is six wide: two on the left, four on the right. The first row keeps only the two ends. The last row fills the gap with four transition metals.</p>
    <div class="ptable-scroll">
      <div class="ptable" role="group" aria-label="Periodic table">
        <div class="pocket" style="grid-column: 3 / 7; grid-row: 2 / 4" aria-hidden="true"><span>Transition pocket</span></div>
        ${cells}
      </div>
    </div>
    <p class="xt">Colour is the family, not the column. Strange matter (<code>xt_strange</code>) is extra-table. It is not an element and cannot be added to a molecule. The only mixture is <code>mix_strange_pure</code>, and this bench does not mix it.</p>
    </div>`;
}

function geometryFor(product, environment) {
  const built = buildGeometry(product.rows, environment);
  const specs = graphEdits.get(product.key);
  if (!specs) return built;
  return withBonds(built, specs, environment);
}

function drawnName(product, geometry) {
  if (!graphEdits.has(product.key)) return product.name;
  return knownGraphName(geometry) || formulaOfCounts(product.counts || countMap(product.rows));
}

function countMap(rows) {
  const counts = {};
  for (const row of rows || []) counts[row.elementId] = (counts[row.elementId] || 0) + row.count;
  return counts;
}

function paintSelection() {
  const chosen = new Set(
    charges
      .filter((charge) => charge.choice.startsWith("native:"))
      .map((charge) => charge.choice.slice("native:".length)),
  );
  for (const button of palette.querySelectorAll("[data-add]")) {
    const on = chosen.has(button.dataset.add);
    button.classList.toggle("in-formula", on);
    button.setAttribute("aria-pressed", on ? "true" : "false");
  }
}

function formulaOfCounts(counts) {
  return Object.keys(counts)
    .sort((a, b) => ELEMENTS_BY_ID[a].name.localeCompare(ELEMENTS_BY_ID[b].name))
    .map((id) => `${ELEMENTS_BY_ID[id].name}${counts[id] > 1 ? subscript(counts[id]) : ""}`)
    .join(" · ");
}

function chargeOptionsMarkup(selected) {
  const elements = ELEMENTS.map((element) => {
    const value = `native:${element.id}`;
    return `<option value="${value}" ${selected === value ? "selected" : ""}>${esc(element.name)}</option>`;
  }).join("");
  const shared = SHARED_MOLECULES.map((molecule) => {
    const formulaText = formulaOfCounts(molecule.counts);
    return `<option value="${molecule.id}" ${selected === molecule.id ? "selected" : ""}>${esc(formulaText)}</option>`;
  }).join("");
  const saved = loadPrivate().map((item) => {
    return `<option value="${esc(item.choice)}" ${selected === item.choice ? "selected" : ""}>${esc(item.formula)}</option>`;
  }).join("");
  const savedGroup = saved ? `<optgroup label="Saved">${saved}</optgroup>` : "";
  return `<optgroup label="Elements">${elements}</optgroup><optgroup label="Molecules">${shared}</optgroup>${savedGroup}`;
}

function loadPrivate() {
  try {
    const parsed = JSON.parse(localStorage.getItem(PRIVATE_KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function storePrivate(list) {
  localStorage.setItem(PRIVATE_KEY, JSON.stringify(list));
}

function addCharge(choice) {
  charges.push({ choice, mass: "1" });
  paintCharges();
  paintSelection();
  renderReadout();
}

function countsOfChoice(choice) {
  const counts = {};
  for (const row of compositionOf(choice, [])) {
    counts[row.elementId] = (counts[row.elementId] || 0) + row.count;
  }
  return counts;
}

// Shelf headings use the posting the bench opens on, so the list matches the
// assay you read before moving a condition.
const SHELF = Object.freeze({
  temperature: 290,
  pressure: 1,
  electromagnetic: 1,
  massScale: 1,
});

const FIELD_LABEL = Object.fromEntries(VECTOR_FIELDS);

// The heading is the strongest assay attribute. Electrical conductivity takes
// the heading only when it is strictly stronger than every other attribute;
// a tie keeps the earlier field in VECTOR_FIELDS.
function leadingBehaviour(counts) {
  const rows = Object.entries(counts)
    .filter(([, count]) => count > 0)
    .map(([elementId, count]) => ({ elementId, count }));
  if (!rows.length) return "";
  const vector = simulate(rows, SHELF).vector;
  let best = "";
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
  return best;
}

function catalogEntries() {
  const saved = loadPrivate().map((item) => {
    return {
      choice: item.choice,
      title: item.name,
      formula: item.formula,
      text: `${item.name} ${item.description || ""} ${item.formula}`,
      source: "yours",
      behaviour: leadingBehaviour(countsOfChoice(item.choice)),
      category: "Yours",
    };
  });
  const shared = SHARED_MOLECULES.map((molecule) => {
    const formula = formulaOfCounts(molecule.counts);
    const behaviour = leadingBehaviour(molecule.counts);
    return {
      choice: molecule.id,
      title: molecule.name,
      formula,
      text: `${molecule.name} ${formula} ${molecule.notes.join(" ")}`,
      source: "shared",
      behaviour,
      category: FIELD_LABEL[behaviour] || "Shared",
    };
  });
  return [...saved, ...shared];
}

function renderCatalog() {
  const query = moleculeSearch.value.trim().toLowerCase();
  const behaviour = moleculeBehaviour.value;
  const sortKey = moleculeSort.value === "formula" ? "formula" : "title";
  const entries = catalogEntries().filter((entry) => {
    if (catalogSource !== "all" && entry.source !== catalogSource) return false;
    if (behaviour && entry.behaviour !== behaviour) return false;
    return !query || entry.text.toLowerCase().includes(query);
  });
  const categories = [];
  for (const entry of entries) {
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
  moleculeList.innerHTML = categories.map((group) => {
    const open = query || behaviour || group.name === "Yours" || catalogSource === "yours";
    return `<details ${open ? "open" : ""}>
      <summary>${esc(group.name)} <span class="hint">${group.entries.length}</span></summary>
      <ul class="catalog-items">${group.entries.map((entry) => `<li>
        <button type="button" data-choose="${esc(entry.choice)}">
          <strong>${esc(entry.title)}</strong>
          <span>${esc(entry.formula)}</span>
        </button>
      </li>`).join("")}</ul>
    </details>`;
  }).join("") || `<p class="hint">No molecules match. Save one from the assay, or clear the filters.</p>`;
}

function meter(field, label, vector, baseline) {
  const value = vector[field];
  const width = clamp(value, 0, 100);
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

function renderReadout() {
  const environment = readEnvironment();
  const solution = balanceSolution(charges, [], environment);
  if (!solution.products.some((product) => product.key === assayKey)) {
    assayKey = solution.products[0] ? solution.products[0].key : "";
  }
  const subject = solution.products.find((product) => product.key === assayKey) || null;
  let result = null;
  try {
    result = subject ? simulate(subject.rows, environment) : null;
  } catch (error) {
    readout.classList.remove("failure");
    summary.textContent = `Bench error. ${error.message}`;
    assayBody.innerHTML = `<p>${esc(error.message)}</p>`;
    syncPreview(null, environment);
    return;
  }

  const liveKeys = new Set(solution.products.map((product) => product.key));
  for (const key of graphEdits.keys()) {
    if (!liveKeys.has(key)) graphEdits.delete(key);
  }
  if (arm && !liveKeys.has(arm.key)) arm = null;
  syncPreview(solution, environment);
  const drawn = subject ? geometryFor(subject, environment) : null;
  const name = subject ? drawnName(subject, drawn) : "";
  assayed = subject ? { name, rows: subject.rows, key: subject.key } : null;
  if (document.activeElement !== saveName && saveName.dataset.for !== assayKey) {
    saveName.value = name;
    saveName.dataset.for = assayKey;
  }
  if (document.activeElement !== saveNote && saveNote.dataset.for !== assayKey) {
    saveNote.value = "";
    saveNote.dataset.for = assayKey;
  }

  summary.textContent = name || "Select a molecule.";
  summary.dataset.temperature = String(Math.round(environment.temperature));
  summary.dataset.pressure = String(environment.pressure);
  summary.dataset.electromagnetic = environment.electromagnetic.toFixed(2);
  summary.dataset.massScale = environment.massScale.toFixed(2);
  summary.dataset.molecule = result && result.identity ? result.identity.id : "";
  summary.dataset.conductivity = result && result.vector ? String(result.vector.electrical_conductivity) : "";

  if (!subject || !result || result.empty) {
    readout.classList.remove("failure");
    summary.dataset.status = "empty";
    assayBody.innerHTML = `<p class="hint">Add an element, then click a molecule in the preview.</p>`;
    return;
  }

  const elemental = result.composition.length === 1;
  readout.classList.remove("failure");
  summary.dataset.status = "inside";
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
  if (elemental) {
    const element = ELEMENTS_BY_ID[result.composition[0].elementId];
    assayBody.innerHTML = `<p class="formula">${formulaLine}</p>
      <p class="position">${esc(element.epithet)}. ${esc(element.memorable)}</p>
      ${posted}
      ${equilibrium}
      <p class="flat">${esc(element.job)}</p>`;
    return;
  }
  const vectorBlock = result.vector
    ? `<div class="group"><h3>Character</h3>${VECTOR_FIELDS.map(([field, label]) => meter(field, label, result.vector, result.baseline)).join("")}</div>`
    : "";
  assayBody.innerHTML = `<p class="formula">${formulaLine}</p>
    ${posted}
    ${equilibrium}
    ${vectorBlock}
    ${notesBlock(result.notes)}`;
}

function syncPreview(solution, environment) {
  if (!solution) {
    previewView.show([], { refit: true });
    previewKey = "";
    previewShape.textContent = "Click an element to add it.";
    solutionFormula.textContent = "Click an element to add it.";
    previewLength.hidden = true;
    previewRoot.dataset.warn = "";
    previewRoot.dataset.shape = "";
    previewRoot.dataset.meanLength = "";
    previewRoot.dataset.bonds = "";
    previewRoot.dataset.solution = "";
    previewRoot.dataset.molecules = "0";
    previewCanvas.setAttribute("aria-label", "Three-dimensional molecules. Empty.");
    stoichiometry.innerHTML = "";
    structureBox.innerHTML = "";
    return;
  }

  const models = solution.products.map((product) => {
    const geometry = geometryFor(product, environment);
    return {
      key: product.key,
      atoms: geometry.atoms,
      bonds: geometry.bonds,
      lattice: geometry.lattice,
      label: drawnName(product, geometry),
      massText: product.massText,
      shape: geometry.shape,
      meanLength: geometry.meanLength,
      selected: product.key === assayKey,
      armedIndex: arm && arm.key === product.key ? arm.index : -1,
    };
  });
  const key = models.map((model) => model.key).join("||");
  previewView.show(models, { refit: key !== previewKey });
  previewKey = key;

  const caption = models.length
    ? models.map((model) => model.label).join(" · ")
    : "Click an element to add it.";
  previewShape.textContent = caption;
  solutionFormula.textContent = solution.equations.length ? solution.equations.join("\n") : caption;
  const lengths = models.map((model) => model.meanLength).filter((length) => length != null);
  const mean = lengths.length ? lengths.reduce((sum, length) => sum + length, 0) / lengths.length : null;
  previewLength.hidden = mean == null;
  previewLength.textContent = mean == null ? "" : `Mean bond length ${mean.toFixed(2)}`;
  previewRoot.dataset.warn = "";
  previewRoot.dataset.shape = models.map((model) => model.shape).join("|");
  previewRoot.dataset.meanLength = mean == null ? "" : mean.toFixed(3);
  previewRoot.dataset.bonds = models.map((model) => model.bonds.map((bond) => bond.label).join(",")).join(" || ");
  previewRoot.dataset.solution = solution.equations.join(" / ");
  previewRoot.dataset.molecules = String(models.length);
  previewCanvas.setAttribute("aria-label", `Three-dimensional molecules. ${caption}.`);
  const chosen = models.find((model) => model.selected) || models[0];
  structureBox.innerHTML = structureMarkup(chosen);
  stoichiometry.innerHTML = stoichiometryMarkup(solution);
}

function structureMarkup(model) {
  if (!model) return "";
  if (!model.bonds.length) {
    const names = model.atoms.map((atom) => atom.name).join(" · ");
    return `<h3>Structure</h3><p class="hint">${esc(model.label)}. ${esc(names)}. No bond, order 0.</p>`;
  }
  const items = model.bonds.map((bond) => {
    const left = model.atoms[bond.i];
    const right = model.atoms[bond.j];
    const occupancy = Number.isFinite(bond.occupancy) ? ` · occupancy ${bond.occupancy.toFixed(2)}` : "";
    return `<li>${esc(left.name)} — ${esc(right.name)} <b>order ${bond.order}</b> · ${esc(bond.label)}${occupancy}</li>`;
  }).join("");
  const lattice = model.lattice ? `<p class="hint">Ionic metal–halogen edges repeat as a lattice of this formula unit.</p>` : "";
  return `<h3>Structure · ${esc(model.label)}</h3>${lattice}<ul>${items}</ul>`;
}

function stoichiometryMarkup(solution) {
  if (!solution.products.length) return "";
  const rows = [
    ...(solution.inputs || []).map((input) => `<tr>
      <td>${esc(input.name)}</td>
      <td>${esc(input.phase)}</td>
      <td class="num">${esc(input.molesText)}</td>
      <td class="num"></td>
      <td class="num"></td>
      <td class="num"></td>
    </tr>`),
    ...solution.products.map((product) => `<tr>
      <td>${esc(product.name)}</td>
      <td>${esc(product.phase)}</td>
      <td class="num"></td>
      <td class="num">${esc(product.molesText)}</td>
      <td class="num">${esc(product.energyText)}</td>
      <td class="num">${esc(product.occupancyText)}</td>
    </tr>`),
  ].join("");
  const balance = (solution.balance || []).map((row) => `<tr>
    <td>${esc(row.name)}</td>
    <td class="num">${esc(row.inText)}</td>
    <td class="num">${esc(row.outText)}</td>
    <td class="num">${esc(row.deltaText)}</td>
  </tr>`).join("");
  return `<table class="stoich">
    <caption>Stoichiometry</caption>
    <thead><tr><th>Substance</th><th>Phase</th><th>Moles in</th><th>Moles out</th><th>E</th><th>Occupancy</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <table class="balance">
    <caption>Atom balance</caption>
    <thead><tr><th>Element</th><th>In</th><th>Out</th><th>Balance</th></tr></thead>
    <tbody>${balance}</tbody>
  </table>`;
}

function paintCharges() {
  const structural = charges.map((charge) => charge.choice).join("|");
  if (charges.length === 0) {
    chargesBox.dataset.structural = "";
    chargesBox.innerHTML = `<p class="hint">Click an element on the table. It is added here.</p>`;
    return;
  }
  if (chargesBox.dataset.structural !== structural) {
    chargesBox.innerHTML = charges.map((charge, index) => `<div class="charge">
      <select data-charge="${index}" aria-label="Formula ${index + 1}">${chargeOptionsMarkup(charge.choice)}</select>
      <input data-mass="${index}" type="number" min="0" step="any" value="${esc(charge.mass)}" aria-label="Mass ${index + 1} in kilograms" inputmode="decimal">
      <span class="kg">kg</span>
      <button type="button" class="add-charge" data-add-charge="${index}" aria-label="Add formula">+</button>
      <button type="button" class="remove" data-remove-charge="${index}">Remove</button>
    </div>`).join("");
    chargesBox.dataset.structural = structural;
    return;
  }
  for (const select of chargesBox.querySelectorAll("select[data-charge]")) {
    const index = Number(select.dataset.charge);
    if (document.activeElement !== select && select.value !== charges[index].choice) select.value = charges[index].choice;
  }
}

function notesBlock(notes) {
  if (!notes.length) return "";
  return `<div class="group"><h3>Behaviour</h3><ul class="notes">${notes.map((note) => `<li>${esc(note)}</li>`).join("")}</ul></div>`;
}

palette.addEventListener("click", (event) => {
  const button = event.target.closest("[data-add]");
  if (!button) return;
  addCharge(`native:${button.dataset.add}`);
});

moleculeList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-choose]");
  if (!button) return;
  addCharge(button.dataset.choose);
});

moleculeSearch.addEventListener("input", () => {
  renderCatalog();
});

document.querySelector("#assembly").addEventListener("click", (event) => {
  const chip = event.target.closest("[data-source]");
  if (!chip) return;
  catalogSource = chip.dataset.source;
  for (const button of chip.parentElement.querySelectorAll("[data-source]")) {
    button.setAttribute("aria-pressed", button === chip ? "true" : "false");
  }
  renderCatalog();
});

moleculeBehaviour.addEventListener("change", () => {
  renderCatalog();
});

moleculeSort.addEventListener("change", () => {
  renderCatalog();
});

chargesBox.addEventListener("change", (event) => {
  const select = event.target.closest("select[data-charge]");
  if (!select) return;
  charges[Number(select.dataset.charge)].choice = select.value;
  paintSelection();
  renderReadout();
});

chargesBox.addEventListener("input", (event) => {
  const field = event.target.closest("input[data-mass]");
  if (!field) return;
  charges[Number(field.dataset.mass)].mass = field.value;
  renderReadout();
});

document.querySelector("#reset-preview").addEventListener("click", () => {
  charges = [];
  assayKey = "";
  assayed = null;
  graphEdits.clear();
  arm = null;
  paintCharges();
  paintSelection();
  renderReadout();
});

document.querySelector("#reset-environment").addEventListener("click", () => {
  temperature.value = "290";
  temperatureNum.value = "290";
  pressureNum.value = "1";
  pressure.value = pressureToSlider(1);
  electromagnetic.value = "100";
  electromagneticNum.value = "1";
  mass.value = "100";
  massNum.value = "1";
  renderReadout();
});

chargesBox.addEventListener("click", (event) => {
  const add = event.target.closest("[data-add-charge]");
  const remove = event.target.closest("[data-remove-charge]");
  if (add) addCharge("native:el_ferron");
  if (remove) {
    charges.splice(Number(remove.dataset.removeCharge), 1);
    paintCharges();
    paintSelection();
    renderReadout();
  }
});

saveForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const name = saveName.value.trim();
  if (!name || !assayed || assayed.rows.length === 0) {
    saveStatus.textContent = "Select a molecule and give it a name.";
    return;
  }
  const counts = {};
  for (const row of assayed.rows) counts[row.elementId] = (counts[row.elementId] || 0) + row.count;
  const formula = formulaOfCounts(counts);
  const shared = SHARED_MOLECULES.find((molecule) => formulaOfCounts(molecule.counts) === formula);
  const choice = shared ? shared.id : `mix:${Object.keys(counts).sort().map((id) => `${id}.${counts[id]}`).join("+")}`;
  const list = loadPrivate().filter((item) => item.choice !== choice || item.name !== name);
  list.unshift({
    name,
    description: saveNote.value.trim(),
    formula,
    choice,
  });
  storePrivate(list);
  saveStatus.textContent = `Saved ${name}.`;
  renderCatalog();
  paintCharges();
});

function bindLinear(range, number, scale) {
  range.addEventListener("input", () => {
    number.value = scale.fromSlider(range.value);
    renderReadout();
  });
  number.addEventListener("input", () => {
    const value = Number(number.value);
    if (!Number.isFinite(value)) return;
    range.value = scale.toSlider(value);
    renderReadout();
  });
  number.addEventListener("blur", () => {
    const value = clamp(Number(number.value), scale.min, scale.max);
    number.value = scale.show(value);
    range.value = scale.toSlider(value);
    renderReadout();
  });
}

bindLinear(temperature, temperatureNum, {
  min: 0,
  max: 2400,
  fromSlider: (value) => String(Math.round(Number(value))),
  toSlider: (value) => String(Math.round(clamp(value, 0, 2400))),
  show: (value) => String(Math.round(value)),
});

pressure.value = pressureToSlider(Number(pressureNum.value));
pressure.addEventListener("input", () => {
  pressureNum.value = pressureInputString(sliderToPressure(pressure.value));
  renderReadout();
});
pressureNum.addEventListener("input", () => {
  const value = Number(pressureNum.value);
  if (!Number.isFinite(value)) return;
  pressure.value = pressureToSlider(value);
  renderReadout();
});
pressureNum.addEventListener("blur", () => {
  const value = clamp(Number(pressureNum.value), P_MIN, P_MAX);
  pressureNum.value = pressureInputString(value);
  pressure.value = pressureToSlider(value);
  renderReadout();
});

bindLinear(electromagnetic, electromagneticNum, {
  min: 0.25,
  max: 2.5,
  fromSlider: (value) => (Number(value) / 100).toFixed(2),
  toSlider: (value) => String(Math.round(clamp(value, 0.25, 2.5) * 100)),
  show: (value) => value.toFixed(2),
});

bindLinear(mass, massNum, {
  min: 0.5,
  max: 2,
  fromSlider: (value) => (Number(value) / 100).toFixed(2),
  toSlider: (value) => String(Math.round(clamp(value, 0.5, 2) * 100)),
  show: (value) => value.toFixed(2),
});

document.body.addEventListener("click", (event) => {
  const button = event.target.closest("[data-fold]");
  if (!button) return;
  const panel = document.getElementById(button.dataset.fold);
  if (!panel) return;
  const collapsed = !panel.classList.contains("collapsed");
  panel.classList.toggle("collapsed", collapsed);
  button.setAttribute("aria-expanded", collapsed ? "false" : "true");
  button.textContent = collapsed ? "Show" : "Hide";
});

buildPalette();
moleculeBehaviour.insertAdjacentHTML("beforeend", VECTOR_FIELDS.map(([id, label]) => `<option value="${id}">${esc(label)}</option>`).join(""));
renderCatalog();
paintCharges();
renderReadout();

const returnComponents = document.querySelector("#return-components");
if (returnComponents && new URLSearchParams(location.search).get("from") === "components") {
  returnComponents.hidden = false;
  returnComponents.querySelector("a").addEventListener("click", (event) => {
    if (window.parent !== window) {
      event.preventDefault();
      window.parent.postMessage({ source: "seedlings-chemistry", type: "back-to-components" }, location.origin);
    }
  });
}
