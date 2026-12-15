const test = require("node:test");
const assert = require("node:assert");
const optimizer = require("../optimizer.js");
const aiLab = require("../ai-lab.js");
const applyTargets = require("../apply-targets.js");
const { loadInventory, near } = require("./helpers.js");

test("targets are only the model type's three sliders; depth, width and data tiers are left to the player", async () => {
  const inv = await loadInventory();
  const result = optimizer.recommend(inv, { type: "LLM", targetParamsB: 8.2 });
  const targets = applyTargets.targets(result, "LLM");
  assert.deepStrictEqual(targets.map((t) => t.name), aiLab.sliders("LLM").map((s) => s.name));
  assert.strictEqual(targets.length, 3);
  for (const s of aiLab.sliders("LLM")) near(targets.find((t) => t.name === s.name).value, result.settings.parameters[s.name], 1e-9);
  for (const t of targets) assert.ok(t.value >= t.min && t.value <= t.max, t.name);
});

test("pointFor maps min, middle and max onto the calibrated track", () => {
  const cal = { left: 100, right: 500, y: 300 };
  const at = (value) => applyTargets.pointFor(cal, { name: "Depth", value, min: 0, max: 100 });
  assert.deepStrictEqual([at(0), at(50), at(100)], [{ x: 102, y: 300 }, { x: 302, y: 300 }, { x: 500, y: 300 }]);
});

test("a value above the VRAM cap is clamped to the cap", () => {
  const result = {
    feasible: true, architecture: { depthPercent: 40, widthPercent: 40 }, settings: { parameters: { Epochs: 90 } },
    data: { tierPct: {} }, limits: { maxima: { Epochs: 60 } },
  };
  assert.ok(applyTargets.targets(result, "Speech").find((t) => t.name === "Epochs").value <= 60);
});

test("an infeasible result has no targets", () => {
  assert.deepStrictEqual(applyTargets.targets({ feasible: false }, "LLM"), []);
});

test("pointFor never leaves the calibrated track, and rejects non-numbers", () => {
  const cal = { left: 100, right: 200, y: 50 };
  assert.deepStrictEqual(applyTargets.pointFor(cal, { name: "Depth", value: 500, min: 0, max: 100 }), { x: 200, y: 50 });
  assert.deepStrictEqual(applyTargets.pointFor(cal, { name: "Depth", value: -9, min: 0, max: 100 }), { x: 100, y: 50 });
  assert.strictEqual(applyTargets.pointFor(cal, { name: "Depth", value: NaN, min: 0, max: 100 }), null);
});

test("sanitize rebuilds min/max from the game's catalog and drops unknown or broken targets", () => {
  const out = applyTargets.sanitize("Speech", [
    { name: "Depth", value: 40, min: -1000, max: 1e9 },
    { name: "Epochs", value: 40, min: 0, max: 1 },
    { name: "Clarity Target", value: 0.8, min: 5, max: 9 },
    { name: "Bogus", value: 1, min: 0, max: 1 },
    { name: "Width", value: "x", min: 0, max: 100 },
  ]);
  assert.deepStrictEqual(out.map((t) => [t.name, t.min, t.max]), [["Epochs", 1, 100], ["Clarity Target", 0.1, 0.99]]);
});

test("a cap below the minimum does not push the value under the minimum", () => {
  const result = {
    feasible: true, architecture: { depthPercent: 5, widthPercent: 5 }, settings: { parameters: { Epochs: 3 } },
    data: { tierPct: {} }, limits: { depthMax: 100, widthMax: 100, maxima: { Epochs: 0 } },
  };
  const epochs = applyTargets.targets(result, "Speech").find((t) => t.name === "Epochs");
  assert.ok(epochs.value >= epochs.min);
});

const VISION = [["Epochs", 1, 100, 30], ["Batch Size", 16, 1024, 32], ["Input Resolution", 128, 4096, 1448]];
const fakeGame = (cal, min, max, x, offset) => Math.min(max, Math.max(min, Math.floor(min + (max - min) * (x - cal.left - offset) / (cal.right - cal.left))));
const applyOnce = (sliders, offset) => VISION.map(([name, min, max, target]) => ({ name, target, shown: fakeGame(sliders[name], min, max, applyTargets.pointFor(sliders[name], { name, value: target, min, max }).x, offset) }));

test("pointFor adds the slider's learned shift in pixels", () => {
  const cal = { left: 0, right: 990, y: 5, shift: 12 };
  assert.strictEqual(applyTargets.pointFor(cal, { name: "Epochs", value: 1, min: 1, max: 100 }).x, Math.round(12 + 0.45 * 10));
});

test("one round of readings from a shifted game makes the next Apply land exactly", () => {
  const sliders = Object.fromEntries(VISION.map(([name], i) => [name, { left: 285, right: 1325, y: 600 + i * 80 }]));
  const first = applyOnce(sliders, 15);
  assert.ok(first.some((r) => r.shown !== r.target), "the shifted game is off before tuning");
  const tuned = applyTargets.tune("Vision", sliders, first);
  assert.deepStrictEqual(applyOnce(tuned, 15).map((r) => r.shown), [30, 32, 1448]);
});

test("a second round of readings refines the shift instead of starting over", () => {
  const sliders = Object.fromEntries(VISION.map(([name], i) => [name, { left: 285, right: 1325, y: 600 + i * 80, shift: 5 }]));
  const tuned = applyTargets.tune("Vision", sliders, applyOnce(sliders, 20));
  assert.deepStrictEqual(applyOnce(tuned, 20).map((r) => r.shown), [30, 32, 1448]);
});

test("a slider stuck at its minimum borrows the other sliders' shift", () => {
  const sliders = Object.fromEntries(VISION.map(([name], i) => [name, { left: 285, right: 1325, y: 600 + i * 80 }]));
  const tuned = applyTargets.tune("Vision", sliders, [{ name: "Epochs", target: 30, shown: 28 }, { name: "Batch Size", target: 32, shown: 16 }]);
  assert.strictEqual(tuned["Batch Size"].shift, tuned.Epochs.shift);
});

test("tune keeps a slider that already matched on target, and ignores nonsense", () => {
  const sliders = Object.fromEntries(VISION.map(([name], i) => [name, { left: 285, right: 1325, y: 600 + i * 80 }]));
  const tuned = applyTargets.tune("Vision", sliders, applyOnce(sliders, 0));
  assert.deepStrictEqual(applyOnce(tuned, 0).map((r) => r.shown), [30, 32, 1448]);
  const junk = applyTargets.tune("Vision", sliders, [{ name: "Epochs", target: 30, shown: "x" }, { name: "Nope", target: 1, shown: 2 }]);
  assert.deepStrictEqual(junk, sliders);
});

