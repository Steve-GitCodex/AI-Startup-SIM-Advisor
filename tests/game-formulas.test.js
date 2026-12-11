const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const formulas = require("../game-formulas.js");
const rf = require("../resource-factor.js");
const calibration = require("../calibration.js");
const research = require("../research.js");
const { loadInventory } = require("./helpers.js");

const relClose = (actual, expected, tol, label) => {
  const err = Math.abs(expected) > 1e-4 ? Math.abs(actual - expected) / Math.abs(expected) : Math.abs(actual - expected);
  assert.ok(err <= tol, `${label}: ${actual} vs ${expected} (err ${err})`);
};

test("best LR table", () => {
  relClose(formulas.bestLearningRate(32, 100, 1, 0), 0.00085, 0.01, "bronze 32");
  relClose(formulas.bestLearningRate(32, 300, 1, 0), 0.000936, 0.01, "silver 32");
  relClose(formulas.bestLearningRate(32, 800, 1, 0), 0.00115, 0.01, "gold 32");
  relClose(formulas.bestLearningRate(128, 800, 1, 0), 0.0023, 0.01, "gold 128");
});

test("matches the game's own code on 60 emulated cases", () => {
  const cases = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "oracle-cases.json"), "utf8"));
  for (const [i, c] of cases.entries()) {
    const got = formulas.projectRaw(c.input);
    for (const [field, expected] of Object.entries(c.expected)) relClose(got[field], expected, 1e-3, `case ${i} ${field}`);
  }
});

test("zero data is safe", () => {
  const p = formulas.project({ bronzeMb: 0, silverMb: 0, goldMb: 0, epochs: 10, batchSize: 32, learningRate: 0.001, modelParamsB: 30, allocatedCu: 100, totalVramGb: 50 });
  for (const [k, v] of Object.entries(p)) if (typeof v === "number") assert.ok(Number.isFinite(v), `${k} = ${v}`);
  assert.strictEqual(p.HasEnoughData, false);
});

test("LLM context length 128000 hits the resource cap", () => {
  assert.strictEqual(rf.resourceFactor("LLM", { "Context Length": 128000, "Instruction Weight": 0.5, "Reasoning Bias": 30 }), 8);
  assert.ok(rf.resourceFactor("LLM", { "Context Length": 8192, "Instruction Weight": 0.5, "Reasoning Bias": 30 }) < 1);
});

test("calibration reproduces the game's projection for the last run within 5%", async () => {
  const inv = await loadInventory();
  const cal = calibration.fromLastRun(inv.lastRun, inv);
  const game = inv.lastRun.projection;
  const input = {
    bronzeMb: game.BronzeMb, silverMb: game.SilverMb, goldMb: game.GoldMb, epochs: game.Epochs, batchSize: game.BatchSize,
    learningRate: game.LearningRateFactor, modelParamsB: game.ModelSizeB, allocatedCu: game.AllocatedCu,
    gpuCount: calibration.gpusUsed(game.AllocatedCu, inv), interconnectEfficiency: require("../research.js").multiGpuEfficiency(inv.research),
    totalVramGb: game.RequiredVramGb / game.VramPressure, resourceFactor: rf.resourceFactor("LLM", inv.lastRun.parameters),
    ...formulas.tuningProfile("LLM"),
    optimizerEfficiency: 1.06 * cal.optimizerEfficiency, optimizerStability: 1.06 * cal.optimizerStability, domainType: formulas.DOMAIN_TYPES.LLM,
  };
  const mods = research.modifiers("LLM", inv.research, inv.lastRun.architecture);
  const calibrated = calibration.apply(research.applyResearch(formulas.projectRaw(input), mods, input.totalVramGb), cal, "LLM", input.totalVramGb);
  const got = { ...calibrated, TotalIpGain: calibrated.TotalIpGain * formulas.PRECISION[inv.lastRun.precision].ip };
  for (const f of ["InstabilityRisk", "OverfitRisk", "ConvergenceSpeed", "FailureChance", "QualityMultiplier", "TotalIpGain", "RequiredVramGb", "EstimatedSeconds"]) {
    relClose(got[f], game[f], 0.05, f);
  }
  relClose(cal.optimizerStability, 1, 0.01, "stability is fully explained by the LLM tuning profile");
  relClose(cal.optimizerEfficiency, 1, 0.01, "efficiency is fully explained by the LLM tuning profile");
});
