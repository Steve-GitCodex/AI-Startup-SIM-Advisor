const test = require("node:test");
const assert = require("node:assert");
const optimizer = require("../optimizer.js");
const { loadInventory } = require("./helpers.js");

test("recommends feasible LLM 8B that beats the last run's own settings", async () => {
  const inv = await loadInventory();
  const result = optimizer.recommend(inv, { type: "LLM", targetParamsB: 8.2 });
  assert.strictEqual(result.feasible, true);
  assert.ok(result.projection.FailureChance <= 0.05);
  const lastRun = optimizer.evaluate(inv, { type: "LLM", targetParamsB: 8.2 }, {
    epochs: 10, batchSize: 32, learningRate: 0.001, parameters: inv.lastRun.parameters,
  });
  assert.ok(optimizer.score(result.projection) >= optimizer.score(lastRun));
  assert.strictEqual(result.alternatives.length, 3);
});

test("infeasible giant model", async () => {
  const inv = await loadInventory();
  const result = optimizer.recommend(inv, { type: "LLM", targetParamsB: 500 });
  assert.strictEqual(result.feasible, false);
  assert.ok(result.projection);
  assert.strictEqual(result.projection.HasEnoughVram, false);
});

test("respects maxFailure", async () => {
  const inv = await loadInventory();
  const result = optimizer.recommend(inv, { type: "Vision", targetParamsB: 12, maxFailure: 0.01 });
  if (result.feasible) {
    assert.ok(result.projection.FailureChance <= 0.01);
    for (const alt of result.alternatives) assert.ok(alt.projection.FailureChance <= 0.01);
  }
});

test("rejects unsupported types", async () => {
  const inv = await loadInventory();
  assert.throws(() => optimizer.recommend(inv, { type: "EdgeAI", targetParamsB: 1 }), /unsupported type/);
});

test("deployment precision scales IP only, and the result carries the depth/width to set", async () => {
  const inv = await loadInventory();
  const fp16 = optimizer.recommend(inv, { type: "Vision", targetParamsB: 12, precision: "Float16" });
  const fourBit = optimizer.recommend(inv, { type: "Vision", targetParamsB: 12, precision: "FourBit" });
  assert.deepStrictEqual(fourBit.settings, fp16.settings);
  assert.ok(Math.abs(fourBit.projection.TotalIpGain / fp16.projection.TotalIpGain - 0.7) < 1e-9);
  assert.strictEqual(fourBit.projection.RequiredVramGb, fp16.projection.RequiredVramGb);
  assert.ok(Math.abs(fp16.architecture.paramsB - 12) <= 0.6);
  assert.ok(fp16.architecture.depthBlocks >= 8 && fp16.architecture.widthDimension >= 512);
  assert.ok(fp16.serving.vramGb > fourBit.serving.vramGb);
});
test("auto precision picks the highest-IP option whose deployment VRAM fits what's free", async () => {
  const inv = await loadInventory();
  const roomy = optimizer.recommend({ ...inv, totalVramGb: 500 }, { type: "LLM", targetParamsB: 30, precision: "Auto" });
  assert.strictEqual(roomy.precision, "Float16");
  const tight = optimizer.recommend({ ...inv, totalVramGb: 80 }, { type: "LLM", targetParamsB: 30, precision: "Auto" });
  assert.strictEqual(tight.precision, "EightBit");
  assert.deepStrictEqual(tight.precisionOptions.map((o) => [o.precision, o.fits]), [["Float16", false], ["EightBit", true], ["FourBit", true]]);
  const ips = tight.precisionOptions.map((o) => o.ipGain);
  assert.ok(Math.abs(ips[1] / ips[0] - 0.88) < 1e-9 && Math.abs(ips[2] / ips[0] - 0.7) < 1e-9);
});