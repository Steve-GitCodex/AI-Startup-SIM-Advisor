const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const saveReader = require("../save-reader.js");
const cooling = require("../cooling.js");
const optimizer = require("../optimizer.js");
const { loadInventory, near } = require("./helpers.js");

const loadFixture = async (name) => saveReader.extractInventory(await saveReader.decryptSave(new Uint8Array(fs.readFileSync(path.join(__dirname, "fixtures", name)))));

test("cooling stays at 100% when the game's last forecast matches full cooling", async () => {
  assert.deepStrictEqual(cooling.infer(await loadInventory()), { quality: 1, stabilityBonus: 0, inferred: false });
});

test("poor cooling is read back from the game's last forecast", async () => {
  const inv = await loadFixture("vision_no_cooling.dat");
  const c = cooling.infer(inv);
  assert.strictEqual(c.inferred, true);
  assert.strictEqual(c.quality, 0);
});

test("with the inferred cooling, the last Vision run's risks match the game", async () => {
  const inv = cooling.withInferred(await loadFixture("vision_no_cooling.dat"));
  const run = inv.lastRun;
  const game = run.projection;
  const arch = require("../architectures.js").byId(run.architecture);
  const settings = {
    architecture: arch,
    shape: { paramsB: game.ModelSizeB, depthPercent: run.depth, widthPercent: run.width },
    parameters: { ...run.parameters, Epochs: game.Epochs, "Batch Size": game.BatchSize, "Learning Rate": game.LearningRateFactor },
    hardware: { cu: game.AllocatedCu, vramGb: game.RequiredVramGb / game.VramPressure, gpuCount: 1 },
    data: { bronzeMb: game.BronzeMb, silverMb: game.SilverMb, goldMb: game.GoldMb },
  };
  const p = optimizer.evaluate(inv, { type: run.type }, settings);
  near(p.InstabilityRisk, game.InstabilityRisk, 1e-3);
  near(p.FailureChance, game.FailureChance, 1e-3);
});

test("a forecast left over from an earlier run with other settings is ignored", async () => {
  const inv = await loadFixture("vision_no_cooling.dat");
  const stale = { ...inv, lastRun: { ...inv.lastRun, parameters: { ...inv.lastRun.parameters, Epochs: inv.lastRun.projection.Epochs + 10 } } };
  assert.deepStrictEqual(cooling.infer(stale), { quality: 1, stabilityBonus: 0, inferred: false });
});

test("a forecast left over from another model type with the same epochs is ignored", async () => {
  const inv = await loadFixture("llm_stale_imagegen_forecast.dat");
  assert.deepStrictEqual(cooling.infer(inv), { quality: 1, stabilityBonus: 0, inferred: false });
});
