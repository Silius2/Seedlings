import {
  assayFor,
  BEHAVIOUR_FIELDS,
  catalogEntries,
  catalogMarkup,
} from "../../chemistry/js/catalog.js";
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
} from "./matter.js";
import {
  APPLIED_CURRENT_MAX,
  DEFAULT_APPLIED_CURRENT,
  FRAME_CAP,
  INLET_KINDS,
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
  setInlet,
  stampAt,
  step,
  toggleMark,
} from "./world.js";

const STORE_KEY = "seedlings-component-bench-v1";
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
const tickJump = document.querySelector("#tick-jump");
const tickLast = document.querySelector("#tick-last");
const stepButton = document.querySelector("#step");
const chargeCanvas = document.querySelector("#charge-canvas");
const heatCanvas = document.querySelector("#heat-canvas");
const overlay = document.querySelector("#chemistry-overlay");
const chemistryFrame = document.querySelector("#chemistry-frame");
const moleculeList = document.querySelector("#molecule-list");
const moleculeSearch = document.querySelector("#molecule-search");
const moleculeBehaviour = document.querySelector("#molecule-behaviour");
const moleculeSort = document.querySelector("#molecule-sort");
const undoButton = document.querySelector("#undo");
const redoButton = document.querySelector("#redo");
const currentRange = document.querySelector("#current");
const currentNum = document.querySelector("#current-num");
const currentReadout = document.querySelector("#current-readout");
const stampsEl = document.querySelector("#stamps");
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
let brush = null;
let previewKey = "";
let catalogQuery = "";
let catalogSource = "all";
let blueprintQuery = "";
let history = [];
let future = [];
let pendingApplied = null;
let layoutHoldUntil = 0;
let appliedEvents = [{ second: 0, applied: DEFAULT_APPLIED_CURRENT }];
let stampList = [];
let inletArm = null;
let folders = [{ id: "bench", name: "Bench" }];
let folderId = "bench";
let blueprints = [];
let armed = null;
let copyBuffer = null;
let selection = null;
let hover = null;
let ghost = null;
let camera = { x: 0.5, y: 0.5, zoom: 1 };
const TRAVEL_MS = 180;
let flights = [];
let flightFrame = 0;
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
    temperature: clamp(Number(temperatureNum.value), 0, 10000),
    pressure: clamp(Number(pressureNum.value), P_MIN, P_MAX),
    electromagnetic: clamp(Number(electromagneticNum.value), 0.25, 2.5),
    massScale: clamp(Number(massNum.value), 0.5, 2),
  };
}

function sameConditions(a, b) {
  return a.temperature === b.temperature && a.pressure === b.pressure && a.electromagnetic === b.electromagnetic && a.massScale === b.massScale;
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

function appliedAt(second) {
  let value = DEFAULT_APPLIED_CURRENT;
  for (const event of appliedEvents) {
    if (event.second <= second) value = event.applied;
  }
  return value;
}

function currentApplied() {
  const value = Number(currentNum.value);
  return clamp(Number.isFinite(value) ? value : DEFAULT_APPLIED_CURRENT, 0, APPLIED_CURRENT_MAX);
}

function formatCurrent(value) {
  return Number(value).toFixed(2);
}

function retimeline() {
  playing = false;
  playButton.textContent = "Play";
  pendingApplied = null;
  layout.charge = 0;
  layout.heatLoss = 0;
  for (const stack of Object.values(layout.cells)) {
    for (const tile of stack) tile.charge = 0;
  }
  normalizeTemps(layout);
  const applied = currentApplied();
  appliedEvents = [{ second: 0, applied }];
  stampList = [];
  const world = cloneWorld(layout);
  const report = assess(world, conditions, { applied });
  frames = [{ second: 0, world, ...report, moves: [] }];
  index = 0;
  clearFlights();
  syncTimeline();
  syncConditions();
  syncCatalog();
  syncAssay();
  paint();
  persist();
}

function rememberLayout() {
  history.push(cloneWorld(layout));
  if (history.length > 100) history.shift();
  future = [];
  syncUndo();
}

function syncUndo() {
  undoButton.disabled = history.length === 0;
  redoButton.disabled = future.length === 0;
}

function undo() {
  if (history.length === 0) {
    note("Nothing to undo.");
    return;
  }
  future.push(cloneWorld(layout));
  layout = history.pop();
  syncUndo();
  retimeline();
  note("Undid the last lattice edit.");
}

function redo() {
  if (future.length === 0) {
    note("Nothing to redo.");
    return;
  }
  history.push(cloneWorld(layout));
  layout = future.pop();
  syncUndo();
  retimeline();
  note("Redid the lattice edit.");
}

function withHistory(mutate) {
  if (pointer && pointer.remembered) {
    mutate();
    return;
  }
  rememberLayout();
  if (pointer) pointer.remembered = true;
  mutate();
}

function addStamp(second, kind) {
  let stamp = stampList.find((item) => item.second === second);
  if (!stamp) {
    stamp = { second, kinds: [] };
    stampList.push(stamp);
    stampList.sort((a, b) => a.second - b.second);
  }
  if (!stamp.kinds.includes(kind)) stamp.kinds.push(kind);
}

function ensurePlaying() {
  if (playing) return;
  playing = true;
  playButton.textContent = "Pause";
  playStamp = 0;
  playAccum = 0;
  playFrame = requestAnimationFrame(playLoop);
}

function rewriteFromPlayhead(kind, { resume, reassess, applied }) {
  const second = frames[index].second;
  const atEnd = index >= frames.length - 1;
  const running = playing;
  const marked = running || frames.length > 1 || second > 0;
  if (!atEnd) frames = frames.slice(0, index + 1);
  stampList = stampList.filter((stamp) => stamp.second <= second);
  if (applied === undefined) {
    appliedEvents = appliedEvents.filter((event) => event.second <= second);
  } else {
    appliedEvents = appliedEvents.filter((event) => event.second < second);
    appliedEvents.push({ second, applied });
  }
  if (marked) addStamp(second, kind);
  if (reassess) {
    const frame = frames[index];
    const report = assess(frame.world, conditions, { applied: appliedAt(second) });
    frame.potentials = report.potentials;
    frame.failures = report.failures;
    frame.unusable = report.unusable;
    frame.supply = report.supply;
  }
  syncTimeline();
  paint();
  persist();
  if (resume && (!atEnd || running)) ensurePlaying();
}

function commitApplied(value) {
  const next = clamp(value, 0, APPLIED_CURRENT_MAX);
  currentNum.value = formatCurrent(next);
  currentRange.value = String(next);
  if (!playing) {
    pendingApplied = next;
    return;
  }
  const second = frames[index] ? frames[index].second : 0;
  if (Math.abs(appliedAt(second) - next) < 1e-9) return;
  pendingApplied = null;
  rewriteFromPlayhead("electricity", { resume: true, reassess: true, applied: next });
}

function engagePending() {
  if (pendingApplied == null || !frames[index]) return;
  const next = pendingApplied;
  pendingApplied = null;
  const second = frames[index].second;
  if (Math.abs(appliedAt(second) - next) < 1e-9) return;
  rewriteFromPlayhead("electricity", { resume: false, reassess: true, applied: next });
}

function inletLabel(kind) {
  if (kind === "strange") return "Strange";
  return kind[0].toUpperCase() + kind.slice(1);
}

function placeInlet(kind, cell) {
  if (index === 0) {
    rememberLayout();
    setInlet(layout, kind, cell);
  }
  setInlet(frames[index].world, kind, cell);
  rewriteFromPlayhead(kind, { resume: true, reassess: false });
}

const INLET_COLOR = { warp: "#b48cff", strange: "#e07070", flux: "#7dcea0" };
const INLET_LETTER = { warp: "W", strange: "S", flux: "F" };

function syncCatalog() {
  const pressed = brush ? (brush.choice || brush.id) : "";
  moleculeList.innerHTML = catalogMarkup(catalogEntries(), {
    query: moleculeSearch.value,
    behaviour: moleculeBehaviour.value,
    source: catalogSource,
    sort: moleculeSort.value,
    pressed,
  });
}

function syncAssay() {
  if (!brush || !brush.rows) {
    assaySummary.textContent = "Select a molecule.";
    assayBody.innerHTML = `<p class="hint">Add an element, then click a molecule in the preview.</p>`;
    preview.show([], { refit: true });
    previewKey = "";
    previewShape.textContent = "Select a molecule.";
    return;
  }
  const posted = assayFor(brush.rows, conditions);
  const geometry = posted.geometry;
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
  previewShape.textContent = geometry && geometry.shape ? `${brush.name}. ${geometry.shape}.` : brush.name;
  assaySummary.textContent = brush.name || "Select a molecule.";
  assayBody.innerHTML = posted.html;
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
    { at: 25, label: "2500" },
    { at: 50, label: "5000" },
    { at: 75, label: "7500" },
    { at: 100, label: "10000" },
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

const RESET_WARNING = "To reset simulation click again";
let layoutTimer = 0;
let pendingReset = null;

function showResetWarning() {
  layoutHoldUntil = performance.now() + 3500;
  statusLine.textContent = RESET_WARNING;
  if (layoutTimer) clearTimeout(layoutTimer);
  layoutTimer = setTimeout(() => {
    layoutTimer = 0;
    pendingReset = null;
    syncStatus();
  }, 3600);
}

function returnToStart() {
  stopPlayback();
  if (playFrame) cancelAnimationFrame(playFrame);
  index = 0;
  clearFlights();
  layoutHoldUntil = 0;
  pendingReset = null;
  if (layoutTimer) {
    clearTimeout(layoutTimer);
    layoutTimer = 0;
  }
}

function offerReset(key, act) {
  if (editable()) {
    pendingReset = null;
    act();
    return;
  }
  if (pendingReset === key && layoutHoldUntil > performance.now()) {
    returnToStart();
    act();
    return;
  }
  pendingReset = key;
  showResetWarning();
}

function failureDescriptor(failures) {
  for (const failure of failures) {
    if (failure.condition === "thermal_decomposition") return "Heat";
    if (failure.condition === "environment_out_of_envelope" && String(failure.detail).includes("K")) return "Heat";
  }
  const first = failures[0];
  if (first?.condition === "shock_sensitive") return "Shock";
  if (first?.condition === "electrical_breakdown") return "Breakdown";
  if (first?.condition === "environment_out_of_envelope") return "Pressure";
  return "Heat";
}

function screenPaint(name, fallback) {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

function paintSeries(canvas, series, summary, text, fill, stroke) {
  const width = canvas.clientWidth;
  const height = 96;
  if (width < 2) return;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = screenPaint("--field", "#071422");
  ctx.fillRect(0, 0, width, height);
  const pad = 8;
  const plotW = width - pad * 2;
  const plotH = height - pad * 2;
  ctx.strokeStyle = screenPaint("--line-dim", "#1c6f84");
  ctx.strokeRect(pad, pad, plotW, plotH);
  if (summary) summary.textContent = text;
  if (series.length === 0) return;
  let peak = 0;
  for (const value of series) peak = Math.max(peak, value);
  const top = Math.max(peak, 1e-6);
  const point = (i) => ({
    x: pad + (series.length === 1 ? 0 : (i / (series.length - 1)) * plotW),
    y: pad + plotH - (series[i] / top) * plotH,
  });
  ctx.beginPath();
  series.forEach((_, i) => {
    const at = point(i);
    if (i === 0) ctx.moveTo(at.x, at.y);
    else ctx.lineTo(at.x, at.y);
  });
  const end = point(series.length - 1);
  ctx.lineTo(end.x, pad + plotH);
  ctx.lineTo(point(0).x, pad + plotH);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.beginPath();
  series.forEach((_, i) => {
    const at = point(i);
    if (i === 0) ctx.moveTo(at.x, at.y);
    else ctx.lineTo(at.x, at.y);
  });
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 2;
  ctx.stroke();
  const playX = point(Math.min(index, series.length - 1)).x;
  ctx.strokeStyle = screenPaint("--ink", "#eef7ff");
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(playX, pad);
  ctx.lineTo(playX, pad + plotH);
  ctx.stroke();
}

function paintCharge() {
  const series = frames.map((frame) => Number(frame.world?.charge) || 0);
  let ceiling = 0;
  for (const frame of frames) ceiling = Math.max(ceiling, Number(frame.world?.chargeMax) || 0);
  const shown = series[Math.min(index, Math.max(0, series.length - 1))] || 0;
  const summary = document.querySelector("#charge-graph summary");
  const text = ceiling > 0
    ? `Total charge ${shown.toFixed(2)} of ${Math.round(ceiling)}`
    : "Total charge";
  paintSeries(chargeCanvas, series, summary, text, "rgba(58, 208, 230, 0.35)", "#7eebf8");
  const lost = frames.map((frame) => Number(frame.world?.heatLoss) || 0);
  const lostNow = lost[Math.min(index, Math.max(0, lost.length - 1))] || 0;
  paintSeries(
    heatCanvas,
    lost,
    document.querySelector("#heat-graph summary"),
    `Charge lost to heat ${lostNow.toFixed(2)}`,
    "rgba(224, 112, 112, 0.45)",
    "#f0a0a0",
  );
}

function syncTimeline() {
  const last = Math.max(0, frames.length - 1);
  scrub.max = String(last);
  scrub.value = String(index);
  scrubEnd.textContent = last === 0 ? "Initial" : `Tick ${last}`;
  if (document.activeElement !== tickJump) tickJump.value = String(index);
  tickLast.textContent = String(last);
  latticeMode.textContent = index === 0 ? "Tick 0. Editing is open." : `Tick ${index}. View only.`;
  const frame = viewed();
  if (!frame) return;
  if (frame.unusable) {
    usability.className = "banner bad";
    usability.textContent = `Failure: ${failureDescriptor(frame.failures)}`;
  } else if (failureBounds(frame.world, conditions).count === 0) {
    usability.className = "banner";
    usability.textContent = "Empty lattice.";
  } else if (!playing && index > 0) {
    usability.className = "banner";
    usability.textContent = "Paused.";
  } else {
    usability.className = "banner ok";
    usability.textContent = "Holding.";
  }
  syncInputs();
  paintCharge();
}

function syncInputs() {
  const frame = viewed();
  const second = frame ? frame.second : 0;
  const applied = !playing && pendingApplied != null ? pendingApplied : appliedAt(second);
  if (document.activeElement !== currentNum) currentNum.value = formatCurrent(applied);
  if (document.activeElement !== currentRange) currentRange.value = String(applied);
  const supply = frame ? frame.supply : null;
  const originCharge = supply ? Number(supply.originCharge ?? supply.originCurrent) : 0;
  const appliedNow = supply ? Number(supply.applied) : applied;
  if (!supply) {
    currentReadout.textContent = "Charge on (0,0) follows the conductive tile there.";
  } else if (!supply.originConducts && originCharge === 0 && !(supply.entered > 0)) {
    currentReadout.innerHTML = `No conductive tile on (0,0). Applied charge is <b>${formatCurrent(appliedNow)}</b>.`;
  } else if (originCharge > appliedNow + 1e-9) {
    currentReadout.innerHTML = `Charge on (0,0) is <b>${formatCurrent(originCharge)}</b>, above the applied <b>${formatCurrent(appliedNow)}</b>, so charge flows out.`;
  } else if (appliedNow > originCharge + 1e-9) {
    currentReadout.innerHTML = `Charge on (0,0) is <b>${formatCurrent(originCharge)}</b>. Applied charge is <b>${formatCurrent(appliedNow)}</b>, so charge flows in.`;
  } else {
    currentReadout.innerHTML = `Charge on (0,0) matches the applied charge <b>${formatCurrent(appliedNow)}</b>.`;
  }
  const last = Math.max(0, frames.length - 1);
  stampsEl.innerHTML = stampList.map((stamp) => {
    const at = last === 0 ? 0 : (stamp.second / last) * 100;
    return `<i style="left:${at}%" title="Tick ${stamp.second}: ${esc(stamp.kinds.join(", "))}"></i>`;
  }).join("");
  for (const button of document.querySelectorAll("[data-inlet]")) {
    const placed = Boolean(frame?.world.inlets?.[button.dataset.inlet]);
    button.setAttribute("aria-pressed", inletArm === button.dataset.inlet ? "true" : "false");
    button.dataset.placed = placed ? "true" : "false";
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

function clearFlights() {
  flights = [];
  if (flightFrame) cancelAnimationFrame(flightFrame);
  flightFrame = 0;
}

function showFlights(moves) {
  const now = performance.now();
  flights = (moves || []).filter((move) => move && move.from).map((move) => {
    const from = parseKey(move.from);
    return {
      uid: move.uid,
      fromX: from.x,
      fromY: from.y,
      toX: move.toX,
      toY: move.toY,
      start: now,
    };
  });
  if (flightFrame) cancelAnimationFrame(flightFrame);
  if (!flights.length) {
    flightFrame = 0;
    return;
  }
  const tick = (time) => {
    flights = flights.filter((flight) => time - flight.start < TRAVEL_MS);
    paint();
    if (flights.length) flightFrame = requestAnimationFrame(tick);
    else flightFrame = 0;
  };
  flightFrame = requestAnimationFrame(tick);
}

function followMoves(previous) {
  const frame = frames[index];
  if (index === previous + 1 && frame && frame.moves && frame.moves.length) showFlights(frame.moves);
  else clearFlights();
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
  latticeCtx.fillStyle = screenPaint("--field", "#071422");
  latticeCtx.fillRect(0, 0, width, height);
  const size = tileSize();
  const x0 = Math.floor(camera.x - width / size) - 1;
  const x1 = Math.ceil(camera.x + width / size) + 1;
  const y0 = Math.floor(camera.y - height / size) - 1;
  const y1 = Math.ceil(camera.y + height / size) + 1;
  const frame = viewed();
  const world = frame ? frame.world : layout;
  const potentials = frame ? frame.potentials : {};
  const failures = frame ? frame.failures : [];
  const failed = new Set(failures.map((failure) => failure.uid));
  const outsideEnvelope = new Set(
    failures
      .filter((failure) => failure.condition === "environment_out_of_envelope")
      .map((failure) => failure.uid),
  );

  function origin(x, y) {
    return {
      sx: width / 2 + (x - camera.x) * size,
      sy: height / 2 - (y + 1 - camera.y) * size,
    };
  }

  latticeCtx.strokeStyle = screenPaint("--line-dim", "#1c6f84");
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
  latticeCtx.strokeStyle = screenPaint("--line", "#3ad0e6");
  latticeCtx.lineWidth = 2;
  latticeCtx.strokeRect(zero.sx + 1, zero.sy + 1, size - 2, size - 2);

  if (selection) {
    const left = Math.min(selection.x0, selection.x1);
    const right = Math.max(selection.x0, selection.x1);
    const bottom = Math.min(selection.y0, selection.y1);
    const top = Math.max(selection.y0, selection.y1);
    const corner = origin(left, top);
    latticeCtx.fillStyle = "rgba(58, 208, 230, 0.16)";
    latticeCtx.fillRect(corner.sx, corner.sy, (right - left + 1) * size, (top - bottom + 1) * size);
  }

  const now = performance.now();
  const flying = new Map();
  for (const flight of flights) {
    const raw = Math.min(1, (now - flight.start) / TRAVEL_MS);
    const ease = 1 - (1 - raw) ** 3;
    flying.set(flight.uid, {
      x: flight.fromX + (flight.toX - flight.fromX) * ease,
      y: flight.fromY + (flight.toY - flight.fromY) * ease,
    });
  }

  function drawTile(tile, sx, sy, layer) {
    const trait = behaviourOf(tile.rows, conditions);
    const inset = 5;
    const shift = Math.min(layer, 3) * 3;
    latticeCtx.fillStyle = trait.structural ? "#d06a3c" : trait.magnetic ? "#5eb0b2" : trait.conducts ? "#d9a15a" : "#9a9084";
    latticeCtx.fillRect(sx + inset + shift, sy + inset - shift, size - inset * 2, size - inset * 2);
    if (failed.has(tile.uid) && !outsideEnvelope.has(tile.uid)) {
      latticeCtx.strokeStyle = "#f0c2b4";
      latticeCtx.lineWidth = 2;
      latticeCtx.strokeRect(sx + inset + shift, sy + inset - shift, size - inset * 2, size - inset * 2);
    }
  }

  function drawStack(x, y, stack, alpha) {
    const corner = origin(x, y);
    const drawn = stack.filter((tile) => !flying.has(tile.uid));
    latticeCtx.save();
    latticeCtx.globalAlpha = alpha;
    drawn.forEach((tile, layer) => drawTile(tile, corner.sx, corner.sy, layer));
    const key = cellKey(x, y);
    if ((potentials[key] || 0) >= POWERED_AT) {
      latticeCtx.strokeStyle = screenPaint("--hot", "#bff6ff");
      latticeCtx.lineWidth = 1.5;
      latticeCtx.strokeRect(corner.sx + 3, corner.sy + 3, size - 6, size - 6);
    }
    const marks = world.marks[key] || [];
    if (marks.length) {
      latticeCtx.fillStyle = screenPaint("--ink", "#eef7ff");
      latticeCtx.font = "11px ui-monospace, Menlo, Consolas, monospace";
      latticeCtx.textAlign = "right";
      latticeCtx.textBaseline = "top";
      latticeCtx.fillText(marks.map((kind) => kind[0].toUpperCase()).join(""), corner.sx + size - 4, corner.sy + 3);
    }
    if (drawn.length > 1) {
      latticeCtx.fillStyle = screenPaint("--ground", "#06111c");
      latticeCtx.font = "12px ui-monospace, Menlo, Consolas, monospace";
      latticeCtx.textAlign = "left";
      latticeCtx.textBaseline = "bottom";
      latticeCtx.fillText(String(drawn.length), corner.sx + 7, corner.sy + size - 4);
    }
    if (drawn.some((tile) => outsideEnvelope.has(tile.uid))) {
      latticeCtx.strokeStyle = "#e23b2f";
      latticeCtx.lineWidth = 6;
      latticeCtx.strokeRect(corner.sx + 3, corner.sy + 3, size - 6, size - 6);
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

  if (flying.size) {
    for (const [uid, at] of flying) {
      let tile = null;
      for (const stack of Object.values(world.cells)) {
        tile = stack.find((item) => item.uid === uid);
        if (tile) break;
      }
      if (!tile) continue;
      const corner = origin(at.x, at.y);
      drawTile(tile, corner.sx, corner.sy, 0);
    }
  }

  function drawInlet(kind, cell, alpha) {
    if (!cell) return;
    if (cell.x < x0 || cell.x > x1 || cell.y < y0 || cell.y > y1) return;
    const corner = origin(cell.x, cell.y);
    latticeCtx.save();
    latticeCtx.globalAlpha = alpha;
    latticeCtx.strokeStyle = INLET_COLOR[kind];
    latticeCtx.lineWidth = 2;
    latticeCtx.strokeRect(corner.sx + 2, corner.sy + 2, size - 4, size - 4);
    latticeCtx.fillStyle = INLET_COLOR[kind];
    latticeCtx.font = "12px ui-monospace, Menlo, Consolas, monospace";
    latticeCtx.textAlign = "left";
    latticeCtx.textBaseline = "top";
    latticeCtx.fillText(INLET_LETTER[kind], corner.sx + 5, corner.sy + 4);
    latticeCtx.restore();
  }

  const inlets = world.inlets || {};
  for (const kind of INLET_KINDS) drawInlet(kind, inlets[kind], 1);
  if (inletArm && hover) drawInlet(inletArm, hover, 0.45);

  if (ghost && armed) {
    latticeCtx.save();
    latticeCtx.globalAlpha = 0.45;
    const corner = origin(ghost.x, ghost.y + armed.height - 1);
    latticeCtx.strokeStyle = screenPaint("--line", "#3ad0e6");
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
  if (layoutHoldUntil > performance.now()) {
    statusLine.textContent = RESET_WARNING;
    return;
  }
  if (!hover) {
    if (inletArm) {
      statusLine.textContent = `${inletLabel(inletArm)} is armed. Click the lattice to place it. Click ${inletLabel(inletArm)} again to remove it.`;
      return;
    }
    statusLine.textContent = armed ? `Placing ${armed.name}. Left click stamps it. Right click deselects.` : "Hover the lattice.";
    return;
  }
  const frame = viewed();
  const stack = frame.world.cells[cellKey(hover.x, hover.y)] || [];
  const names = stack.map((tile) => tile.name).join(" / ") || "empty";
  const potential = frame.potentials[cellKey(hover.x, hover.y)];
  const bits = [`(${hover.x}, ${hover.y})`, names];
  const here = INLET_KINDS.filter((kind) => {
    const inlet = frame.world.inlets?.[kind];
    return inlet && inlet.x === hover.x && inlet.y === hover.y;
  });
  if (here.length) bits.push(here.map(inletLabel).join(", "));
  if (stack.length) bits.push(`${stack[stack.length - 1].temperature.toFixed(1)} K`);
  if (potential) bits.push(`φ ${potential.toFixed(2)}`);
  if (stack.length >= 2) {
    const forces = cellForces(frame.world, hover.x, hover.y, conditions, frame.potentials);
    bits.push(`F_mag ${forces.hold.toFixed(2)}`);
    bits.push(`F_apart ${forces.apart.toFixed(2)}`);
    bits.push(forces.hold > forces.apart ? "held" : "will shed");
  }
  if (armed) bits.push(`placing ${armed.name}`);
  if (inletArm) bits.push(`${inletLabel(inletArm)} armed`);
  statusLine.textContent = bits.join(" · ");
}

function note(text) {
  statusLine.textContent = text;
}

function pickBrush(id) {
  brush = catalogEntries().find((entry) => entry.choice === id || entry.id === id) || null;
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
  const stamp = armed;
  offerReset(`stamp:${x},${y}:${stamp.id}:${stamp.name}`, () => {
    withHistory(() => stampAt(layout, x, y, stamp, conditions.temperature));
    retimeline();
  });
}

function applyTool(x, y) {
  if (armed) {
    placeArmed(x, y);
    return;
  }
  if (tool === "select") {
    selection = { x0: x, y0: y, x1: x, y1: y };
    paint();
    return;
  }
  if (tool === "place") {
    if (!brush) {
      if (editable()) note("Pick a molecule.");
      return;
    }
    offerReset(`place:${x},${y}:${brush.id}`, () => {
      withHistory(() => addTile(layout, x, y, {
        moleculeId: brush.id,
        name: brush.name,
        rows: brush.rows,
        temperature: conditions.temperature,
      }));
      retimeline();
    });
    return;
  }
  if (MARKS.includes(tool)) {
    offerReset(`mark:${tool}:${x},${y}`, () => {
      withHistory(() => toggleMark(layout, x, y, tool));
      retimeline();
    });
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
    applied: appliedAt(0),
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
    if (tool === "pan" || tool === "erase") tool = "place";
    if (saved.brush && Array.isArray(saved.brush.rows)) brush = saved.brush;
    if (saved.camera) camera = { ...camera, ...saved.camera };
    if (Number.isFinite(Number(saved.applied))) {
      appliedEvents = [{ second: 0, applied: clamp(Number(saved.applied), 0, APPLIED_CURRENT_MAX) }];
    }
    if (!layout.inlets) layout.inlets = { warp: null, strange: null, flux: null };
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
  max: 10000,
  fromSlider: (value) => String(Math.round(Number(value))),
  toSlider: (value) => String(Math.round(clamp(value, 0, 10000))),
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
  tool = tool === button.dataset.tool ? "place" : button.dataset.tool;
  for (const item of document.querySelectorAll("[data-tool]")) {
    item.setAttribute("aria-pressed", item.dataset.tool === tool ? "true" : "false");
  }
  stagePanel.dataset.tool = tool;
  persist();
});

document.querySelector("#clear-lattice").addEventListener("click", () => clearBench());

document.querySelector("#reset-play").addEventListener("click", () => resetPlayhead());

document.querySelector(".speeds").addEventListener("click", (event) => {
  const button = event.target.closest("[data-speed]");
  if (!button) return;
  speed = Number(button.dataset.speed);
  for (const item of document.querySelectorAll("[data-speed]")) {
    item.setAttribute("aria-pressed", item === button ? "true" : "false");
  }
});

function stopPlayback() {
  playing = false;
  playButton.textContent = "Play";
}

function advance() {
  const previous = index;
  const here = frames[index];
  if (here && here.unusable) {
    stopPlayback();
    syncTimeline();
    paint();
    return;
  }
  if (index < frames.length - 1) {
    index += 1;
    followMoves(previous);
    if (frames[index].unusable) stopPlayback();
    syncTimeline();
    paint();
    return;
  }
  if (frames.length >= FRAME_CAP + 1) {
    stopPlayback();
    note(`Stopped at tick ${FRAME_CAP}.`);
    return;
  }
  const last = frames[frames.length - 1];
  const done = step(last.world, conditions, last.second + 1, { applied: appliedAt(last.second) });
  frames.push({
    second: last.second + 1,
    world: done.world,
    potentials: done.potentials,
    failures: done.failures,
    unusable: done.unusable,
    supply: done.supply,
    moves: done.moves,
  });
  index = frames.length - 1;
  if (done.unusable) stopPlayback();
  followMoves(previous);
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
  if (!playing) return;
  playFrame = requestAnimationFrame(playLoop);
}

playButton.addEventListener("click", () => {
  if (playing) {
    stopPlayback();
    if (playFrame) cancelAnimationFrame(playFrame);
    syncTimeline();
    return;
  }
  engagePending();
  if (frames[index] && frames[index].unusable) {
    stopPlayback();
    syncTimeline();
    return;
  }
  playing = true;
  playButton.textContent = "Pause";
  playStamp = 0;
  playAccum = 0;
  playFrame = requestAnimationFrame(playLoop);
  latticeMode.textContent = index === 0 ? "Playing from the initial state." : `Playing from tick ${index}.`;
});

stepButton.addEventListener("click", () => {
  stopPlayback();
  if (playFrame) cancelAnimationFrame(playFrame);
  engagePending();
  advance();
});

function jumpToTick() {
  const last = Math.max(0, frames.length - 1);
  const next = clamp(Math.round(Number(tickJump.value)), 0, last);
  tickJump.value = String(next);
  stopPlayback();
  if (playFrame) cancelAnimationFrame(playFrame);
  const previous = index;
  index = next;
  followMoves(previous);
  syncTimeline();
  paint();
}

tickJump.addEventListener("change", () => jumpToTick());
tickJump.addEventListener("keydown", (event) => {
  if (event.key !== "Enter") return;
  event.preventDefault();
  jumpToTick();
});

scrub.addEventListener("input", () => {
  const previous = index;
  playing = false;
  playButton.textContent = "Play";
  index = Number(scrub.value);
  followMoves(previous);
  syncTimeline();
  paint();
});

moleculeSearch.addEventListener("input", () => {
  catalogQuery = moleculeSearch.value;
  syncCatalog();
});

document.querySelector("#molecule-title").closest(".molecule-panel").addEventListener("click", (event) => {
  const chip = event.target.closest("[data-source]");
  if (!chip || !chip.closest(".chips")) return;
  catalogSource = chip.dataset.source;
  for (const button of chip.parentElement.querySelectorAll("[data-source]")) {
    button.setAttribute("aria-pressed", button === chip ? "true" : "false");
  }
  syncCatalog();
});

moleculeBehaviour.addEventListener("change", () => syncCatalog());
moleculeSort.addEventListener("change", () => syncCatalog());

moleculeList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-choose]");
  if (!button) return;
  pickBrush(button.dataset.choose);
});

undoButton.addEventListener("click", () => undo());
redoButton.addEventListener("click", () => redo());

document.querySelector("#lattice-cut").addEventListener("click", () => cutSelection());
document.querySelector("#lattice-copy").addEventListener("click", () => copySelection());

function selectionBox() {
  if (!selection) return null;
  return {
    left: Math.min(selection.x0, selection.x1),
    right: Math.max(selection.x0, selection.x1),
    bottom: Math.min(selection.y0, selection.y1),
    top: Math.max(selection.y0, selection.y1),
  };
}

function boxHasTiles(world, box) {
  if (!world || !box) return false;
  for (let y = box.bottom; y <= box.top; y += 1) {
    for (let x = box.left; x <= box.right; x += 1) {
      if ((world.cells[cellKey(x, y)] || []).length) return true;
    }
  }
  return false;
}

function boxHasContent(world, box) {
  if (!world || !box) return false;
  for (let y = box.bottom; y <= box.top; y += 1) {
    for (let x = box.left; x <= box.right; x += 1) {
      const key = cellKey(x, y);
      if ((world.cells[key] || []).length || (world.marks[key] || []).length) return true;
    }
  }
  return false;
}

function copySelection() {
  const stamp = currentSelectionStamp();
  if (!stamp || (stamp.tiles.length === 0 && stamp.marks.length === 0)) {
    note("Select cells that hold tiles or marks.");
    return;
  }
  copyBuffer = stamp;
  arm(stamp, "Copied selection", "");
  note("Copied. Hover to preview, left click to place, right click to deselect.");
}

function cutSelection() {
  const stamp = currentSelectionStamp();
  if (!stamp || (stamp.tiles.length === 0 && stamp.marks.length === 0)) {
    note("Select cells that hold tiles or marks.");
    return;
  }
  const box = selectionBox();
  if (!boxHasContent(layout, box)) return;
  offerReset(`cut:${box.left},${box.bottom},${box.right},${box.top}`, () => {
    const live = currentSelectionStamp();
    if (!live || (live.tiles.length === 0 && live.marks.length === 0)) {
      note("Select cells that hold tiles or marks.");
      return;
    }
    const liveBox = selectionBox();
    copyBuffer = live;
    withHistory(() => {
      for (let y = liveBox.bottom; y <= liveBox.top; y += 1) {
        for (let x = liveBox.left; x <= liveBox.right; x += 1) {
          const key = cellKey(x, y);
          delete layout.cells[key];
          delete layout.marks[key];
        }
      }
    });
    retimeline();
    arm(live, "Cut selection", "");
    note("Cut. Hover to preview, left click to place, right click to deselect.");
  });
}

function deleteOne(x, y) {
  const stack = layout.cells[cellKey(x, y)];
  if (!stack || stack.length === 0) {
    note("That cell is empty.");
    return;
  }
  withHistory(() => removeTop(layout, x, y));
  retimeline();
}

function resetPlayhead() {
  playing = false;
  playButton.textContent = "Play";
  index = 0;
  clearFlights();
  syncTimeline();
  paint();
}

function clearBench() {
  layout = emptyWorld();
  conditions = { ...DEFAULT_CONDITIONS };
  appliedEvents = [{ second: 0, applied: DEFAULT_APPLIED_CURRENT }];
  history = [];
  future = [];
  pendingApplied = null;
  selection = null;
  copyBuffer = null;
  inletArm = null;
  armed = null;
  ghost = null;
  tool = "place";
  camera = { x: 0.5, y: 0.5, zoom: 1 };
  stagePanel.dataset.tool = "place";
  for (const item of document.querySelectorAll("[data-tool]")) {
    item.setAttribute("aria-pressed", "false");
  }
  writeConditionInputs();
  currentNum.value = formatCurrent(DEFAULT_APPLIED_CURRENT);
  currentRange.value = String(DEFAULT_APPLIED_CURRENT);
  syncUndo();
  syncBlueprints();
  retimeline();
  note("Cleared.");
}

currentRange.addEventListener("input", () => {
  commitApplied(Number(currentRange.value));
});

currentRange.addEventListener("change", () => {
  commitApplied(Number(currentRange.value));
});

currentNum.addEventListener("change", () => {
  commitApplied(Number(currentNum.value));
});

document.querySelector(".inlet-tools").addEventListener("click", (event) => {
  const button = event.target.closest("[data-inlet]");
  if (!button) return;
  const kind = button.dataset.inlet;
  if (inletArm === kind) {
    inletArm = null;
    const existing = viewed().world.inlets?.[kind];
    if (existing) placeInlet(kind, null);
    else {
      syncInputs();
      paint();
    }
    return;
  }
  inletArm = kind;
  disarm();
  syncInputs();
  note(`${inletLabel(kind)} is armed. Click the lattice to place it. Click ${inletLabel(kind)} again to remove it.`);
});

document.addEventListener("pointerdown", (event) => {
  if (!inletArm) return;
  if (!(event.target instanceof Element)) return;
  if (event.target.closest("#lattice")) return;
  const button = event.target.closest("[data-inlet]");
  if (button && button.dataset.inlet === inletArm) return;
  event.preventDefault();
  event.stopPropagation();
  inletArm = null;
  syncInputs();
  paint();
  note("Inlet put down. A placed inlet stays until its button is clicked again.");
}, true);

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
    const fresh = catalogEntries().find((entry) => entry.choice === brush.id || entry.id === brush.id);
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

document.querySelector("#copy-selection").addEventListener("click", () => copySelection());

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
  const pan = event.button === 0 && event.shiftKey;
  pointer = {
    id: event.pointerId,
    button: event.button,
    x: event.clientX,
    y: event.clientY,
    cell,
    moved: false,
    pan,
    select: tool === "select" && event.button === 0 && !pan && !inletArm,
    inlet: Boolean(inletArm) && event.button === 0 && !pan,
    mark: MARKS.includes(tool) && event.button === 0 && !pan && !inletArm && !armed,
  };
  if (event.button === 2) event.preventDefault();
  if (pan) stagePanel.classList.add("panning");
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
    !pointer.pan &&
    !armed &&
    (tool === "place" || pointer.mark)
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
  const inlet = pointer.inlet;
  const cell = hover || pointer.cell;
  pointer = null;
  stagePanel.classList.remove("panning");
  if (event.button === 2 && !moved && cell) {
    if (armed) {
      disarm();
      return;
    }
    const stack = viewed().world.cells[cellKey(cell.x, cell.y)] || [];
    if (stack.length === 0) return;
    if (!(layout.cells[cellKey(cell.x, cell.y)] || []).length) return;
    offerReset(`delete:${cell.x},${cell.y}`, () => deleteOne(cell.x, cell.y));
    return;
  }
  if (inlet && !moved && cell) {
    placeInlet(inletArm, { x: cell.x, y: cell.y });
    return;
  }
  if (pan && moved) {
    persist();
    return;
  }
  if (select && moved && !armed) {
    paint();
    return;
  }
  if (event.button === 0 && !pan && cell && !moved) applyTool(cell.x, cell.y);
});

lattice.addEventListener("pointerleave", () => {
  if (pointer) return;
  hover = null;
  ghost = null;
  paint();
});

lattice.addEventListener("contextmenu", (event) => event.preventDefault());

lattice.addEventListener("wheel", (event) => {
  if (!event.shiftKey) return;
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
  if (event.key === "Shift") stagePanel.classList.add("shift");
  if (event.key === "Escape") {
    if (inletArm) {
      inletArm = null;
      syncInputs();
      paint();
      return;
    }
    disarm();
  }
  const typing = event.target && (event.target.tagName === "INPUT" || event.target.tagName === "TEXTAREA" || event.target.tagName === "SELECT");
  if (!typing && (event.ctrlKey || event.metaKey) && event.shiftKey && event.code === "KeyZ") {
    event.preventDefault();
    redo();
    return;
  }
  if (!typing && (event.ctrlKey || event.metaKey) && !event.shiftKey && event.code === "KeyY") {
    event.preventDefault();
    redo();
    return;
  }
  if (!typing && (event.ctrlKey || event.metaKey) && !event.shiftKey && event.code === "KeyZ") {
    event.preventDefault();
    undo();
    return;
  }
  if (!typing && (event.ctrlKey || event.metaKey) && !event.shiftKey && event.code === "KeyX") {
    event.preventDefault();
    cutSelection();
    return;
  }
  if (!typing && (event.ctrlKey || event.metaKey) && !event.shiftKey && event.code === "KeyC") {
    event.preventDefault();
    copySelection();
    return;
  }
  if (!typing && (event.key === "Delete" || event.key === "Backspace") && selection) {
    const box = selectionBox();
    const stamp = currentSelectionStamp();
    if (!box || !stamp || stamp.tiles.length === 0 || !boxHasTiles(layout, box)) return;
    event.preventDefault();
    offerReset(`clear:${box.left},${box.bottom},${box.right},${box.top}`, () => {
      rememberLayout();
      const live = selectionBox();
      for (let y = live.bottom; y <= live.top; y += 1) {
        for (let x = live.left; x <= live.right; x += 1) delete layout.cells[cellKey(x, y)];
      }
      retimeline();
    });
  }
});

window.addEventListener("keyup", (event) => {
  if (event.key === "Shift") stagePanel.classList.remove("shift");
});

window.addEventListener("blur", () => stagePanel.classList.remove("shift"));

window.addEventListener("resize", () => {
  paint();
  paintCharge();
});
document.querySelector("#charge-graph").addEventListener("toggle", () => paintCharge());
document.querySelector("#heat-graph").addEventListener("toggle", () => paintCharge());
new ResizeObserver(() => paint()).observe(lattice);
new ResizeObserver(() => paintCharge()).observe(chargeCanvas);
new ResizeObserver(() => paintCharge()).observe(heatCanvas);

restore();
writeConditionInputs();
stagePanel.dataset.tool = tool;
for (const item of document.querySelectorAll("[data-tool]")) {
  item.setAttribute("aria-pressed", item.dataset.tool === tool ? "true" : "false");
}
layout.charge = 0;
layout.heatLoss = 0;
for (const stack of Object.values(layout.cells)) {
  for (const tile of stack) tile.charge = 0;
}
normalizeTemps(layout);
const world = cloneWorld(layout);
frames = [{ second: 0, world, ...assess(world, conditions, { applied: appliedAt(0) }), moves: [] }];
moleculeBehaviour.insertAdjacentHTML("beforeend", BEHAVIOUR_FIELDS.map(([id, label]) => `<option value="${id}">${esc(label)}</option>`).join(""));
document.querySelector("#scale-current").innerHTML = scaleHtml([0, 0.5, 1].map((value) => ({
  at: (value / APPLIED_CURRENT_MAX) * 100,
  label: String(value),
})));
syncUndo();
syncConditions();
syncCatalog();
syncAssay();
syncBlueprints();
syncTimeline();
paint();

// Neighbour pressure is named beside the stack-apart formula.
document.querySelector(".formulas .hint:last-of-type").textContent =
  `n stack height. P is received neighbour pressure, ${NEIGHBOUR_PRESSURE_FORMULA}.`;
