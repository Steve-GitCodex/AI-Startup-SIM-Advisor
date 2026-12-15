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
  assert.deepStrictEqual([at(0), at(50), at(100)], [{ x: 101, y: 300 }, { x: 301, y: 300 }, { x: 500, y: 300 }]);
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

test("pointFor puts the minimum on the min position and the maximum on the max position, a quarter step past the value in between", () => {
  const cal = { left: 285, right: 1325, y: 600 };
  const at = (value) => applyTargets.pointFor(cal, { name: "Epochs", value, min: 1, max: 100 }).x;
  assert.strictEqual(at(1), Math.round(285 + 0.25 / 99 * 1040));
  assert.strictEqual(at(30), Math.round(285 + 29.25 / 99 * 1040));
  assert.strictEqual(at(100), 1325);
});

test("there is no tuning step any more", () => {
  assert.strictEqual(applyTargets.tune, undefined);
});

test("slider rows come from three button clicks: first row's − and +, last row's −", () => {
  const rows = applyTargets.rowsFromButtons({ x: 265, y: 641 }, { x: 1343, y: 641 }, { x: 265, y: 807 }, 3);
  assert.deepStrictEqual(rows.map((r) => r.y), [641, 724, 807]);
  for (const r of rows) assert.ok(Math.abs(r.left - 286.5) <= 1 && Math.abs(r.right - 1326) <= 1);
});

test("rowsFromButtons scales the button-to-track gap with the slider's size", () => {
  const [row] = applyTargets.rowsFromButtons({ x: 0, y: 0 }, { x: 2155, y: 0 }, { x: 0, y: 200 }, 3);
  assert.ok(Math.abs(row.left - 43) <= 1 && Math.abs(row.right - (2155 - 34)) <= 1);
});

test("the quarter-step aim uses each slider's own step, so fine sliders like Instruction Weight aren't pushed off", () => {
  const cal = { left: 0, right: 2400, y: 5 };
  const [weight] = applyTargets.sanitize("LLM", [{ name: "Instruction Weight", value: 1 }]);
  assert.strictEqual(weight.step, 0.1);
  assert.strictEqual(applyTargets.pointFor(cal, weight).x, Math.round((1.025 - 0.1) / 2.4 * 2400));
  const [reward] = applyTargets.sanitize("RL", [{ name: "Reward Scale", value: 0.9 }]);
  assert.strictEqual(applyTargets.pointFor({ left: 0, right: 490, y: 5 }, reward).x, Math.round((0.9025 - 0.5) / 0.49 * 490));
});

test("every model type's targets carry their slider step", async () => {
  const inv = await loadInventory();
  for (const type of Object.keys(aiLab.CATALOG)) {
    const targets = applyTargets.targets(optimizer.recommend(inv, { type }), type);
    for (const t of targets) assert.ok(t.step > 0, `${type} ${t.name}`);
  }
});
