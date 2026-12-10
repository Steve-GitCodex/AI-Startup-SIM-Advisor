const test = require("node:test");
const assert = require("node:assert");
const types = require("../model-types.js");
const rf = require("../resource-factor.js");
const saveReader = require("../save-reader.js");
const optimizer = require("../optimizer.js");
const { near, loadInventory } = require("./helpers.js");

const datasetPack = (LegacyDomain, Stage, AmountMb, ProfileId = "x") => ({ LegacyDomain, Stage, AmountMb, ProfileId });

test("datasets are grouped by the game's dataset domain, not the profile prefix", () => {
  const inv = saveReader.extractInventory({ DatasetPacks: [datasetPack(1, 1, 40, "vision.general"), datasetPack(5, 1, 5, "vision.edge.general"), datasetPack(2, 0, 6, "audio.speech")] });
  assert.strictEqual(inv.datasets.vision.silverMb, 40);
  assert.strictEqual(inv.datasets.edge.silverMb, 5);
  assert.strictEqual(inv.datasets.speech.bronzeMb, 6);
});

test("Edge uses its own data plus all Vision data; ImageGen gets 60% of Vision", () => {
  const datasets = { vision: { bronzeMb: 10, silverMb: 40, goldMb: 20 }, edge: { bronzeMb: 0, silverMb: 5, goldMb: 0 } };
  assert.deepStrictEqual(types.usableData(datasets, "Edge"), { bronzeMb: 10, silverMb: 45, goldMb: 20 });
  const img = types.usableData(datasets, "ImageGen");
  near(img.silverMb, 24);
  near(img.goldMb, 12);
  assert.deepStrictEqual(types.usableData(datasets, "RL"), { bronzeMb: 0, silverMb: 0, goldMb: 0 });
});

test("resource factor for the four extra model types matches the game's code at defaults", () => {
  near(rf.resourceFactor("ImageGen", { "Base Resolution": 1024, "Style Weight": 7, "Artifact Reduction": 60 }), (0.9 + 0.22 * 6 / 29) * (0.9 + 0.18 * 0.6), 1e-6);
  near(rf.resourceFactor("Edge", { Quantization: 8, "Synapse Pruning": 30, "Memory Budget": 2 }), (1.08 - 0.36 / 3) * (0.82 + 0.36 * 1.5 / 7.5), 1e-6);
  near(rf.resourceFactor("RL", { "Training Steps": 100, "Reward Scale": 0.99, "Exploration Rate": 15 }), 1.1 * (0.9 + 0.2 * 0.15), 1e-6);
  near(rf.resourceFactor("Multimodal", { "Vision Encoder Dim": 1024, "Text Encoder Dim": 2048, "Cross-Alignment Focus": 1.5 }),
    (0.65 + 1.35 * ((512 / 3584 + 1536 / 3584) / 2)) * (0.9 + 0.22 * 1.4 / 4.9), 1e-6);
  assert.strictEqual(rf.resourceFactor("Edge", { Quantization: 64 }), 4);
});

test("every game model type can be planned", async () => {
  const inv = await loadInventory();
  for (const type of Object.keys(types.TYPES)) {
    const result = optimizer.recommend(inv, { type, targetParamsB: 5 });
    assert.ok(result.projection, type);
    assert.ok(result.architecture.depthBlocks >= 8, type);
  }
});
