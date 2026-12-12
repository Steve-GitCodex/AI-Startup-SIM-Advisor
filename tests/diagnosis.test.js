const test = require("node:test");
const assert = require("node:assert");
const optimizer = require("../optimizer.js");
const diagnosis = require("../diagnosis.js");
const { loadInventory } = require("./helpers.js");

const diagnoseFor = (inv, request) => diagnosis.diagnose(inv, request, optimizer.recommend(inv, request));

test("giant model is blocked by VRAM with the shortfall", async () => {
  const inv = await loadInventory();
  const findings = diagnoseFor(inv, { type: "LLM", targetParamsB: 500 });
  const vram = findings.find((f) => f.kind === "vram" && f.severity === "blocker");
  assert.ok(vram, JSON.stringify(findings));
  assert.match(vram.message, /needs at least [\d.,]+ GB of VRAM/);
});

test("no data in the domain is a data blocker", async () => {
  const inv = await loadInventory();
  inv.packs = inv.packs.filter((p) => p.domain !== "text");
  const findings = diagnoseFor(inv, { type: "LLM", targetParamsB: 8.2 });
  assert.ok(findings.some((f) => f.kind === "data" && f.severity === "blocker"), JSON.stringify(findings));
});

test("feasible 8B LLM has no blockers", async () => {
  const inv = await loadInventory();
  const findings = diagnoseFor(inv, { type: "LLM", targetParamsB: 8.2 });
  assert.ok(!findings.some((f) => f.severity === "blocker"), JSON.stringify(findings));
});

test("every finding has a readable message", async () => {
  const inv = await loadInventory();
  for (const request of [{ type: "LLM", targetParamsB: 500 }, { type: "Speech", targetParamsB: 30 }, { type: "Vision", targetParamsB: 12 }]) {
    for (const f of diagnoseFor(inv, request)) {
      assert.ok(typeof f.message === "string" && f.message.length > 10);
      assert.ok(!/NaN|Infinity|undefined/.test(f.message), f.message);
    }
  }
});

test("spare GPUs not installed in a rack are called out", async () => {
  const inv = { ...(await loadInventory()), spareGpus: { count: 19, cu: 1445, vramGb: 392 } };
  const request = { type: "LLM", targetParamsB: 8.2 };
  const findings = diagnosis.diagnose(inv, request, optimizer.recommend(inv, request));
  const spare = findings.find((f) => f.kind === "spare-gpus");
  assert.ok(spare, "expected a spare-gpus finding");
  assert.match(spare.message, /19 GPUs/);
  assert.match(spare.message, /392 GB/);
});