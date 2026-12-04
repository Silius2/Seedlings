import {
  CONTAINMENT_GLOSS,
  ELEMENTS_BY_ID,
  FAMILIES,
  HAZARD_GLOSS,
  SHARED_BY_ID,
  SHARED_MOLECULES,
  TABLE_SEATS,
  VECTOR_FIELDS,
  band,
} from "./atlas.js";
import { buildGeometry } from "./geometry.js";
import { mountPreview } from "./preview.js";
import { simulate } from "./simulate.js";
import { balanceSolution } from "./solution.js";

const MAX_COUNT = 8;
const P_MIN = 0.01;
const P_MAX = 500;

const palette = document.querySelector("#palette");
const formula = document.querySelector("#formula");
const constituents = document.querySelector("#constituents");
const readout = document.querySelector("#readout");
const summary = document.querySelector("#live-summary");
const assayBody = document.querySelector("#assay-body");
const nameInput = document.querySelector("#display-name");
const sharedLoad = document.querySelector("#shared-load");
const clearButton = document.querySelector("#clear");
const previewRoot = document.querySelector("#preview");
const previewWarn = document.querySelector("#preview-warn");
const previewShape = document.querySelector("#preview-shape");
const previewLength = document.querySelector("#preview-length");
const previewCanvas = document.querySelector("#preview-canvas");
const previewView = mountPreview(previewCanvas, document.querySelector("#preview-tip"));
const chargesBox = document.querySelector("#charges");
const solutionFormula = document.querySelector("#solution-formula");
let previewKey = "";
let charges = [{ choice: "", mass: "1" }];

const temperature = document.querySelector("#temperature");
const temperatureNum = document.querySelector("#temperature-num");
const pressure = document.querySelector("#pressure");
const pressureNum = document.querySelector("#pressure-num");
const electromagnetic = document.querySelector("#electromagnetic");
const electromagneticNum = document.querySelector("#electromagnetic-num");
const mass = document.querySelector("#mass");
const massNum = document.querySelector("#mass-num");

let rows = [];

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

  palette.innerHTML = `<h2 id="palette-title">Periodic table</h2>
    <p class="table-note">The second shell holds six electrons, so a full row is six wide: two on the left, four on the right. The first row keeps only the two ends. The last row fills the gap with four transition metals.</p>
    <div class="ptable-scroll">
      <div class="ptable" role="group" aria-label="Periodic table">
        <div class="pocket" style="grid-column: 3 / 7; grid-row: 2 / 4" aria-hidden="true"><span>Transition pocket</span></div>
        ${cells}
      </div>
    </div>
    <p class="xt">Colour is the family, not the column. Strange matter (<code>xt_strange</code>) is extra-table. It is not an element and cannot be added to a molecule. The only mixture is <code>mix_strange_pure</code>, and this bench does not mix it.</p>`;
}

function paintSelection() {
  const chosen = new Set(rows.map((row) => row.elementId));
  for (const button of palette.querySelectorAll("[data-add]")) {
    const on = chosen.has(button.dataset.add);
    button.classList.toggle("in-formula", on);
    button.setAttribute("aria-pressed", on ? "true" : "false");
  }
}

function sharedOptionsMarkup(selected) {
  const natives = ["el_ferron", "el_hydrol", "el_fulmin", "el_aetherine", "el_cuprel", "el_nullon"]
    .map((id) => {
      const element = ELEMENTS_BY_ID[id];
      const value = `native:${id}`;
      return `<option value="${value}" ${selected === value ? "selected" : ""}>${esc(element.name)} native</option>`;
    })
    .join("");
  const shared = SHARED_MOLECULES.map((molecule) => {
    const formulaText = Object.keys(molecule.counts)
      .sort()
      .map((id) => `${ELEMENTS_BY_ID[id].name}${subscript(molecule.counts[id])}`)
      .join(" ");
    return `<option value="${molecule.id}" ${selected === molecule.id ? "selected" : ""}>${esc(molecule.name)} · ${esc(formulaText)}</option>`;
  }).join("");
  return `<option value="" ${selected ? "" : "selected"}>Assembled formula</option><optgroup label="Natives">${natives}</optgroup><optgroup label="Illustrative compounds">${shared}</optgroup>`;
}

function buildSharedOptions() {
  sharedLoad.innerHTML = sharedOptionsMarkup("");
}

function countsOf(source) {
  const counts = {};
  for (const row of source) counts[row.elementId] = (counts[row.elementId] || 0) + row.count;
  return counts;
}

function countKey(counts) {
  return Object.keys(counts)
    .sort()
    .map((id) => `${id}=${counts[id]}`)
    .join("&");
}

function matchingChoice() {
  if (rows.length === 0) return "";
  if (rows.some((row) => row.isotope === "rare")) return "";
  const counts = countsOf(rows);
  const ids = Object.keys(counts);
  if (ids.length === 1) return `native:${ids[0]}`;
  const key = countKey(counts);
  const shared = SHARED_MOLECULES.find((molecule) => countKey(molecule.counts) === key);
  return shared ? shared.id : "";
}

function autoName() {
  const counts = countsOf(rows);
  return Object.entries(counts)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([id]) => ELEMENTS_BY_ID[id].name)
    .join("–");
}

function syncName(result) {
  if (!result.identity) {
    if (document.activeElement !== nameInput) nameInput.value = "";
    nameInput.readOnly = true;
    nameInput.placeholder = "Name appears with a formula";
    nameInput.dataset.mode = "empty";
    return;
  }
  if (result.identity.scope === "shared") {
    nameInput.readOnly = true;
    nameInput.dataset.mode = "shared";
    nameInput.value = result.identity.name;
    nameInput.placeholder = "";
    return;
  }
  nameInput.readOnly = false;
  nameInput.placeholder = autoName();
  if (nameInput.dataset.mode !== "seed" && document.activeElement !== nameInput) {
    nameInput.value = "";
  }
  nameInput.dataset.mode = "seed";
}

function chosenName(result) {
  if (!result.identity) return "";
  if (result.identity.scope === "shared") return result.identity.name;
  return nameInput.value.trim() || autoName();
}

function addElement(elementId) {
  const existing = rows.find((row) => row.elementId === elementId && row.isotope === "common");
  if (existing) {
    if (existing.count < MAX_COUNT) existing.count += 1;
  } else {
    rows.push({ elementId, count: 1, isotope: "common" });
  }
  renderAssembly();
  renderReadout();
}

function loadChoice(value) {
  nameInput.dataset.mode = "";
  if (value.startsWith("native:")) {
    rows = [{ elementId: value.slice("native:".length), count: 1, isotope: "common" }];
  } else if (SHARED_BY_ID[value]) {
    const counts = SHARED_BY_ID[value].counts;
    rows = Object.keys(counts)
      .sort()
      .map((elementId) => ({ elementId, count: counts[elementId], isotope: "common" }));
  }
  renderAssembly();
  renderReadout();
}

function renderFormula() {
  if (rows.length === 0) {
    formula.textContent = "No formula yet.";
    return;
  }
  formula.innerHTML = rows
    .map((row) => {
      const name = esc(ELEMENTS_BY_ID[row.elementId].name);
      const mark = row.isotope === "rare" ? "*" : "";
      return `${name}<sub>${subscript(row.count)}</sub>${mark}`;
    })
    .join(" · ");
}

function renderRows() {
  constituents.innerHTML = rows
    .map((row, index) => {
      const element = ELEMENTS_BY_ID[row.elementId];
      const family = FAMILIES[element.family];
      return `<li class="row" data-index="${index}" style="--swatch: var(--${element.family})">
        <div>
          <strong>${esc(element.name)}</strong>
          <span class="row-meta">${esc(element.id)} · ${esc(family.name)}</span>
        </div>
        <div class="stepper">
          <button type="button" data-op="dec" aria-label="Fewer ${esc(element.name)}" ${row.count <= 1 ? "disabled" : ""}>−</button>
          <span>${row.count}</span>
          <button type="button" data-op="inc" aria-label="More ${esc(element.name)}" ${row.count >= MAX_COUNT ? "disabled" : ""}>+</button>
        </div>
        <select data-op="isotope" aria-label="${esc(element.name)} isotope">
          <option value="common" ${row.isotope === "common" ? "selected" : ""}>common</option>
          <option value="rare" ${row.isotope === "rare" ? "selected" : ""}>rare</option>
        </select>
        <button type="button" class="remove" data-op="remove">Remove</button>
      </li>`;
    })
    .join("");
}

function renderAssembly() {
  renderFormula();
  renderRows();
  paintSelection();
  const choice = matchingChoice();
  if (sharedLoad.value !== choice) sharedLoad.value = choice;
  if (charges[0].choice !== choice) charges[0].choice = choice;
  paintCharges();
}

function mergeRows() {
  const order = [];
  const map = new Map();
  for (const row of rows) {
    const key = `${row.elementId}:${row.isotope}`;
    if (!map.has(key)) {
      map.set(key, { ...row });
      order.push(key);
    } else {
      const kept = map.get(key);
      kept.count = Math.min(MAX_COUNT, kept.count + row.count);
    }
  }
  rows = order.map((key) => map.get(key));
}

function positionSentence(result) {
  const temperatureNow = Math.round(result.environment.temperature);
  const pressureNow = formatPressure(result.environment.pressure);
  if (!result.envelope) return "";
  if (result.envelope.empty) {
    return "The temperature and pressure limits do not overlap, so there is no legal posting.";
  }
  const { tMin, tMax, pMin, pMax } = result.envelope;
  const temperatureText =
    result.departure.temperature === "above"
      ? `Posted ${temperatureNow} K is above ${tMax} K.`
      : result.departure.temperature === "below"
        ? `Posted ${temperatureNow} K is below ${tMin} K.`
        : `${tMax - temperatureNow} K under the hot edge, ${temperatureNow - tMin} K over the cold edge.`;
  const pressureText =
    result.departure.pressure === "above"
      ? `Posted ${pressureNow} is above ${formatPressure(pMax)}.`
      : result.departure.pressure === "below"
        ? `Posted ${pressureNow} is below ${formatPressure(pMin)}.`
        : `Pressure ${pressureNow} is inside ${formatPressure(pMin)}–${formatPressure(pMax)}.`;
  return `${temperatureText} ${pressureText}`;
}

function summaryText(result, name) {
  const env = result.environment;
  const pin = `electromagnetic ×${env.electromagnetic.toFixed(2)}, mass scale ×${env.massScale.toFixed(2)}`;
  if (result.empty) {
    return `No molecule. Posted ${Math.round(env.temperature)} K, ${formatPressure(env.pressure)}, ${pin}.`;
  }
  if (!result.inside) {
    return `Failure ${result.failures.join(", ")}. ${positionSentence(result)} Vector withheld. ${pin}.`;
  }
  return `Inside envelope. ${name} (${result.identity.id}) at ${Math.round(env.temperature)} K and ${formatPressure(env.pressure)}. Electrical conductivity ${result.vector.electrical_conductivity}. ${pin}.`;
}

function meter(field, label, vector, baseline) {
  const value = vector[field];
  const width = clamp(value, 0, 100);
  const delta = baseline && baseline[field] !== value
    ? ` <span class="delta">baseline ${baseline[field]}</span>`
    : "";
  return `<div class="meter">
    <div class="meter-top">
      <span class="meter-name"><code>${field}</code><span class="gloss">${esc(label)}</span></span>
      <span class="meter-val" data-field="${field}">${value} · ${band(Math.min(value, 100))}${delta}</span>
    </div>
    <div class="track"><div class="fill" style="width: ${width}%"></div></div>
  </div>`;
}

function tokenList(tokens, gloss) {
  if (tokens.length === 0) return `<p class="hint">None.</p>`;
  return `<ul class="tokens">${tokens
    .map((token) => `<li class="token" title="${esc(gloss[token] || "")}">${esc(token)}</li>`)
    .join("")}</ul>`;
}

function renderReadout() {
  let result;
  try {
    result = simulate(rows, readEnvironment());
  } catch (error) {
    readout.classList.add("failure");
    summary.textContent = `Bench error. ${error.message}`;
    assayBody.innerHTML = "";
    syncPreview(null);
    return;
  }

  syncPreview(result);
  syncName(result);
  const name = chosenName(result);
  const text = summaryText(result, name);
  summary.textContent = text;
  summary.dataset.temperature = String(Math.round(result.environment.temperature));
  summary.dataset.pressure = String(result.environment.pressure);
  summary.dataset.electromagnetic = result.environment.electromagnetic.toFixed(2);
  summary.dataset.massScale = result.environment.massScale.toFixed(2);
  summary.dataset.status = result.empty ? "empty" : result.inside ? "inside" : "failure";
  summary.dataset.conductivity = result.vector ? String(result.vector.electrical_conductivity) : "";
  summary.dataset.molecule = result.identity ? result.identity.id : "";

  readout.classList.toggle("failure", !result.empty && !result.inside);

  const env = result.environment;
  const posted = `<p class="posted">
      <span>Posted <b id="posted-temperature">${Math.round(env.temperature)}</b> K</span>
      <span><b id="posted-pressure">${esc(formatPressure(env.pressure).replace(" bar", ""))}</b> bar</span>
      <span>electromagnetic <b id="posted-electromagnetic">${env.electromagnetic.toFixed(2)}</b></span>
      <span>mass scale <b id="posted-mass">${env.massScale.toFixed(2)}</b></span>
    </p>`;

  if (result.empty) {
    assayBody.innerHTML = `${posted}
      <p class="position">No molecule is posted, so there is no envelope and no vector. The figures above still follow the controls.</p>
      ${notesBlock(result.notes)}
      ${finePrint()}`;
    return;
  }

  const identity = result.identity;
  const scope = identity.scope === "shared"
    ? `<span class="badge">shared</span>`
    : `<span class="badge local">seed-local · ${esc(identity.origin_seed)}</span>`;
  const identityBlock = `<div class="identity">
      <span class="name">${esc(name)}</span>
      <code>${esc(identity.id)}</code>
      ${scope}
      <span class="badge">${esc(identity.class)}</span>
    </div>`;

  const envelope = result.envelope;
  const envelopeLine = envelope.empty
    ? `Temperature ${envelope.tMin}–${envelope.tMax} K does not overlap. Pressure ${formatPressure(envelope.pMin)}–${formatPressure(envelope.pMax)}.`
    : `Temperature ${envelope.tMin}–${envelope.tMax} K · pressure ${formatPressure(envelope.pMin)}–${formatPressure(envelope.pMax)}. Atmosphere ${envelope.atmosphere}.`;

  const verdict = result.inside
    ? `<p class="verdict ok">Inside envelope</p>`
    : `<p class="verdict bad">Failure</p>${tokenList(result.failures, HAZARD_GLOSS)}
       <p>Chemistry does not publish a replacement vector outside the envelope.</p>`;

  const vectorBlock = result.vector
    ? `<div class="group">
        <h3>Industrial vector</h3>
        ${VECTOR_FIELDS.map(([field, label]) => meter(field, label, result.vector, result.baseline)).join("")}
        <div class="phase-row"><code>phase_at_reference</code><strong>${esc(result.phase_at_reference)}</strong></div>
        <p class="flat">Flat at this posting. Moving temperature or pressure inside the envelope does not redraw it.</p>
      </div>
      <div class="group"><h3>containment_needs</h3>${tokenList(result.containment_needs, CONTAINMENT_GLOSS)}</div>
      <div class="group"><h3>hazards</h3>${tokenList(result.hazards, HAZARD_GLOSS)}</div>
      ${result.conditions.length ? `<div class="group"><h3>Condition at this pin</h3>${tokenList(result.conditions, HAZARD_GLOSS)}</div>` : ""}`
    : "";

  const composition = `<div class="group"><h3>Composition</h3><ul class="composition">${result.composition
    .map((row) => {
      const element = ELEMENTS_BY_ID[row.elementId];
      const family = FAMILIES[element.family];
      return `<li><strong>${esc(element.name)}</strong> ×${row.count} · ${esc(row.isotope)} · ${esc(family.name)}
        <span class="who">${esc(element.memorable)}</span></li>`;
    })
    .join("")}</ul>
    <p class="flat">Families label elements. They are not a reaction key, and this molecule has no family of its own. Engineering would bind the molecule id, never an element id.</p></div>`;

  const reactions = result.reactions.length
    ? `<div class="group"><h3>Reaction contracts</h3><ul class="tokens">${result.reactions
        .map((id) => `<li class="token">${esc(id)}</li>`)
        .join("")}</ul><p class="flat">Contracts only. This bench does not run a reaction or build a machine.</p></div>`
    : "";

  assayBody.innerHTML = `${identityBlock}${posted}
    <p class="position">${esc(envelopeLine)} ${esc(positionSentence(result))}</p>
    ${verdict}${vectorBlock}${notesBlock(result.notes)}${composition}${reactions}${finePrint()}`;
}

function syncPreview(result) {
  if (!result) {
    previewView.show([], { refit: true });
    previewKey = "";
    setPreviewWarn("");
    previewShape.textContent = "Assemble a formula and a mass.";
    solutionFormula.textContent = "Enter a formula and a mass.";
    previewLength.hidden = true;
    previewRoot.dataset.warn = "";
    previewRoot.dataset.shape = "";
    previewRoot.dataset.meanLength = "";
    previewRoot.dataset.bonds = "";
    previewRoot.dataset.solution = "";
    previewRoot.dataset.molecules = "0";
    previewCanvas.setAttribute("aria-label", "Three-dimensional molecules. Empty.");
    return;
  }

  const solution = balanceSolution(charges, rows, result.environment);
  const models = solution.products.map((product) => {
    const geometry = buildGeometry(product.rows, result.environment.electromagnetic);
    const posted = simulate(product.rows, result.environment);
    const impossible = geometry.impossible || Boolean(posted.envelope && posted.envelope.empty);
    const unstable = !impossible && !posted.inside;
    return {
      key: product.key,
      atoms: geometry.atoms,
      bonds: geometry.bonds,
      label: product.name,
      massText: product.massText,
      warn: impossible ? "impossible" : unstable ? "unstable" : "",
      shape: geometry.shape,
      meanLength: geometry.meanLength,
    };
  });
  const key = models.map((model) => model.key).join("||");
  const cellWarn = models.length > 1;
  previewView.show(models.map((model) => ({ ...model, warn: cellWarn ? model.warn : "" })), { refit: key !== previewKey });
  previewKey = key;

  const banner = models.length === 1 ? (models[0].warn || "") : "";
  setPreviewWarn(banner);
  const caption = models.length
    ? models.map((model) => model.label).join(" · ")
    : rows.length
      ? "Enter a mass."
      : "Assemble a formula and a mass.";
  previewShape.textContent = caption;
  solutionFormula.textContent = solution.equations.length ? solution.equations.join("\n") : caption;
  const lengths = models.map((model) => model.meanLength).filter((length) => length != null);
  const mean = lengths.length ? lengths.reduce((sum, length) => sum + length, 0) / lengths.length : null;
  previewLength.hidden = mean == null;
  previewLength.textContent = mean == null ? "" : `Mean bond length ${mean.toFixed(2)}`;
  previewRoot.dataset.warn = banner;
  previewRoot.dataset.shape = models.map((model) => model.shape).join("|");
  previewRoot.dataset.meanLength = mean == null ? "" : mean.toFixed(3);
  previewRoot.dataset.bonds = models.map((model) => model.bonds.map((bond) => bond.label).join(",")).join(" || ");
  previewRoot.dataset.solution = solution.equations.join(" / ");
  previewRoot.dataset.molecules = String(models.length);
  const warningText = banner === "impossible" ? " Molecule impossible." : banner === "unstable" ? " Molecule unstable." : "";
  previewCanvas.setAttribute("aria-label", `Three-dimensional molecules. ${caption}.${warningText}`);
}

function paintCharges() {
  const structural = charges.map((charge) => charge.choice).join("|");
  if (chargesBox.dataset.structural !== structural) {
    chargesBox.innerHTML = charges.map((charge, index) => `<div class="charge">
      <select data-charge="${index}" aria-label="Formula ${index + 1}">${sharedOptionsMarkup(charge.choice)}</select>
      <input data-mass="${index}" type="number" min="0" step="any" value="${esc(charge.mass)}" aria-label="Mass ${index + 1} in kilograms" inputmode="decimal">
      <span class="kg">kg</span>
      <button type="button" class="add-charge" data-add-charge="${index}" aria-label="Add formula">+</button>
      ${charges.length > 1 ? `<button type="button" class="remove" data-remove-charge="${index}">Remove</button>` : ""}
    </div>`).join("");
    chargesBox.dataset.structural = structural;
    return;
  }
  for (const select of chargesBox.querySelectorAll("select[data-charge]")) {
    const index = Number(select.dataset.charge);
    if (document.activeElement !== select && select.value !== charges[index].choice) select.value = charges[index].choice;
  }
}

function setPreviewWarn(kind) {
  previewWarn.hidden = kind !== "impossible" && kind !== "unstable";
  previewWarn.className = `preview-warn ${kind}`;
  previewWarn.textContent = kind === "impossible" ? "Molecule impossible" : kind === "unstable" ? "Molecule unstable" : "";
}

function notesBlock(notes) {
  if (!notes.length) return "";
  return `<div class="group"><h3>Behaviour</h3><ul class="notes">${notes.map((note) => `<li>${esc(note)}</li>`).join("")}</ul></div>`;
}

function finePrint() {
  return `<p class="fine">Schema 1.2. Separation is not on this slip: possessing a formula here is not a processing recipe. A stranger’s tank would not show a seed-local vector. K and bar are bench display units.</p>`;
}

palette.addEventListener("click", (event) => {
  const button = event.target.closest("[data-add]");
  if (!button) return;
  addElement(button.dataset.add);
});

constituents.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  const index = Number(button.closest("[data-index]").dataset.index);
  const row = rows[index];
  if (!row) return;
  if (button.dataset.op === "inc" && row.count < MAX_COUNT) row.count += 1;
  if (button.dataset.op === "dec" && row.count > 1) row.count -= 1;
  if (button.dataset.op === "remove") rows.splice(index, 1);
  renderAssembly();
  renderReadout();
});

constituents.addEventListener("change", (event) => {
  const select = event.target.closest("select[data-op='isotope']");
  if (!select) return;
  const index = Number(select.closest("[data-index]").dataset.index);
  rows[index].isotope = select.value === "rare" ? "rare" : "common";
  mergeRows();
  renderAssembly();
  renderReadout();
});

clearButton.addEventListener("click", () => {
  rows = [];
  nameInput.dataset.mode = "";
  nameInput.value = "";
  renderAssembly();
  renderReadout();
});

sharedLoad.addEventListener("change", () => {
  if (!sharedLoad.value) {
    renderAssembly();
    renderReadout();
    return;
  }
  charges[0].choice = sharedLoad.value;
  loadChoice(sharedLoad.value);
});

chargesBox.addEventListener("change", (event) => {
  const select = event.target.closest("select[data-charge]");
  if (!select) return;
  const index = Number(select.dataset.charge);
  charges[index].choice = select.value;
  if (index === 0) {
    if (select.value) loadChoice(select.value);
    else {
      renderAssembly();
      renderReadout();
    }
    return;
  }
  paintCharges();
  renderReadout();
});

chargesBox.addEventListener("input", (event) => {
  const field = event.target.closest("input[data-mass]");
  if (!field) return;
  charges[Number(field.dataset.mass)].mass = field.value;
  renderReadout();
});

chargesBox.addEventListener("click", (event) => {
  const add = event.target.closest("[data-add-charge]");
  const remove = event.target.closest("[data-remove-charge]");
  if (add) {
    charges.push({ choice: "", mass: "1" });
    paintCharges();
    renderReadout();
  }
  if (remove) {
    charges.splice(Number(remove.dataset.removeCharge), 1);
    if (charges.length === 0) charges.push({ choice: "", mass: "1" });
    paintCharges();
    renderReadout();
  }
});

nameInput.addEventListener("input", () => {
  renderReadout();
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

buildPalette();
buildSharedOptions();
renderAssembly();
renderReadout();
