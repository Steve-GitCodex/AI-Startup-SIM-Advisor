const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const saveReader = require("../save-reader.js");

const fixture = () => new Uint8Array(fs.readFileSync(path.join(__dirname, "fixtures", "save_0.dat")));
const near = (a, b, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b}`);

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
  assert.strictEqual(inv.totalVramGb, 178);
  assert.strictEqual(inv.totalCu, 680);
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
