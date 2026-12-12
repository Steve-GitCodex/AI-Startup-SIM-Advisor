const test = require("node:test");
const assert = require("node:assert");
const edge = require("../edge.js");

const helpers = require("./helpers.js");
const near = (a, b) => helpers.near(a, b, 1e-9);

test("Edge is an option on Vision, Speech, LLM, ImageGen and RL, not Multimodal", () => {
  for (const type of ["Vision", "Speech", "LLM", "ImageGen", "RL"]) assert.ok(edge.supports(type), type);
  assert.ok(!edge.supports("Multimodal"));
  assert.ok(!edge.supports("Edge"));
});

test("Edge needs the Edge unlock research", () => {
  assert.ok(!edge.isUnlocked([]));
  assert.ok(edge.isUnlocked(["METHOD_EDGE_HUMAN"]));
  assert.ok(!edge.canUse("Multimodal", ["METHOD_EDGE_HUMAN"]));
  assert.ok(edge.canUse("Vision", ["METHOD_EDGE_HUMAN"]));
});

test("Edge model size cap grows with distillation and ternary research", () => {
  assert.strictEqual(edge.paramCapB([]), 4);
  assert.strictEqual(edge.paramCapB(["PAPER_EDGE_DISTILLATION"]), 10);
  assert.strictEqual(edge.paramCapB(["PAPER_EDGE_DISTILLATION", "PAPER_EDGE_TERNARY_TRANSFORMER"]), 30);
});

test("Edge halves training VRAM and keeps 85% of IP before research", () => {
  const m = edge.trainingModifiers([]);
  near(m.ip, 0.85);
  near(m.time, 1);
  near(m.vram, 0.5);
  assert.strictEqual(m.failure, 0);
});

test("weight quantization beats nested transformers for kept IP", () => {
  near(edge.trainingModifiers(["PAPER_EDGE_NESTED_TRANSFORMER"]).ip, 0.92);
  near(edge.trainingModifiers(["PAPER_EDGE_NESTED_TRANSFORMER", "PAPER_EDGE_AWQ"]).ip, 0.95);
});

test("Edge research stacks on the Edge modifiers", () => {
  const m = edge.trainingModifiers(["PAPER_EDGE_QAT", "PAPER_QUANTIZATION"]);
  near(m.ip, 0.85 * 1.12);
  near(m.time, 1.08 * 0.9);
  near(m.vram, 0.5 * 0.75);
});

test("combining with the model type's research floors at 0.1 and clamps failure to ±0.5", () => {
  const c = edge.combine({ ip: 1.1, time: 0.2, vram: 0.15, failure: 0.4 }, { ip: 0.85, time: 0.3, vram: 0.5, failure: 0.3 });
  near(c.ip, 1.1 * 0.85);
  near(c.time, 0.1);
  near(c.vram, 0.1);
  near(c.failure, 0.5);
});
