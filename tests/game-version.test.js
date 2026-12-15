const test = require("node:test");
const assert = require("node:assert");
const gameVersion = require("../game-version.js");

test("the checked build shows no warning", () => {
  const r = gameVersion.check({ SaveBuildId: gameVersion.VERIFIED.build });
  assert.strictEqual(r.status, "verified");
  assert.strictEqual(gameVersion.warningHtml(r), "");
});

test("a newer game version warns that numbers may be wrong", () => {
  const html = gameVersion.warningHtml(gameVersion.check({ SaveBuildId: "2.0.92/abc" }));
  assert.match(html, /version 2\.0\.92, but the advisor was checked against 2\.0\.91/);
});

test("a hotfix with the same version number still warns", () => {
  assert.strictEqual(gameVersion.check({ SaveBuildId: "2.0.91/other" }).status, "rebuilt");
  assert.strictEqual(gameVersion.check({}).status, "unknown");
});
