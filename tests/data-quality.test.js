const test = require("node:test");
const assert = require("node:assert");
const dq = require("../data-quality.js");
const { near } = require("./helpers.js");

const datasets = {
  vision: { bronzeMb: 6.5, silverMb: 41.1, goldMb: 21 },
  speech: { bronzeMb: 0, silverMb: 0, goldMb: 0 },
  edge: { bronzeMb: 0, silverMb: 5, goldMb: 0 },
};

test("summarises each kind of data you own, skipping empty ones", () => {
  const rows = dq.summary(datasets);
  assert.deepStrictEqual(rows.map((r) => r.domain), ["vision", "edge"]);
  const v = rows[0];
  near(v.totalMb, 68.6);
  near(v.shares.goldMb, 21 / 68.6, 1e-9);
  near(v.strength, (6.5 * 100 + 41.1 * 300 + 21 * 800) / 68.6, 1e-6);
  near(v.strengthIfRefined, (47.6 * 300 + 21 * 800) / 68.6, 1e-6);
});

test("shows which data a model type trains on and at what efficiency", () => {
  const edge = dq.forModel(datasets, "Edge");
  assert.deepStrictEqual(edge.sources.map((s) => [s.domain, s.efficiency]), [["edge", 1], ["vision", 1]]);
  near(edge.usable.silverMb, 46.1);
  const img = dq.forModel(datasets, "ImageGen");
  assert.deepStrictEqual(img.sources.map((s) => [s.domain, s.efficiency, s.totalMb]), [["imagegen", 1, 0], ["vision", 0.6, 68.6]]);
  near(img.usable.goldMb, 12.6);
  assert.strictEqual(dq.forModel(datasets, "RL").usableMb, 0);
});

test("strength is rated against Gold's maximum", () => {
  assert.strictEqual(dq.rating(800), "Excellent");
  assert.strictEqual(dq.rating(450), "Good");
  assert.strictEqual(dq.rating(250), "Fair");
  assert.strictEqual(dq.rating(100), "Poor");
  assert.strictEqual(dq.rating(0), "No data");
});
