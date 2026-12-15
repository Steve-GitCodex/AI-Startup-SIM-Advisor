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

test("depth, width and data tiers move to the set-by-hand checklist with their values", async () => {
  const inv = await loadInventory();
  const result = optimizer.recommend(inv, { type: "LLM", targetParamsB: 8.2 });
  const list = applyTargets.manualChecklist(result).join(" | ");
  for (const word of ["Depth", "Width", "Bronze", "Silver", "Gold"]) assert.ok(list.includes(word), word);
});

test("pointFor maps min, middle and max onto the calibrated track", () => {
  const cal = { left: 100, right: 500, y: 300 };
  const at = (value) => applyTargets.pointFor(cal, { name: "Depth", value, min: 0, max: 100 });
  assert.deepStrictEqual([at(0), at(50), at(100)], [{ x: 100, y: 300 }, { x: 300, y: 300 }, { x: 500, y: 300 }]);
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

test("the manual checklist names architecture, dataset and precision", async () => {
  const inv = await loadInventory();
  const result = optimizer.recommend(inv, { type: "LLM", targetParamsB: 8.2 });
  const list = applyTargets.manualChecklist(result).join(" | ");
  assert.match(list, /Architecture/);
  assert.match(list, /Dataset/);
  assert.match(list, /Deployment/);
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
