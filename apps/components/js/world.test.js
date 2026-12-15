import assert from "node:assert/strict";
import test from "node:test";
import { magneticForce, neighbourPressure, stackApartForce } from "./forces.js";
import {
  FRAME_CAP,
  addTile,
  assess,
  cellForces,
  cloneWorld,
  emptyWorld,
  setInlet,
  solvePotentials,
  solveSupply,
  step,
  toggleMark,
} from "./world.js";

const POST = { temperature: 290, pressure: 1, electromagnetic: 1, massScale: 1 };

function rows(counts) {
  return Object.keys(counts)
    .sort()
    .map((elementId) => ({ elementId, count: counts[elementId], isotope: "common" }));
}

function put(world, x, y, name, moleculeId, counts, temperature = POST.temperature) {
  addTile(world, x, y, {
    moleculeId,
    name,
    rows: rows(counts),
    temperature,
  });
}

function names(world, x, y) {
  const stack = world.cells[`${x},${y}`] || [];
  return stack.map((tile) => tile.name);
}

test("magnetic and stack-apart forces are explicit and not a flat 100", () => {
  const pull = magneticForce(1, 92, 90, 1, 2);
  const push = magneticForce(1, 92, 90, 1, 1);
  const apart = stackApartForce(
    [
      { explosive: 2, reactivity: 18 },
      { explosive: 2, reactivity: 12 },
    ],
    neighbourPressure(92, 1, 42),
  );
  assert.notEqual(pull, 100);
  assert.notEqual(push, 100);
  assert.notEqual(apart, 100);
  assert.ok(Math.abs(pull - 20.7) < 1e-9);
  assert.ok(Math.abs(push - 82.8) < 1e-9);
  assert.ok(apart > 3 && apart < 4);
});

test("a powered tile pulls a free magnetic tile two spots onto the nearer spot", () => {
  const world = emptyWorld();
  put(world, 0, 0, "Cuprel", "mol_cuprel_native", { el_cuprel: 1 });
  put(world, 0, 2, "Dielectric", "mol_dielectric", { el_galvan: 1, el_vitrin: 1 });
  const done = step(world, POST, 1);
  assert.deepEqual(names(done.world, 0, 0), ["Cuprel"]);
  assert.deepEqual(names(done.world, 0, 1), ["Dielectric"]);
  assert.deepEqual(names(done.world, 0, 2), []);
  assert.equal(done.moves[0].mode, "pull");
});

test("a powered tile pushes a touching magnetic tile one spot away", () => {
  const world = emptyWorld();
  put(world, 0, 0, "Cuprel", "mol_cuprel_native", { el_cuprel: 1 });
  put(world, 0, 1, "Dielectric", "mol_dielectric", { el_galvan: 1, el_vitrin: 1 });
  const done = step(world, POST, 1);
  assert.deepEqual(names(done.world, 0, 2), ["Dielectric"]);
  assert.equal(done.moves[0].mode, "push");
});

test("a free magnetic tile oscillates between the push and the pull", () => {
  const world = emptyWorld();
  put(world, 0, 0, "Cuprel", "mol_cuprel_native", { el_cuprel: 1 });
  put(world, 0, 1, "Dielectric", "mol_dielectric", { el_galvan: 1, el_vitrin: 1 });
  const first = step(world, POST, 1);
  const second = step(first.world, POST, 2);
  assert.deepEqual(names(first.world, 0, 2), ["Dielectric"]);
  assert.deepEqual(names(second.world, 0, 1), ["Dielectric"]);
});

test("pushing a tile onto another stacks them", () => {
  const world = emptyWorld();
  put(world, 0, 0, "Cuprel", "mol_cuprel_native", { el_cuprel: 1 });
  put(world, 0, 1, "Dielectric", "mol_dielectric", { el_galvan: 1, el_vitrin: 1 });
  put(world, 0, 2, "Ferron", "mol_ferron_native", { el_ferron: 1 });
  const done = step(world, POST, 1);
  assert.deepEqual(names(done.world, 0, 2), ["Ferron", "Dielectric"]);
  assert.deepEqual(names(done.world, 0, 1), []);
});

test("a structural tile is not pulled", () => {
  const world = emptyWorld();
  put(world, 0, 0, "Cuprel", "mol_cuprel_native", { el_cuprel: 1 });
  put(world, 0, 2, "Ferron", "mol_ferron_native", { el_ferron: 1 });
  const done = step(world, POST, 1);
  assert.deepEqual(names(done.world, 0, 2), ["Ferron"]);
  assert.equal(done.moves.length, 0);
});

test("a stack stays when the magnetic force from an empty neighbour is stronger", () => {
  const world = emptyWorld();
  put(world, 0, 0, "Cuprel", "mol_cuprel_native", { el_cuprel: 1 });
  put(world, 0, 1, "Ferron", "mol_ferron_native", { el_ferron: 1 });
  put(world, 0, 1, "Dielectric", "mol_dielectric", { el_galvan: 1, el_vitrin: 1 });
  const before = solvePotentials(world, POST);
  const forces = cellForces(world, 0, 1, POST, before);
  assert.ok(forces.hold > forces.apart);
  assert.notEqual(forces.hold, 100);
  assert.notEqual(forces.apart, 100);
  const done = step(world, POST, 1);
  assert.deepEqual(names(done.world, 0, 1), ["Ferron", "Dielectric"]);
  assert.equal(done.breaks.length, 0);
});

test("a stack breaks when the apart force wins, and the same break repeats", () => {
  const world = emptyWorld();
  put(world, 0, 0, "Cuprel", "mol_cuprel_native", { el_cuprel: 1 });
  const match = { el_voltis: 1, el_bindor: 1 };
  for (let i = 0; i < 6; i += 1) put(world, 0, 2, "Match cell", "mol_matchcell", match);
  const before = solvePotentials(world, POST);
  const forces = cellForces(world, 0, 2, POST, before);
  assert.ok(forces.apart > forces.hold);
  const once = step(world, POST, 1);
  const twice = step(world, POST, 1);
  assert.equal(once.breaks.length, 1);
  assert.deepEqual(once.world, twice.world);
  assert.equal((once.world.cells["0,2"] || []).length, 5);
});

test("two match cells stay stacked under the weaker pull", () => {
  const world = emptyWorld();
  put(world, 0, 0, "Cuprel", "mol_cuprel_native", { el_cuprel: 1 });
  const match = { el_voltis: 1, el_bindor: 1 };
  put(world, 0, 2, "Match cell", "mol_matchcell", match);
  put(world, 0, 2, "Match cell", "mol_matchcell", match);
  const done = step(world, POST, 1);
  assert.equal((done.world.cells["0,2"] || []).length, 2);
  assert.equal(done.breaks.length, 0);
});

test("a crowded stack stays even without a magnet", () => {
  const world = emptyWorld();
  put(world, 0, 0, "Ferron", "mol_ferron_native", { el_ferron: 1 });
  put(world, 0, 0, "Ferron", "mol_ferron_native", { el_ferron: 1 });
  put(world, 1, 0, "Siltex", "mol_siltex_native", { el_siltex: 1 });
  put(world, -1, 0, "Siltex", "mol_siltex_native", { el_siltex: 1 });
  put(world, 0, 1, "Siltex", "mol_siltex_native", { el_siltex: 1 });
  put(world, 0, -1, "Siltex", "mol_siltex_native", { el_siltex: 1 });
  const done = step(world, POST, 1);
  assert.deepEqual(names(done.world, 0, 0), ["Ferron", "Ferron"]);
});

test("an unheld stack sheds its top onto one empty neighbour", () => {
  const world = emptyWorld();
  put(world, 4, 4, "Ferron", "mol_ferron_native", { el_ferron: 1 });
  put(world, 4, 4, "Ferron", "mol_ferron_native", { el_ferron: 1 });
  const done = step(world, POST, 3);
  assert.equal((done.world.cells["4,4"] || []).length, 1);
  const occupied = ["4,5", "5,4", "4,3", "3,4"].filter((key) => (done.world.cells[key] || []).length === 1);
  assert.equal(occupied.length, 1);
});

test("electricity enters only at (0,0) and thins out along a wire", () => {
  const open = emptyWorld();
  put(open, 0, 0, "Ferron", "mol_ferron_native", { el_ferron: 1 });
  put(open, 0, 1, "Cuprel", "mol_cuprel_native", { el_cuprel: 1 });
  const blocked = solvePotentials(open, POST);
  assert.equal(blocked["0,1"], undefined);

  const magnetic = emptyWorld();
  put(magnetic, 0, 0, "Dielectric", "mol_dielectric", { el_galvan: 1, el_vitrin: 1 });
  put(magnetic, 0, 1, "Cuprel", "mol_cuprel_native", { el_cuprel: 1 });
  const through = solvePotentials(magnetic, POST);
  assert.equal(through["0,0"], 1);
  assert.ok(through["0,1"] > 0.5);

  const wire = emptyWorld();
  put(wire, 0, 0, "Cuprel", "mol_cuprel_native", { el_cuprel: 1 });
  put(wire, 0, 1, "Cuprel", "mol_cuprel_native", { el_cuprel: 1 });
  put(wire, 0, 2, "Cuprel", "mol_cuprel_native", { el_cuprel: 1 });
  put(wire, 5, 5, "Cuprel", "mol_cuprel_native", { el_cuprel: 1 });
  const potentials = solvePotentials(wire, POST);
  assert.equal(potentials["0,0"], 1);
  assert.ok(potentials["0,1"] > potentials["0,2"]);
  assert.ok(potentials["0,2"] > 0.3);
  assert.equal(potentials["5,5"], 0);
});

test("extreme conductivity carries a Cuprel tile eight tiles from the center", () => {
  for (const [dx, dy] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
    const wire = emptyWorld();
    for (let i = 0; i <= 8; i += 1) {
      put(wire, dx * i, dy * i, "Cuprel", "mol_cuprel_native", { el_cuprel: 1 });
    }
    const potentials = solvePotentials(wire, POST);
    const far = potentials[`${dx * 8},${dy * 8}`];
    assert.equal(potentials["0,0"], 1);
    assert.ok(far > 0.5, `Cuprel at (${dx * 8}, ${dy * 8}) is ${far} Φ`);
    assert.ok(potentials[`${dx},${dy}`] > far);
  }
});

test("storage holds charge and a magnetic tile conducts", () => {
  const held = emptyWorld();
  for (let i = 0; i <= 8; i += 1) {
    put(held, 0, i, "Dielectric", "mol_dielectric", { el_galvan: 1, el_vitrin: 1 });
  }
  const potentials = solvePotentials(held, POST);
  assert.equal(potentials["0,0"], 1);
  assert.ok(potentials["0,8"] > 0.5);
  assert.ok(potentials["0,1"] > potentials["0,8"]);
});

test("touching tiles exchange temperature and the powered origin warms", () => {
  const world = emptyWorld();
  put(world, 3, 0, "Thermis", "mol_thermis_native", { el_thermis: 1 }, 400);
  put(world, 4, 0, "Thermis", "mol_thermis_native", { el_thermis: 1 }, 200);
  put(world, 0, 0, "Cuprel", "mol_cuprel_native", { el_cuprel: 1 }, 290);
  const done = step(world, POST, 1);
  const hot = done.world.cells["3,0"][0].temperature;
  const cold = done.world.cells["4,0"][0].temperature;
  assert.ok(hot < 400);
  assert.ok(cold > 200);
  assert.ok(Math.abs(hot + cold - 600) < 1e-6);
  assert.ok(done.world.cells["0,0"][0].temperature > 290);
});

test("a molecule outside its envelope makes the component unusable", () => {
  const world = emptyWorld();
  put(world, 1, 1, "Aether wire", "mol_aetherwire", { el_aetherine: 1, el_cuprel: 1 });
  put(world, 2, 2, "Ferron", "mol_ferron_native", { el_ferron: 1 });
  const report = assess(world, POST);
  assert.equal(report.unusable, true);
  assert.ok(report.failures.some((failure) => failure.condition === "environment_out_of_envelope"));
  assert.ok(report.failures.some((failure) => failure.condition === "thermal_decomposition"));
  assert.ok(report.failures.every((failure) => failure.name !== "Ferron"));
});

test("a shock-sensitive neighbour of a powered wire fails", () => {
  const world = emptyWorld();
  put(world, 0, 0, "Cuprel", "mol_cuprel_native", { el_cuprel: 1 });
  put(world, 1, 0, "Crack dust", "mol_crackdust", { el_fulmin: 1, el_siltex: 1 });
  const done = step(world, POST, 1);
  assert.equal(done.unusable, true);
  assert.ok(done.failures.some((failure) => failure.condition === "shock_sensitive" && failure.name === "Crack dust"));
});

test("flood marks are stored and do not move or count as tiles", () => {
  const world = emptyWorld();
  put(world, 4, 4, "Ferron", "mol_ferron_native", { el_ferron: 1 });
  put(world, 4, 4, "Ferron", "mol_ferron_native", { el_ferron: 1 });
  toggleMark(world, 4, 5, "warp");
  toggleMark(world, 4, 5, "flux");
  toggleMark(world, 4, 5, "strange");
  const done = step(world, POST, 1);
  assert.deepEqual(done.world.marks["4,5"], ["flux", "strange", "warp"]);
  assert.equal(done.world.cells["4,5"], undefined);
  assert.equal((done.world.cells["4,4"] || []).length, 1);
});

test("the run stays finite and past a usual session", () => {
  assert.equal(FRAME_CAP, 1_000_000);
  assert.equal(Number.isFinite(FRAME_CAP), true);
});

test("each conductive tile holds at most one charge", () => {
  const one = emptyWorld();
  put(one, 0, 0, "Aetherine", "el_aetherine", { el_aetherine: 1 });
  const capped = step(one, POST, 1, { applied: 5 });
  const matched = step(one, POST, 1, { applied: 1 });
  assert.equal(capped.world.chargeMax, 1);
  assert.ok(capped.world.charge > 0);
  assert.ok(capped.world.charge <= 1);
  assert.ok(capped.world.cells["0,0"][0].charge <= 1);
  assert.ok(Math.abs(capped.world.charge - matched.world.charge) < 1e-9);
  assert.ok(capped.world.heatLoss > 0);
  assert.ok(Math.abs(capped.world.charge + capped.world.heatLoss - capped.supply.entered) < 1e-6);
  assert.ok(capped.world.cells["0,0"][0].temperature > 290);
  const two = emptyWorld();
  put(two, 0, 0, "Aetherine", "el_aetherine", { el_aetherine: 1 });
  put(two, 1, 0, "Aetherine", "el_aetherine", { el_aetherine: 1 });
  const pair = step(step(two, POST, 1, { applied: 1 }).world, POST, 2, { applied: 1 });
  assert.equal(pair.world.chargeMax, 2);
  assert.ok(pair.world.charge <= 2);
  assert.ok(pair.world.cells["0,0"][0].charge <= 1);
  assert.ok(pair.world.cells["1,0"][0].charge > 0);
  assert.ok(pair.world.cells["1,0"][0].charge <= 1);
  assert.ok(pair.world.cells["1,0"][0].temperature > 290);
});

test("higher conductivity fills faster and a full tile barely heats", () => {
  const slow = emptyWorld();
  const fast = emptyWorld();
  put(slow, 0, 0, "Aetherine", "el_aetherine", { el_aetherine: 1 });
  put(fast, 0, 0, "Hexol", "mol_hexol", { el_carbex: 6, el_hydrol: 6 });
  const slowDone = step(slow, POST, 1, { applied: 1 });
  const fastDone = step(fast, POST, 1, { applied: 1 });
  assert.ok(fastDone.world.charge > slowDone.world.charge);
  const nearly = cloneWorld(slowDone.world);
  nearly.cells["0,0"][0].charge = 0.999;
  nearly.charge = 0.999;
  const before = nearly.heatLoss;
  const beforeTemp = nearly.cells["0,0"][0].temperature;
  const late = step(nearly, POST, 2, { applied: 1 });
  assert.ok(late.world.heatLoss - before < slowDone.world.heatLoss * 0.05);
  assert.ok(late.world.cells["0,0"][0].temperature - beforeTemp < (slowDone.world.cells["0,0"][0].temperature - 290) * 0.05);
});

test("applied charge below the center sinks the total and does not heat", () => {
  const world = emptyWorld();
  put(world, 0, 0, "Aetherine", "el_aetherine", { el_aetherine: 1 });
  let held = world;
  for (let tick = 1; tick <= 6; tick += 1) held = step(held, POST, tick, { applied: 1 }).world;
  const charged = held.charge;
  const heat = held.heatLoss;
  const temperature = held.cells["0,0"][0].temperature;
  const sunk = step(held, POST, 7, { applied: 0 });
  assert.ok(sunk.world.charge < charged);
  assert.ok(sunk.supply.sunk > 0);
  assert.ok(sunk.world.cells["0,0"][0].charge < held.cells["0,0"][0].charge);
  assert.ok(Math.abs(sunk.world.heatLoss - heat) < 1e-9);
  assert.ok(Math.abs(sunk.world.cells["0,0"][0].temperature - temperature) < 1e-6);
});

test("a tile off the circuit takes no electrical heat", () => {
  const world = emptyWorld();
  put(world, 0, 0, "Dielectric", "mol_dielectric", { el_galvan: 1, el_vitrin: 1 });
  const done = step(world, POST, 1, { applied: 1 });
  assert.equal(done.moves.length, 0);
  assert.equal(done.world.chargeMax, 0);
  assert.equal(done.world.charge, 0);
  assert.equal(done.world.heatLoss, 0);
  assert.ok(Math.abs(done.world.cells["0,0"][0].temperature - 290) < 1e-9);
});

test("current above the applied current flows out and the field sags", () => {
  const wire = emptyWorld();
  put(wire, 0, 0, "Cuprel", "mol_cuprel_native", { el_cuprel: 1 });
  put(wire, 0, 1, "Cuprel", "mol_cuprel_native", { el_cuprel: 1 });
  put(wire, 0, 2, "Cuprel", "mol_cuprel_native", { el_cuprel: 1 });
  const full = solveSupply(wire, POST, Infinity);
  assert.ok(full.originCurrent > 0);
  assert.notEqual(full.originCurrent, 100);
  assert.equal(full.outflow, 0);
  assert.equal(full.potentials["0,0"], 1);

  const applied = full.originCurrent / 2;
  const sag = solveSupply(wire, POST, applied);
  assert.ok(sag.originCurrent > sag.applied);
  assert.ok(Math.abs(sag.outflow - (sag.originCurrent - applied)) < 1e-9);
  assert.ok(Math.abs(sag.potentials["0,0"] - 0.5) < 1e-9);
  assert.ok(sag.potentials["0,1"] < full.potentials["0,1"]);

  const open = solveSupply(wire, POST, full.originCurrent + 1);
  assert.equal(open.outflow, 0);
  assert.equal(open.potentials["0,0"], 1);
});

test("a dry supply lets the origin current leave and does not pull", () => {
  const world = emptyWorld();
  put(world, 0, 0, "Cuprel", "mol_cuprel_native", { el_cuprel: 1 });
  put(world, 0, 2, "Dielectric", "mol_dielectric", { el_galvan: 1, el_vitrin: 1 });
  const done = step(world, POST, 1, { applied: 0 });
  assert.equal(done.moves.length, 0);
  assert.ok(done.supply.originCurrent > done.supply.applied);
  assert.ok(done.supply.outflow > 0);
  assert.equal(done.potentials["0,0"], 0);
  assert.deepEqual(names(done.world, 0, 2), ["Dielectric"]);
});

test("one inlet of each kind is stored and not simulated", () => {
  const world = emptyWorld();
  put(world, 1, 1, "Ferron", "mol_ferron_native", { el_ferron: 1 });
  setInlet(world, "warp", { x: 2, y: 2 });
  setInlet(world, "warp", { x: 3, y: 1 });
  setInlet(world, "strange", { x: 0, y: 4 });
  setInlet(world, "flux", null);
  const done = step(world, POST, 1);
  assert.deepEqual(done.world.inlets, {
    warp: { x: 3, y: 1 },
    strange: { x: 0, y: 4 },
    flux: null,
  });
  assert.deepEqual(names(done.world, 1, 1), ["Ferron"]);
  assert.equal(done.world.cells["3,1"], undefined);
});

test("step does not mutate the lattice it was given", () => {
  const world = emptyWorld();
  put(world, 0, 0, "Cuprel", "mol_cuprel_native", { el_cuprel: 1 });
  put(world, 0, 1, "Dielectric", "mol_dielectric", { el_galvan: 1, el_vitrin: 1 });
  const before = JSON.stringify(world);
  step(world, POST, 1);
  assert.equal(JSON.stringify(world), before);
});
