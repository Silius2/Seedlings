import { VECTOR_FIELDS, band } from "../../chemistry/js/atlas.js";
import { buildGeometry } from "../../chemistry/js/geometry.js";
import { mountPreview } from "../../chemistry/js/preview.js";
import {
  MAGNETIC_FORCE_FORMULA,
  NEIGHBOUR_PRESSURE_FORMULA,
  STACK_APART_FORCE_FORMULA,
} from "./forces.js";
import {
  DEFAULT_CONDITIONS,
  POWERED_AT,
  behaviourOf,
  moleculeCatalog,
} from "./matter.js";
import {
  FRAME_CAP,
  addTile,
  assess,
  cellForces,
  cellKey,
  cloneWorld,
  emptyWorld,
  failureBounds,
  parseKey,
  removeTop,
  selectionStamp,
  stampAt,
  step,
  toggleMark,
} from "./world.js";

const STORE_KEY = "seedlings-component-bench-v1";
const PRIVATE_KEY = "seedlings-chemistry-private";
const P_MIN = 0.01;
const P_MAX = 500;
const MARKS = ["warp", "strange", "flux"];

const lattice = document.querySelector("#lattice");
const latticeCtx = lattice.getContext("2d");
const stagePanel = document.querySelector(".stage-panel");
const usability = document.querySelector("#usability");
const statusLine = document.querySelector("#status-line");
const latticeMode = document.querySelector("#lattice-mode");
const playButton = document.querySelector("#play");
const scrub = document.querySelector("#scrub");
const scrubEnd = document.querySelector("#scrub-end");
const timeReadout = document.querySelector("#time-readout");
const overlay = document.querySelector("#chemistry-overlay");
const chemistryFrame = document.querySelector("#chemistry-frame");
const moleculeList = document.querySelector("#molecule-list");
const moleculeSearch = document.querySelector("#molecule-search");
const blueprintList = document.querySelector("#blueprint-list");
const blueprintSearch = document.querySelector("#blueprint-search");
const folderList = document.querySelector("#folder-list");
const previewShape = document.querySelector("#preview-shape");
const assaySummary = document.querySelector("#assay-summary");
const assayBody = document.querySelector("#assay-body");

const temperature = document.querySelector("#temperature");
const temperatureNum = document.querySelector("#temperature-num");
const pressure = document.querySelector("#pressure");
const pressureNum = document.querySelector("#pressure-num");
const electromagnetic = document.querySelector("#electromagnetic");
const electromagneticNum = document.querySelector("#electromagnetic-num");
const mass = document.querySelector("#mass");
const massNum = document.querySelector("#mass-num");

const preview = mountPreview(document.querySelector("#preview-canvas"), document.querySelector("#preview-tip"), () => {});

let layout = emptyWorld();
let conditions = { ...DEFAULT_CONDITIONS };
let frames = [];
let index = 0;
let playing = false;
let speed = 1;
let tool = "place";
let space = false;
let panning = false;
let brush = null;
let previewKey = "";
let catalogQuery = "";
let blueprintQuery = "";
let folders = [{ id: "bench", name: "Bench" }];
let folderId = "bench";
let blueprints = [];
let armed = null;
let copyBuffer = null;
let selection = null;
let hover = null;
let ghost = null;
let camera = { x: 0.5, y: 0.5, zoom: 1 };
let playStamp = 0;
let playAccum = 0;
let playFrame = 0;

document.querySelector("#formula-mag").textContent = MAGNETIC_FORCE_FORMULA;
document.querySelector("#formula-apart").textContent = STACK_APART_FORCE_FORMULA;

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

function formatBar(value) {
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

function readConditions() {
  return {
    temperature: clamp(Number(temperatureNum.value), 0, 2400),
    pressure: clamp(Number(pressureNum.value), P_MIN, P_MAX),
    electromagnetic: clamp(Number(electromagneticNum.value), 0.25, 2.5),
    massScale: clamp(Number(massNum.value), 0.5, 2),
  };
}

function sameConditions(a, b) {
  return a.temperature === b.temperature && a.pressure === b.pressure && a.electromagnetic === b.electromagnetic && a.massScale === b.massScale;
}

function loadPrivate() {
  try {
    const parsed = JSON.parse(localStorage.getItem(PRIVATE_KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function catalog() {
  return moleculeCatalog(loadPrivate());
}

function editable() {
  return index === 0 && !playing;
}

function viewed() {
  return frames[index] || frames[0];
}

function normalizeTemps(world) {
  for (const stack of Object.values(world.cells)) {
    for (const tile of stack) tile.temperature = conditions.temperature;
  }
}

function retimeline() {
  playing = false;
  playButton.textContent = "Play";
  normalizeTemps(layout);
  const world = cloneWorld(layout);
  const report = assess(world, conditions);
  frames = [{ second: 0, world, ...report }];
  index = 0;
  syncTimeline();
  syncConditions();
  syncCatalog();
  syncAssay();
  paint();
  persist();
}

function roleText(trait) {
  const parts = [];
  if (trait.structural) parts.push("Structural");
  if (trait.conducts) parts.push("Conducts");
  if (trait.magnetic) parts.push("Magnetic");
  if (parts.length === 0) parts.push("Quiet");
  return parts.join(" · ");
}

function syncCatalog() {
  const scroll = moleculeList.scrollTop;
  const query = catalogQuery.trim().toLowerCase();
  const groups = [
    ["yours", "Yours"],
    ["shared", "Shared"],
    ["element", "Elemental"],
  ];
  const html = groups.map(([kind, label]) => {
    const items = catalog().filter((entry) => {
      if (entry.kind !== kind) return false;
      const hay = `${entry.name} ${entry.formula} ${entry.note}`.toLowerCase();
      return !query || hay.includes(query);
    });
    if (items.length === 0) return "";
    const rows = items.map((entry) => {
      const trait = behaviourOf(entry.rows, conditions);
      const pressed = brush && brush.id === entry.id;
      return `<button type="button" class="row" data-molecule="${esc(entry.id)}" aria-pressed="${pressed ? "true" : "false"}">
        <span><strong>${esc(entry.name)}</strong><span class="kind">${esc(entry.kind === "element" ? "Elemental" : entry.kind)}</span></span>
        <span class="meta">${esc(roleText(trait))}</span>
      </button>`;
    }).join("");
    return `<p class="kind">${label}</p>${rows}`;
  }).join("");
  moleculeList.innerHTML = html || `<p class="hint">No molecules match.</p>`;
  moleculeList.scrollTop = scroll;
}

function meter(field, label, value) {
  const width = clamp(value, 0, 100);
  return `<div class="meter">
    <div class="meter-top">
      <span class="meter-name"><code>${field}</code><span class="gloss">${esc(label)}</span></span>
      <span class="meter-val">${value} · ${band(Math.min(value, 100))}</span>
    </div>
    <div class="track"><div class="fill" style="width: ${width}%"></div></div>
  </div>`;
}

function syncAssay() {
  if (!brush) {
    assaySummary.textContent = "Pick a molecule.";
    assayBody.innerHTML = `<p class="hint">The lattice takes the molecule you pick here.</p>`;
    preview.show([], { refit: true });
    previewKey = "";
    previewShape.textContent = "Pick a molecule.";
    return;
  }
  const trait = behaviourOf(brush.rows, conditions);
  const geometry = buildGeometry(brush.rows, conditions.electromagnetic);
  const refit = previewKey !== brush.id;
  previewKey = brush.id;
  preview.show([{
    key: brush.id,
    atoms: geometry.atoms,
    bonds: geometry.bonds,
    label: brush.name,
    massText: "",
    shape: geometry.shape,
    meanLength: geometry.meanLength,
    selected: true,
  }], { refit });
  previewShape.textContent = geometry.shape ? `${brush.name}. ${geometry.shape}.` : brush.name;
  assaySummary.textContent = brush.name;
  const env = trait.envelope;
  const note = brush.kind === "element"
    ? "Elemental molecule. The vector is its native character."
    : (brush.note || "");
  assayBody.innerHTML = `<p class="flat">${esc(roleText(trait))}. Envelope ${env.tMin}–${env.tMax} K, ${formatBar(env.pMin)}–${formatBar(env.pMax)} bar.</p>
    <p class="flat">${esc(note)}</p>
    <div class="group"><h3>Character</h3>${VECTOR_FIELDS.map(([field, label]) => meter(field, label, trait.vector[field] ?? 0)).join("")}</div>`;
}

function scaleHtml(ticks) {
  return ticks.map((tick) => `<span style="left:${tick.at}%">${esc(tick.label)}</span>`).join("");
}

function syncConditions() {
  const bounds = failureBounds(layout, conditions);
  const temperatureText = bounds.count === 0
    ? "Add a molecule. The failure numbers follow the lattice."
    : `Fails below <b>${bounds.tLow}</b> K · above <b>${bounds.tHigh}</b> K${bounds.tLow > bounds.tHigh ? " · no shared safe posting" : ""}`;
  const pressureText = bounds.count === 0
    ? "Add a molecule. The failure numbers follow the lattice."
    : `Fails below <b>${formatBar(bounds.pLow)}</b> bar · above <b>${formatBar(bounds.pHigh)}</b> bar${bounds.pLow > bounds.pHigh ? " · no shared safe posting" : ""}`;
  document.querySelector("#fail-temperature").innerHTML = temperatureText;
  document.querySelector("#fail-pressure").innerHTML = pressureText;
  document.querySelector("#fail-electromagnetic").innerHTML = bounds.breakdown === null
    ? "No electrical breakdown on the molecules in the lattice."
    : `Electrical breakdown at <b>${bounds.breakdown.toFixed(2)}</b>`;
  document.querySelector("#fail-mass").textContent = "No failure on this pin.";
  document.querySelector("#fail-shock").innerHTML = bounds.shock === null
    ? "No shock failure on the molecules in the lattice."
    : `Shock fails above received pressure <b>${bounds.shock.toFixed(2)}</b>`;
  document.querySelector("#scale-temperature").innerHTML = scaleHtml([
    { at: 0, label: "0" },
    { at: 25, label: "600" },
    { at: 50, label: "1200" },
    { at: 75, label: "1800" },
    { at: 100, label: "2400" },
  ]);
  document.querySelector("#scale-pressure").innerHTML = scaleHtml([0.01, 0.1, 1, 10, 100, 500].map((value) => ({
    at: ((Math.log(value) - Math.log(P_MIN)) / (Math.log(P_MAX) - Math.log(P_MIN))) * 100,
    label: formatBar(value),
  })));
  document.querySelector("#scale-electromagnetic").innerHTML = scaleHtml([0.25, 1, 1.75, 2.5].map((value) => ({
    at: ((value - 0.25) / (2.5 - 0.25)) * 100,
    label: value.toFixed(2).replace(/0$/, "").replace(/\.$/, ""),
  })));
  document.querySelector("#scale-mass").innerHTML = scaleHtml([0.5, 1, 1.5, 2].map((value) => ({
    at: ((value - 0.5) / 1.5) * 100,
    label: value.toFixed(1).replace(".0", ""),
  })));
}

function syncFolders() {
  folderList.innerHTML = folders.map((folder) => {
    const count = blueprints.filter((item) => item.folderId === folder.id).length;
    return `<button type="button" data-folder="${esc(folder.id)}" aria-pressed="${folder.id === folderId ? "true" : "false"}">${esc(folder.name)} <span class="meta">${count}</span></button>`;
  }).join("");
}

function syncBlueprints() {
  syncFolders();
  const query = blueprintQuery.trim().toLowerCase();
  const items = blueprints.filter((item) => {
    if (query) return item.name.toLowerCase().includes(query);
    return item.folderId === folderId;
  });
  blueprintList.innerHTML = items.map((item) => {
    const folder = folders.find((entry) => entry.id === item.folderId);
    const pressed = armed && armed.id === item.id;
    const where = query && folder ? folder.name : `${item.tiles.length} tiles`;
    return `<div class="blueprint-line">
      <button type="button" class="blueprint-row" data-blueprint="${esc(item.id)}" aria-pressed="${pressed ? "true" : "false"}">
        <span>${esc(item.name)}</span>
        <span class="meta">${esc(where)}</span>
      </button>
      <button type="button" class="drop" data-drop-blueprint="${esc(item.id)}" aria-label="Remove ${esc(item.name)}">×</button>
    </div>`;
  }).join("") || `<p class="hint">${query ? "No blueprints match." : "This folder is empty."}</p>`;
}

function syncTimeline() {
  const last = Math.max(0, frames.length - 1);
  scrub.max = String(last);
  scrub.value = String(index);
  scrubEnd.textContent = last === 0 ? "Initial" : `Second ${last}`;
  timeReadout.textContent = index === 0 ? "Second 0" : `Second ${index} of ${last}`;
  latticeMode.textContent = index === 0 ? "Second 0. Editing is open." : `Second ${index}. View only.`;
  const frame = viewed();
  if (!frame) return;
  if (frame.unusable) {
    const first = frame.failures[0];
    const extra = frame.failures.length > 1 ? ` · ${frame.failures.length} failures` : "";
    usability.className = "banner bad";
    usability.textContent = `Unusable · ${first.name} ${first.condition} at (${first.x}, ${first.y})${extra}`;
  } else if (failureBounds(frame.world, conditions).count === 0) {
    usability.className = "banner";
    usability.textContent = "Empty lattice.";
  } else {
    usability.className = "banner ok";
    usability.textContent = "Holding. No molecule has hit a failure condition.";
  }
}

function tileSize() {
  return 46 * camera.zoom;
}

function cellAt(mx, my) {
  const size = tileSize();
  const width = lattice.clientWidth || 1;
  const height = lattice.clientHeight || 1;
  const gx = camera.x + (mx - width / 2) / size;
  const gy = camera.y - (my - height / 2) / size;
  return { x: Math.floor(gx), y: Math.floor(gy) };
}

function paint() {
  const width = lattice.clientWidth || 640;
  const height = lattice.clientHeight || 480;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const pixelW = Math.floor(width * ratio);
  const pixelH = Math.floor(height * ratio);
  if (lattice.width !== pixelW || lattice.height !== pixelH) {
    lattice.width = pixelW;
    lattice.height = pixelH;
  }
  latticeCtx.setTransform(ratio, 0, 0, ratio, 0, 0);
  latticeCtx.clearRect(0, 0, width, height);
  latticeCtx.fillStyle = "#120e0b";
  latticeCtx.fillRect(0, 0, width, height);
  const size = tileSize();
  const x0 = Math.floor(camera.x - width / size) - 1;
  const x1 = Math.ceil(camera.x + width / size) + 1;
  const y0 = Math.floor(camera.y - height / size) - 1;
  const y1 = Math.ceil(camera.y + height / size) + 1;
  const frame = viewed();
  const world = frame ? frame.world : layout;
  const potentials = frame ? frame.potentials : {};
  const failed = new Set((frame ? frame.failures : []).map((failure) => failure.uid));

  function origin(x, y) {
    return {
      sx: width / 2 + (x - camera.x) * size,
      sy: height / 2 - (y + 1 - camera.y) * size,
    };
  }

  latticeCtx.strokeStyle = "#2a241e";
  latticeCtx.lineWidth = 1;
  latticeCtx.beginPath();
  for (let x = x0; x <= x1; x += 1) {
    const { sx } = origin(x, 0);
    latticeCtx.moveTo(sx, 0);
    latticeCtx.lineTo(sx, height);
  }
  for (let y = y0; y <= y1; y += 1) {
    const { sy } = origin(0, y + 1);
    latticeCtx.moveTo(0, sy);
    latticeCtx.lineTo(width, sy);
  }
  latticeCtx.stroke();

  const zero = origin(0, 0);
  latticeCtx.strokeStyle = "#c4623a";
  latticeCtx.lineWidth = 2;
  latticeCtx.strokeRect(zero.sx + 1, zero.sy + 1, size - 2, size - 2);

  if (selection) {
    const left = Math.min(selection.x0, selection.x1);
    const right = Math.max(selection.x0, selection.x1);
    const bottom = Math.min(selection.y0, selection.y1);
    const top = Math.max(selection.y0, selection.y1);
    const corner = origin(left, top);
    latticeCtx.fillStyle = "rgba(208, 138, 69, 0.16)";
    latticeCtx.fillRect(corner.sx, corner.sy, (right - left + 1) * size, (top - bottom + 1) * size);
  }

  function drawStack(x, y, stack, alpha) {
    const corner = origin(x, y);
    latticeCtx.save();
    latticeCtx.globalAlpha = alpha;
    stack.forEach((tile, layer) => {
      const trait = behaviourOf(tile.rows, conditions);
      const inset = 5;
      const shift = Math.min(layer, 3) * 3;
      latticeCtx.fillStyle = trait.structural ? "#d06a3c" : trait.magnetic ? "#5eb0b2" : trait.conducts ? "#d9a15a" : "#9a9084";
      latticeCtx.fillRect(corner.sx + inset + shift, corner.sy + inset - shift, size - inset * 2, size - inset * 2);
      if (failed.has(tile.uid)) {
        latticeCtx.strokeStyle = "#f0c2b4";
        latticeCtx.lineWidth = 2;
        latticeCtx.strokeRect(corner.sx + inset + shift, corner.sy + inset - shift, size - inset * 2, size - inset * 2);
      }
    });
    const key = cellKey(x, y);
    if ((potentials[key] || 0) >= POWERED_AT) {
      latticeCtx.strokeStyle = "#f4ecdc";
      latticeCtx.lineWidth = 1.5;
      latticeCtx.strokeRect(corner.sx + 3, corner.sy + 3, size - 6, size - 6);
    }
    const marks = world.marks[key] || [];
    if (marks.length) {
      latticeCtx.fillStyle = "#f3eadc";
      latticeCtx.font = "11px ui-monospace, Menlo, Consolas, monospace";
      latticeCtx.textAlign = "right";
      latticeCtx.textBaseline = "top";
      latticeCtx.fillText(marks.map((kind) => kind[0].toUpperCase()).join(""), corner.sx + size - 4, corner.sy + 3);
    }
    if (stack.length > 1) {
      latticeCtx.fillStyle = "#14110e";
      latticeCtx.font = "12px ui-monospace, Menlo, Consolas, monospace";
      latticeCtx.textAlign = "left";
      latticeCtx.textBaseline = "bottom";
      latticeCtx.fillText(String(stack.length), corner.sx + 7, corner.sy + size - 4);
    }
    latticeCtx.restore();
  }

  for (const key of Object.keys(world.cells)) {
    const { x, y } = parseKey(key);
    if (x < x0 || x > x1 || y < y0 || y > y1) continue;
    drawStack(x, y, world.cells[key], 1);
  }
  for (const key of Object.keys(world.marks)) {
    if (world.cells[key]) continue;
    const { x, y } = parseKey(key);
    if (x < x0 || x > x1 || y < y0 || y > y1) continue;
    drawStack(x, y, [], 1);
  }

  if (ghost && armed) {
    latticeCtx.save();
    latticeCtx.globalAlpha = 0.45;
    const corner = origin(ghost.x, ghost.y + armed.height - 1);
    latticeCtx.strokeStyle = "#e7c27a";
    latticeCtx.setLineDash([4, 3]);
    latticeCtx.strokeRect(corner.sx, corner.sy, armed.width * size, armed.height * size);
    latticeCtx.restore();
    const piles = new Map();
    for (const tile of armed.tiles) {
      const key = cellKey(tile.dx, tile.dy);
      const pile = piles.get(key) || [];
      pile.push(tile);
      piles.set(key, pile);
    }
    for (const [key, pile] of piles) {
      const { x, y } = parseKey(key);
      drawStack(
        ghost.x + x,
        ghost.y + y,
        pile.map((tile) => ({ uid: `ghost-${key}-${tile.z}`, rows: tile.rows })),
        0.55,
      );
    }
  }
  syncStatus();
}

function syncStatus() {
  if (!hover) {
    statusLine.textContent = armed ? `Placing ${armed.name}. Left click stamps it. Right click deselects.` : "Hover the lattice.";
    return;
  }
  const frame = viewed();
  const stack = frame.world.cells[cellKey(hover.x, hover.y)] || [];
  const names = stack.map((tile) => tile.name).join(" / ") || "empty";
  const potential = frame.potentials[cellKey(hover.x, hover.y)];
  const bits = [`(${hover.x}, ${hover.y})`, names];
  if (stack.length) bits.push(`${stack[stack.length - 1].temperature.toFixed(1)} K`);
  if (potential) bits.push(`φ ${potential.toFixed(2)}`);
  if (stack.length >= 2) {
    const forces = cellForces(frame.world, hover.x, hover.y, conditions, frame.potentials);
    bits.push(`F_mag ${forces.hold.toFixed(2)}`);
    bits.push(`F_apart ${forces.apart.toFixed(2)}`);
    bits.push(forces.hold > forces.apart ? "held" : "will shed");
  }
  if (armed) bits.push(`placing ${armed.name}`);
  statusLine.textContent = bits.join(" · ");
}

function note(text) {
  statusLine.textContent = text;
}

function pickBrush(id) {
  brush = catalog().find((entry) => entry.id === id) || null;
  syncCatalog();
  syncAssay();
  persist();
}

function currentSelectionStamp() {
  if (!selection) return null;
  return selectionStamp(viewed().world, selection.x0, selection.y0, selection.x1, selection.y1);
}

function arm(stamp, name, id) {
  armed = {
    id: id || "",
    name,
    tiles: stamp.tiles,
    marks: stamp.marks,
    width: stamp.width,
    height: stamp.height,
  };
  syncBlueprints();
  paint();
}

function disarm() {
  armed = null;
  ghost = null;
  syncBlueprints();
  paint();
}

function placeArmed(x, y) {
  if (!armed) return;
  if (!editable()) {
    note("Editing is only at second 0.");
    return;
  }
  stampAt(layout, x, y, armed, conditions.temperature);
  retimeline();
}

function applyTool(x, y) {
  if (armed) {
    placeArmed(x, y);
    return;
  }
  if (!editable()) {
    note("Editing is only at second 0.");
    return;
  }
  if (tool === "place") {
    if (!brush) {
      note("Pick a molecule in the chemistry panel.");
      return;
    }
    addTile(layout, x, y, {
      moleculeId: brush.id,
      name: brush.name,
      rows: brush.rows,
      temperature: conditions.temperature,
    });
    retimeline();
    return;
  }
  if (tool === "erase") {
    removeTop(layout, x, y);
    retimeline();
    return;
  }
  if (MARKS.includes(tool)) {
    toggleMark(layout, x, y, tool);
    retimeline();
    return;
  }
  if (tool === "select") {
    selection = { x0: x, y0: y, x1: x, y1: y };
    paint();
  }
}

function persist() {
  const payload = {
    conditions,
    layout,
    folders,
    folderId,
    blueprints,
    tool,
    brush: brush ? { id: brush.id, name: brush.name, kind: brush.kind, note: brush.note, rows: brush.rows } : null,
    camera,
  };
  localStorage.setItem(STORE_KEY, JSON.stringify(payload));
}

function restore() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
    if (!saved || typeof saved !== "object") return;
    if (saved.conditions) conditions = { ...DEFAULT_CONDITIONS, ...saved.conditions };
    if (saved.layout && saved.layout.cells) layout = saved.layout;
    if (Array.isArray(saved.folders) && saved.folders.length) folders = saved.folders;
    if (saved.folderId) folderId = saved.folderId;
    if (Array.isArray(saved.blueprints)) blueprints = saved.blueprints;
    if (saved.tool) tool = saved.tool;
    if (saved.brush && Array.isArray(saved.brush.rows)) brush = saved.brush;
    if (saved.camera) camera = { ...camera, ...saved.camera };
  } catch {
    layout = emptyWorld();
  }
}

function writeConditionInputs() {
  temperatureNum.value = String(Math.round(conditions.temperature));
  temperature.value = String(Math.round(conditions.temperature));
  pressureNum.value = formatBar(conditions.pressure);
  pressure.value = pressureToSlider(conditions.pressure);
  electromagneticNum.value = conditions.electromagnetic.toFixed(2);
  electromagnetic.value = String(Math.round(conditions.electromagnetic * 100));
  massNum.value = conditions.massScale.toFixed(2);
  mass.value = String(Math.round(conditions.massScale * 100));
}

function adoptConditions() {
  const next = readConditions();
  if (sameConditions(next, conditions)) return;
  conditions = next;
  retimeline();
}

function bindLinear(range, number, scale) {
  range.addEventListener("input", () => {
    number.value = scale.fromSlider(range.value);
    adoptConditions();
  });
  number.addEventListener("input", () => {
    const value = Number(number.value);
    if (!Number.isFinite(value)) return;
    range.value = scale.toSlider(value);
    adoptConditions();
  });
  number.addEventListener("blur", () => {
    const value = clamp(Number(number.value), scale.min, scale.max);
    number.value = scale.show(value);
    range.value = scale.toSlider(value);
    adoptConditions();
  });
}

bindLinear(temperature, temperatureNum, {
  min: 0,
  max: 2400,
  fromSlider: (value) => String(Math.round(Number(value))),
  toSlider: (value) => String(Math.round(clamp(value, 0, 2400))),
  show: (value) => String(Math.round(value)),
});
pressure.addEventListener("input", () => {
  pressureNum.value = formatBar(sliderToPressure(pressure.value));
  adoptConditions();
});
pressureNum.addEventListener("change", () => {
  const value = clamp(Number(pressureNum.value), P_MIN, P_MAX);
  pressureNum.value = formatBar(value);
  pressure.value = pressureToSlider(value);
  adoptConditions();
});
bindLinear(electromagnetic, electromagneticNum, {
  min: 0.25,
  max: 2.5,
  fromSlider: (value) => (Number(value) / 100).toFixed(2),
  toSlider: (value) => String(Math.round(clamp(value, 0.25, 2.5) * 100)),
  show: (value) => Number(value).toFixed(2),
});
bindLinear(mass, massNum, {
  min: 0.5,
  max: 2,
  fromSlider: (value) => (Number(value) / 100).toFixed(2),
  toSlider: (value) => String(Math.round(clamp(value, 0.5, 2) * 100)),
  show: (value) => Number(value).toFixed(2),
});

document.querySelector("#reset-conditions").addEventListener("click", () => {
  conditions = { ...DEFAULT_CONDITIONS };
  writeConditionInputs();
  retimeline();
});

document.querySelector(".toolbar").addEventListener("click", (event) => {
  const button = event.target.closest("[data-tool]");
  if (!button) return;
  tool = button.dataset.tool;
  for (const item of document.querySelectorAll("[data-tool]")) {
    item.setAttribute("aria-pressed", item === button ? "true" : "false");
  }
  stagePanel.dataset.tool = tool;
  persist();
});

document.querySelector(".speeds").addEventListener("click", (event) => {
  const button = event.target.closest("[data-speed]");
  if (!button) return;
  speed = Number(button.dataset.speed);
  for (const item of document.querySelectorAll("[data-speed]")) {
    item.setAttribute("aria-pressed", item === button ? "true" : "false");
  }
});

function advance() {
  if (index < frames.length - 1) {
    index += 1;
    syncTimeline();
    paint();
    return;
  }
  if (frames.length >= FRAME_CAP + 1) {
    playing = false;
    playButton.textContent = "Play";
    note(`Stopped at second ${FRAME_CAP}.`);
    return;
  }
  const last = frames[frames.length - 1];
  const done = step(last.world, conditions, last.second + 1);
  frames.push({ second: last.second + 1, world: done.world, potentials: done.potentials, failures: done.failures, unusable: done.unusable });
  index = frames.length - 1;
  syncTimeline();
  paint();
}

function playLoop(now) {
  if (!playing) return;
  if (!playStamp) playStamp = now;
  playAccum += now - playStamp;
  playStamp = now;
  const interval = 1000 / speed;
  if (playAccum >= interval) {
    playAccum = 0;
    advance();
  }
  playFrame = requestAnimationFrame(playLoop);
}

playButton.addEventListener("click", () => {
  playing = !playing;
  playButton.textContent = playing ? "Pause" : "Play";
  if (playing) {
    playStamp = 0;
    playAccum = 0;
    playFrame = requestAnimationFrame(playLoop);
    latticeMode.textContent = index === 0 ? "Playing from the initial state." : `Playing from second ${index}.`;
  } else if (playFrame) {
    cancelAnimationFrame(playFrame);
    syncTimeline();
  }
});

scrub.addEventListener("input", () => {
  playing = false;
  playButton.textContent = "Play";
  index = Number(scrub.value);
  syncTimeline();
  paint();
});

moleculeSearch.addEventListener("input", () => {
  catalogQuery = moleculeSearch.value;
  syncCatalog();
});

moleculeList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-molecule]");
  if (!button) return;
  pickBrush(button.dataset.molecule);
});

document.querySelector("#open-chemistry").addEventListener("click", () => {
  playing = false;
  playButton.textContent = "Play";
  if (!chemistryFrame.src) chemistryFrame.src = "../chemistry/index.html?from=components";
  overlay.hidden = false;
});

window.addEventListener("message", (event) => {
  if (event.origin !== location.origin) return;
  if (!event.data || event.data.type !== "back-to-components") return;
  overlay.hidden = true;
  syncCatalog();
  if (brush) {
    const fresh = catalog().find((entry) => entry.id === brush.id);
    if (fresh) brush = fresh;
  }
  syncAssay();
});

document.querySelector("#store-blueprint").addEventListener("click", () => {
  const stamp = currentSelectionStamp();
  const name = document.querySelector("#store-name").value.trim();
  if (!stamp || (stamp.tiles.length === 0 && stamp.marks.length === 0)) {
    note("Select cells that hold tiles or marks.");
    return;
  }
  if (!name) {
    note("Name the blueprint.");
    return;
  }
  const item = { id: `bp-${crypto.randomUUID()}`, name, folderId, ...stamp };
  blueprints.unshift(item);
  document.querySelector("#store-name").value = "";
  arm(item, item.name, item.id);
  syncBlueprints();
  persist();
});

document.querySelector("#copy-selection").addEventListener("click", () => {
  const stamp = currentSelectionStamp();
  if (!stamp || (stamp.tiles.length === 0 && stamp.marks.length === 0)) {
    note("Select cells that hold tiles or marks.");
    return;
  }
  copyBuffer = stamp;
  arm(stamp, "Copied selection", "");
  note("Copied. Hover to preview, left click to place, right click to deselect.");
});

document.querySelector("#paste-selection").addEventListener("click", () => {
  if (!copyBuffer) {
    note("Copy a selection first.");
    return;
  }
  arm(copyBuffer, "Copied selection", "");
  note("Paste is armed. Left click the lattice.");
});

document.querySelector("#new-folder").addEventListener("submit", (event) => {
  event.preventDefault();
  const input = document.querySelector("#folder-name");
  const name = input.value.trim();
  if (!name) return;
  const folder = { id: `f-${crypto.randomUUID()}`, name };
  folders.push(folder);
  folderId = folder.id;
  input.value = "";
  syncBlueprints();
  persist();
});

folderList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-folder]");
  if (!button) return;
  folderId = button.dataset.folder;
  syncBlueprints();
  persist();
});

blueprintSearch.addEventListener("input", () => {
  blueprintQuery = blueprintSearch.value;
  syncBlueprints();
});

blueprintList.addEventListener("click", (event) => {
  const drop = event.target.closest("[data-drop-blueprint]");
  if (drop) {
    blueprints = blueprints.filter((item) => item.id !== drop.dataset.dropBlueprint);
    if (armed && armed.id === drop.dataset.dropBlueprint) disarm();
    syncBlueprints();
    persist();
    return;
  }
  const button = event.target.closest("[data-blueprint]");
  if (!button) return;
  const item = blueprints.find((entry) => entry.id === button.dataset.blueprint);
  if (!item) return;
  if (armed && armed.id === item.id) disarm();
  else arm(item, item.name, item.id);
});

blueprintList.addEventListener("contextmenu", (event) => {
  event.preventDefault();
  disarm();
});

let pointer = null;

lattice.addEventListener("pointerdown", (event) => {
  lattice.setPointerCapture(event.pointerId);
  const rect = lattice.getBoundingClientRect();
  const local = { x: event.clientX - rect.left, y: event.clientY - rect.top };
  const cell = cellAt(local.x, local.y);
  pointer = {
    id: event.pointerId,
    button: event.button,
    x: event.clientX,
    y: event.clientY,
    cell,
    moved: false,
    pan: event.button === 1 || space || tool === "pan",
    select: tool === "select" && event.button === 0 && !space,
  };
  if (event.button === 2) {
    event.preventDefault();
    disarm();
    return;
  }
  if (pointer.pan) stagePanel.classList.add("panning");
});

lattice.addEventListener("pointermove", (event) => {
  const rect = lattice.getBoundingClientRect();
  const local = { x: event.clientX - rect.left, y: event.clientY - rect.top };
  hover = cellAt(local.x, local.y);
  ghost = armed ? { ...hover } : null;
  if (!pointer || pointer.id !== event.pointerId) {
    paint();
    return;
  }
  const dx = event.clientX - pointer.x;
  const dy = event.clientY - pointer.y;
  if (Math.hypot(dx, dy) > 3) pointer.moved = true;
  if (pointer.pan) {
    camera.x -= dx / tileSize();
    camera.y += dy / tileSize();
    pointer.x = event.clientX;
    pointer.y = event.clientY;
  } else if (pointer.select && pointer.moved && !armed) {
    selection = { x0: pointer.cell.x, y0: pointer.cell.y, x1: hover.x, y1: hover.y };
  } else if (
    pointer.moved &&
    pointer.button === 0 &&
    !armed &&
    (tool === "place" || tool === "erase" || MARKS.includes(tool))
  ) {
    const key = cellKey(hover.x, hover.y);
    if (pointer.last !== key) {
      if (!pointer.last) applyTool(pointer.cell.x, pointer.cell.y);
      pointer.last = key;
      if (key !== cellKey(pointer.cell.x, pointer.cell.y)) applyTool(hover.x, hover.y);
    }
  }
  paint();
});

lattice.addEventListener("pointerup", (event) => {
  if (!pointer || pointer.id !== event.pointerId) return;
  const pan = pointer.pan;
  const moved = pointer.moved;
  const select = pointer.select;
  const cell = pointer.button === 0 ? hover || pointer.cell : null;
  pointer = null;
  stagePanel.classList.remove("panning");
  if (pan && moved) {
    persist();
    return;
  }
  if (select && moved && !armed) {
    paint();
    return;
  }
  if (event.button === 0 && cell && !moved) applyTool(cell.x, cell.y);
});

lattice.addEventListener("pointerleave", () => {
  if (pointer) return;
  hover = null;
  ghost = null;
  paint();
});

lattice.addEventListener("contextmenu", (event) => event.preventDefault());

lattice.addEventListener("wheel", (event) => {
  event.preventDefault();
  const rect = lattice.getBoundingClientRect();
  const local = { x: event.clientX - rect.left, y: event.clientY - rect.top };
  const before = cellAt(local.x, local.y);
  const next = clamp(camera.zoom * (event.deltaY > 0 ? 0.9 : 1.1), 0.35, 2.8);
  camera.zoom = next;
  const after = cellAt(local.x, local.y);
  camera.x += before.x - after.x;
  camera.y += before.y - after.y;
  paint();
}, { passive: false });

window.addEventListener("keydown", (event) => {
  if (event.code === "Space" && event.target === document.body) {
    event.preventDefault();
    space = true;
  }
  if (event.key === "Escape") disarm();
  const typing = event.target && (event.target.tagName === "INPUT" || event.target.tagName === "TEXTAREA");
  if (!typing && (event.key === "Delete" || event.key === "Backspace") && selection && editable()) {
    const left = Math.min(selection.x0, selection.x1);
    const right = Math.max(selection.x0, selection.x1);
    const bottom = Math.min(selection.y0, selection.y1);
    const top = Math.max(selection.y0, selection.y1);
    for (let y = bottom; y <= top; y += 1) {
      for (let x = left; x <= right; x += 1) delete layout.cells[cellKey(x, y)];
    }
    retimeline();
  }
});

window.addEventListener("keyup", (event) => {
  if (event.code === "Space") space = false;
});

window.addEventListener("resize", () => paint());
new ResizeObserver(() => paint()).observe(lattice);

restore();
writeConditionInputs();
stagePanel.dataset.tool = tool;
for (const item of document.querySelectorAll("[data-tool]")) {
  item.setAttribute("aria-pressed", item.dataset.tool === tool ? "true" : "false");
}
normalizeTemps(layout);
const world = cloneWorld(layout);
frames = [{ second: 0, world, ...assess(world, conditions) }];
syncConditions();
syncCatalog();
syncAssay();
syncBlueprints();
syncTimeline();
paint();

// Neighbour pressure is named beside the stack-apart formula.
document.querySelector(".formulas .hint:last-of-type").textContent =
  `n stack height. P is received neighbour pressure, ${NEIGHBOUR_PRESSURE_FORMULA}.`;
