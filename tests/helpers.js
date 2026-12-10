const fs = require("node:fs");
const path = require("node:path");
const saveReader = require("../save-reader.js");

const fixtureBytes = () => new Uint8Array(fs.readFileSync(path.join(__dirname, "fixtures", "save_0.dat")));

async function loadInventory() {
  return saveReader.extractInventory(await saveReader.decryptSave(fixtureBytes()));
}

module.exports = { fixtureBytes, loadInventory };
