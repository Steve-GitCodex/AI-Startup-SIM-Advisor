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

test("pointFor shifts clicks inward by the slider's learned inset", () => {
  const cal = { left: 0, right: 1000, y: 5, inset: 0.02 };
  const at = (value) => applyTargets.pointFor(cal, { name: "Epochs", value, min: 0, max: 100 }).x;
  assert.strictEqual(at(0), 24);
  assert.strictEqual(at(50), 504);
  assert.strictEqual(at(100), 980);
});

test("tune learns the inset from what the game showed and then hits the target", () => {
  const sliders = { Epochs: { left: 224, right: 1262, y: 595 }, "Batch Size": { left: 224, right: 1262, y: 679 }, "Input Resolution": { left: 224, right: 1262, y: 762 } };
  const readings = [
    { name: "Epochs", target: 30, shown: 29 },
    { name: "Batch Size", target: 32, shown: 16 },
    { name: "Input Resolution", target: 1448, shown: 1423 },
  ];
  const tuned = applyTargets.tune("Vision", sliders, readings);
  assert.ok(tuned.Epochs.inset > 0.005 && tuned.Epochs.inset < 0.05);
  assert.ok(tuned["Input Resolution"].inset > 0.005 && tuned["Input Resolution"].inset < 0.05);
  assert.ok(tuned["Batch Size"].inset > 0.005, "a slider stuck at its minimum borrows the others' inset");
  const game = (cal, min, max, x) => min + (max - min) * (((x - cal.left) / (cal.right - cal.left) - 0.023) / 0.954);
  const x = applyTargets.pointFor(tuned["Input Resolution"], { name: "Input Resolution", value: 1448, min: 128, max: 4096 }).x;
  assert.ok(Math.abs(game(tuned["Input Resolution"], 128, 4096, x) - 1448) < 12);
});

test("tune leaves sliders alone when the game showed the target, and ignores nonsense", () => {
  const sliders = { Epochs: { left: 0, right: 1000, y: 5 } };
  assert.deepStrictEqual(applyTargets.tune("Vision", sliders, [{ name: "Epochs", target: 30, shown: 30 }]).Epochs, { left: 0, right: 1000, y: 5 });
  assert.deepStrictEqual(applyTargets.tune("Vision", sliders, [{ name: "Epochs", target: 30, shown: "x" }, { name: "Nope", target: 1, shown: 2 }]).Epochs, { left: 0, right: 1000, y: 5 });
});

test("pointFor aims a little past the value so a game that rounds down still lands on it", () => {
  const cal = { left: 0, right: 990, y: 5 };
  assert.strictEqual(applyTargets.pointFor(cal, { name: "Epochs", value: 30, min: 1, max: 100 }).x, Math.round(29.45 * 10));
  assert.strictEqual(applyTargets.pointFor(cal, { name: "Epochs", value: 100, min: 1, max: 100 }).x, 990);
  const batch = applyTargets.pointFor({ left: 0, right: 1008, y: 5 }, { name: "Batch Size", value: 32, min: 16, max: 1024 }).x;
  assert.strictEqual(batch, Math.round(16 + 0.45 * 16));
});
