const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const saveReader = require("../save-reader.js");
const optimizer = require("../optimizer.js");
const cooling = require("../cooling.js");
const architectures = require("../architectures.js");
const labInputs = require("../lab-inputs.js");
const { near } = require("./helpers.js");

test("ImageGen 7B at 2048px matches the game's live forecast, research bonuses included", async () => {
  const bytes = new Uint8Array(fs.readFileSync(path.join(__dirname, "fixtures", "imagegen_7b_2048px.dat")));
  const inv = cooling.withInferred(saveReader.extractInventory(await saveReader.decryptSave(bytes)));
  const run = inv.lastRun;
  const request = { type: "ImageGen", availableCu: 3115, availableVramGb: 707 };
  const p = optimizer.evaluate(inv, request, {
    architecture: architectures.byId(run.architecture),
    shape: { paramsB: 7, depthPercent: run.depth, widthPercent: run.width },
    parameters: run.parameters,
    hardware: labInputs.trainingHardware(inv, request),
    data: labInputs.trainingData(inv, "ImageGen"),
  });
  near(p.TotalIpGain * 0.7, 1579, 1);
  near(p.RequiredVramGb, 21.4, 0.05);
});
