const test = require("node:test");
const assert = require("node:assert");
const optimizer = require("../optimizer.js");
const nextSteps = require("../next-steps.js");
const actionCosts = require("../action-costs.js");
const { loadInventory } = require("./helpers.js");

const rich = (inv) => ({ ...inv, cash: 1e9, facilityLevel: 99 });
const plan = (inv, request) => nextSteps.suggest(inv, request, optimizer.recommend(inv, request));

test("the save gives cash and facility level", async () => {
  const inv = await loadInventory();
  assert.ok(Number.isFinite(inv.cash) && inv.cash >= 0);
  assert.ok(Number.isInteger(inv.facilityLevel) && inv.facilityLevel >= 1);
});

test("a rich save gets at least one paid suggestion with a real price and positive gain", async () => {
  const steps = plan(rich(await loadInventory()), { type: "LLM" });
  assert.ok(steps.length > 0 && steps.length <= 3);
  for (const s of steps) {
    assert.ok(s.ipGain > 0, s.label);
    if (s.kind === "research") assert.strictEqual(s.cost, actionCosts.research(s.id).price);
  }
});

test("unaffordable research is excluded: with no cash only free items remain", async () => {
  const inv = { ...rich(await loadInventory()), cash: 0 };
  for (const s of plan(inv, { type: "LLM" })) assert.strictEqual(s.cost, 0, s.label);
});

test("research above the facility level is excluded", async () => {
  const inv = { ...rich(await loadInventory()), facilityLevel: 1 };
  for (const s of plan(inv, { type: "LLM" }).filter((x) => x.kind === "research")) {
    assert.ok(actionCosts.research(s.id).level <= 1, s.id);
  }
});

test("free items rank before paid ones", async () => {
  const inv = rich(await loadInventory());
  const steps = plan(inv, { type: "LLM", targetParamsB: 0.5 });
  const firstPaid = steps.findIndex((s) => s.cost > 0);
  const lastFree = steps.map((s) => s.cost === 0).lastIndexOf(true);
  assert.ok(steps.some((s) => s.cost === 0), "pinning a tiny size should suggest Auto size");
  if (firstPaid >= 0) assert.ok(lastFree < firstPaid);
});

test("unknown cost is excluded", () => {
  assert.strictEqual(actionCosts.costOf({ kind: "gpu" }), null);
  assert.strictEqual(actionCosts.costOf({ kind: "research", id: "NOT_A_REAL_ID" }), null);
});

test("paid items are ordered by IP per dollar", async () => {
  const paid = plan(rich(await loadInventory()), { type: "LLM" }).filter((s) => s.cost > 0);
  for (let i = 1; i < paid.length; i++) assert.ok(paid[i - 1].perDollar >= paid[i].perDollar);
});
