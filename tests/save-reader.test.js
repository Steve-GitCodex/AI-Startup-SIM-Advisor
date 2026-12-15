const test = require("node:test");
const assert = require("node:assert");
const saveReader = require("../save-reader.js");
const { fixtureBytes: fixture, near } = require("./helpers.js");

test("decrypts fixture", async () => {
  const save = await saveReader.decryptSave(fixture());
  near(save.WalletBalance, 720.568);
  assert.strictEqual(typeof save.CompanyName, "string");
});

test("rejects bad magic", async () => {
  const bytes = fixture();
  bytes[0] ^= 0xff;
  await assert.rejects(saveReader.decryptSave(bytes), (e) => e.name === "SaveError" && e.code === "bad-magic");
});

test("rejects tampered ciphertext", async () => {
  const bytes = fixture();
  bytes[bytes.length - 1] ^= 0xff;
  await assert.rejects(saveReader.decryptSave(bytes), (e) => e.name === "SaveError" && e.code === "bad-tag");
});

test("extracts inventory", async () => {
  const inv = saveReader.extractInventory(await saveReader.decryptSave(fixture()));
  assert.strictEqual(inv.gpus.length, 21);
  assert.deepStrictEqual(inv.installed, { cu: 680, vramGb: 178 });
  near(inv.totalCu, 680 - 83.98);
  near(inv.totalVramGb, 178 - 51.0);
  assert.strictEqual(inv.maxSingleVramGb, 20);
  near(inv.datasets.vision.bronzeMb, 3.12);
  near(inv.datasets.vision.silverMb, 8.553);
  near(inv.datasets.vision.goldMb, 15.0);
  near(inv.datasets.speech.bronzeMb, 6.408);
  near(inv.datasets.speech.silverMb, 26.0);
  near(inv.datasets.speech.goldMb, 0);
  near(inv.datasets.text.bronzeMb, 5.812);
  near(inv.datasets.text.silverMb, 8.0);
  assert.strictEqual(inv.lastRun.type, "LLM");
  assert.strictEqual(inv.lastRun.parameters["Context Length"], 128000);
  assert.ok(inv.lastRun.projection.TotalIpGain > 0);
});

test("counts only GPUs installed in racks; spares are reported separately", () => {
  const board = (cu, vram) => ({ GpuPrefabId: "gpu", DisplayName: "g", ComputeUnits: cu, VramGb: vram });
  const save = { HardwareLayout: { LooseGpus: [
    { CarrierBoardSlotPath: "Rack/Bay_01/SLOT", BoardState: board(120, 20) },
    { CarrierBoardSlotPath: "", WorkbenchSlotPath: "Workbench_1", BoardState: board(200, 32) },
    { CarrierBoardSlotPath: "", BoardState: board(10, 8) },
  ] } };
  const inv = saveReader.extractInventory(save);
  assert.strictEqual(inv.gpus.length, 1);
  assert.strictEqual(inv.totalCu, 120);
  assert.strictEqual(inv.totalVramGb, 20);
  assert.strictEqual(inv.maxSingleVramGb, 20);
  assert.deepStrictEqual(inv.spareGpus, { count: 2, cu: 210, vramGb: 40 });
});

test("reads the lab's deployment precision", () => {
  assert.strictEqual(saveReader.extractInventory({ AiLab: { Quantization: 1 } }).lastRun.precision, "EightBit");
  assert.strictEqual(saveReader.extractInventory({}).lastRun.precision, "FourBit");
});
test("training budget is installed capacity minus what running services reserve", () => {
  const board = { GpuPrefabId: "gpu", DisplayName: "g", ComputeUnits: 1000, VramGb: 200 };
  const save = {
    HardwareLayout: { LooseGpus: [{ CarrierBoardSlotPath: "Rack/SLOT", BoardState: board }] },
    Services: [{ reservedCu: 300, reservedVramGb: 50 }, { reservedCu: 100.5, reservedVramGb: 10 }],
  };
  const inv = saveReader.extractInventory(save);
  assert.deepStrictEqual(inv.installed, { cu: 1000, vramGb: 200 });
  assert.deepStrictEqual(inv.reserved, { cu: 400.5, vramGb: 60 });
  assert.strictEqual(inv.totalCu, 599.5);
  assert.strictEqual(inv.totalVramGb, 140);
});
test("the AI Lab's Edge switch is read from the save", () => {
  assert.strictEqual(saveReader.extractInventory({ AiLab: { Edge: true } }).lastRun.edge, true);
  assert.strictEqual(saveReader.extractInventory({}).lastRun.edge, false);
});

test("2.1.0 saves: the coin's Running flag decides whether mining is active", () => {
  const mining = (running, earned) => saveReader.extractInventory({
    MiningCoinId: "RVN", DailyMinedCoinValue: earned,
    MiningCoinStates: [{ CoinId: "RVN", AllocatedComputeUnits: 100, ...(running === undefined ? {} : { Running: running }) }],
  }).mining.active;
  assert.strictEqual(mining(false, 5), false);
  assert.strictEqual(mining(true, 0), true);
  assert.strictEqual(mining(undefined, 5), true);
  assert.strictEqual(mining(undefined, 0), false);
});
