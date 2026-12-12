const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const formulas = require("../game-formulas.js");
const rf = require("../resource-factor.js");
const architectures = require("../architectures.js");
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

test("the full pipeline reproduces the game's forecast for the save's last run", async () => {
  const inv = await loadInventory();
  const run = inv.lastRun;
  const game = run.projection;
  const input = {
    ...formulas.tuningProfile(run.type), labSteps: true, domainType: formulas.DOMAIN_TYPES[run.type],
    bronzeMb: game.BronzeMb, silverMb: game.SilverMb, goldMb: game.GoldMb, epochs: game.Epochs, batchSize: game.BatchSize,
    learningRate: game.LearningRateFactor, modelParamsB: game.ModelSizeB, allocatedCu: game.AllocatedCu,
    totalVramGb: game.RequiredVramGb / game.VramPressure, resourceFactor: rf.resourceFactor(run.type, run.parameters),
    regularization: run.parameters.Regularization, validationSplit: run.parameters["Validation Split"],
  };
  const shape = architectures.shapeMultipliers(run.depth, run.width);
  const arch = architectures.withShape(architectures.byId(run.architecture) || architectures.NEUTRAL, shape);
  const designed = architectures.applyTo(formulas.projectRaw(input), arch, input.totalVramGb);
  const got = research.applyResearch(designed, research.modifiers(run.type, inv.research, run.architecture), input.totalVramGb);
  const ip = formulas.PRECISION[run.precision].ip;
  relClose(got.TotalIpGain * ip, game.TotalIpGain, 1e-3, "TotalIpGain");
  relClose(got.BaseIpGain * ip, game.BaseIpGain, 1e-3, "BaseIpGain");
  for (const f of ["InstabilityRisk", "OverfitRisk", "ConvergenceSpeed", "FailureChance", "FinalLossEstimate"]) relClose(got[f], game[f], 1e-3, f);
  relClose(got.RequiredVramGb, game.RequiredVramGb, 0.03, "RequiredVramGb");
});
