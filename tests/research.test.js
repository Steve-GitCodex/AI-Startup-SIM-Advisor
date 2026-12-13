const test = require("node:test");
const assert = require("node:assert");
const research = require("../research.js");

test("only unlocked research for the model type counts", () => {
  const m = research.modifiers("LLM", ["PAPER_TRANSFORMER", "METHOD_LANGUAGE_TOKENIZATION", "PAPER_SOUNDSTREAM"], "PAPER_TRANSFORMER");
  assert.ok(Math.abs(m.ip - 1.1) < 1e-9);
  assert.ok(Math.abs(m.time - 0.96) < 1e-9);
  assert.strictEqual(m.vram, 1);
});

test("architecture-specific methods only apply with their architecture", () => {
  assert.strictEqual(research.modifiers("LLM", ["METHOD_LANGUAGE_DYNAMIC_MASKING"], "PAPER_TRANSFORMER").ip, 1);
  assert.ok(Math.abs(research.modifiers("LLM", ["METHOD_LANGUAGE_DYNAMIC_MASKING"], "PAPER_BERT").ip - 1.04) < 1e-9);
});

test("vision methods change data collection, not training", () => {
  assert.deepStrictEqual(research.modifiers("Vision", ["METHOD_VISION_CONVOLUTION", "METHOD_VISION_NORMALIZATION", "METHOD_VISION_POOLING", "METHOD_VISION_CLASSIFIER"], "PAPER_ALEXNET"), research.NONE);
});

test("multi-GPU efficiency follows the highest NVLink research tier", () => {
  assert.strictEqual(research.multiGpuEfficiency([]), 0.8);
  assert.strictEqual(research.multiGpuEfficiency(["TECH_NVLINK_BASIC"]), 0.85);
  assert.strictEqual(research.multiGpuEfficiency(["tech_nvlink_pro"]), 0.9);
  assert.strictEqual(research.multiGpuEfficiency(["TECH_NVLINK_BASIC", "TECH_NVLINK_INFINIBAND"]), 0.95);
});

test("research multipliers are not held to the architecture clamps", () => {
  const p = { TotalIpGain: 100, BaseIpGain: 80, QualityMultiplier: 0.9, FinalLossEstimate: 0.08, EstimatedSeconds: 60, RequiredVramGb: 50, VramPressure: 0.5, FailureChance: 0.02 };
  const out = research.applyResearch(p, { ip: 1, time: 1, vram: 0.2, failure: 0 }, 100);
  assert.ok(Math.abs(out.RequiredVramGb - 10) < 1e-9);
});

test("research output uses the game's clamps for quality, loss and stability", () => {
  const p = { TotalIpGain: 100, BaseIpGain: 80, QualityMultiplier: 0.5, FinalLossEstimate: 0.6, EstimatedSeconds: 60, RequiredVramGb: 50, VramPressure: 0.5, FailureChance: 0.2, InstabilityRisk: 0.3, StabilityMargin: 0.7 };
  const out = research.applyResearch(p, { ip: 0.04, time: 1, vram: 1, failure: 0.4 }, 100);
  assert.strictEqual(out.QualityMultiplier, 0.1);
  assert.strictEqual(out.FinalLossEstimate, 1);
  assert.ok(Math.abs(out.InstabilityRisk - 0.7) < 1e-9);
  assert.ok(Math.abs(out.StabilityMargin - 0.3) < 1e-9);
  assert.ok(Math.abs(out.FailureChance - 0.6) < 1e-9);
});
