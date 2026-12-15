const test = require("node:test");
const assert = require("node:assert");
const sizing = require("../model-sizing.js");
const formulas = require("../game-formulas.js");
const { near } = require("./helpers.js");

test("slider percent maps to the game's blocks and dimensions", () => {
  assert.strictEqual(sizing.depthBlocks(59.119407653808594), 116);
  assert.strictEqual(sizing.widthDimension(53.09671401977539), 4608);
  assert.strictEqual(sizing.depthBlocks(0), 8);
  assert.strictEqual(sizing.depthBlocks(100), 192);
  assert.strictEqual(sizing.widthDimension(0), 512);
  assert.strictEqual(sizing.widthDimension(100), 32768);
});

test("in-game 116 blocks x 4608 dims Vision model is about 30B", () => {
  near(sizing.paramsB("Vision", 59.119407653808594, 53.09671401977539), 30, 0.5);
});

test("balanced architecture hits the target size", () => {
  for (const [type, target] of [["Vision", 30], ["LLM", 12], ["Speech", 50]]) {
    const arch = sizing.balancedArchitecture(type, target);
    near(arch.paramsB, target, target * 0.02);
    assert.strictEqual(arch.depthBlocks, sizing.depthBlocks(arch.depthPercent));
  }
});

test("a requested size is never undershot", () => {
  for (const type of ["LLM", "Vision", "Speech", "ImageGen", "RL"]) {
    for (const target of [1, 3, 7, 13, 30, 70, 130]) {
      const arch = sizing.balancedArchitecture(type, target);
      assert.ok(arch.paramsB >= target && arch.paramsB <= target * 1.02, `${type} ${target}B gave ${arch.paramsB}B`);
    }
  }
});

test("deployment precision multipliers and serving cost", () => {
  assert.deepStrictEqual(Object.keys(formulas.PRECISION), ["FourBit", "EightBit", "Float16"]);
  assert.strictEqual(formulas.PRECISION.FourBit.ip, 0.7);
  assert.strictEqual(formulas.PRECISION.EightBit.ip, 0.88);
  assert.strictEqual(formulas.PRECISION.Float16.ip, 1);
  const serve = formulas.deploymentResources(30, "FourBit");
  near(serve.cu, 35, 0.5);
  near(serve.vramGb, 20.6, 0.1);
  near(formulas.deploymentResources(30, "Float16").vramGb, 82.3, 0.1);
});
