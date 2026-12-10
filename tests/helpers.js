const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert");
const saveReader = require("../save-reader.js");

const fixtureBytes = () => new Uint8Array(fs.readFileSync(path.join(__dirname, "fixtures", "save_0.dat")));

async function loadInventory() {
  return saveReader.extractInventory(await saveReader.decryptSave(fixtureBytes()));
}

const near = (a, b, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b}`);

module.exports = { fixtureBytes, loadInventory, near };
