const test = require("node:test");
const assert = require("node:assert");
const { createComputeClient } = require("../compute-client.js");
const compute = require("../compute.js");
const { loadInventory } = require("./helpers.js");

function fakeWorker() {
  const w = { posted: [], onmessage: null, postMessage: (m) => w.posted.push(m) };
  w.reply = (i, data) => w.onmessage({ data: { id: w.posted[i].id, ...data } });
  return w;
}

test("only the newest request's answer is delivered", async () => {
  const w = fakeWorker();
  const client = createComputeClient(w);
  const first = client.run("view", { a: 1 });
  const second = client.run("view", { a: 2 });
  w.reply(0, { ok: true, value: "old" });
  w.reply(1, { ok: true, value: "new" });
  assert.strictEqual(await second, "new");
  assert.strictEqual(await first, null);
});

test("steps and view requests don't cancel each other", async () => {
  const w = fakeWorker();
  const client = createComputeClient(w);
  const view = client.run("view", {});
  const steps = client.run("steps", {});
  w.reply(1, { ok: true, value: "s" });
  w.reply(0, { ok: true, value: "v" });
  assert.deepStrictEqual([await view, await steps], ["v", "s"]);
});

test("a worker error rejects", async () => {
  const w = fakeWorker();
  const client = createComputeClient(w);
  const p = client.run("view", {});
  w.reply(0, { ok: false, error: "boom" });
  await assert.rejects(p, /boom/);
});

test("compute.view returns the recommendation and its findings", async () => {
  const inventory = await loadInventory();
  const out = compute.view({ inventory, request: { type: "LLM" } });
  assert.strictEqual(out.result.feasible, true);
  assert.ok(Array.isArray(out.findings));
});

test("compute.steps returns at most three suggestions", async () => {
  const inventory = { ...(await loadInventory()), cash: 1e9, facilityLevel: 99 };
  const { result } = compute.view({ inventory, request: { type: "LLM" } });
  assert.ok(compute.steps({ inventory, request: { type: "LLM" }, result }).length <= 3);
});
