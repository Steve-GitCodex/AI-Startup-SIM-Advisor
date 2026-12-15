const test = require("node:test");
const assert = require("node:assert");
const version = require("../version.js");
const overlayPackage = require("../overlay/package.json");

test("the advisor and overlay share one version number", () => {
  assert.match(version, /^\d+\.\d+\.\d+$/);
  assert.strictEqual(overlayPackage.version, version);
});
