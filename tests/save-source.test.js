const test = require("node:test");
const assert = require("node:assert");
const source = require("../save-source.js");

const slots = [
  { slot: 0, modified: "2026-12-10T20:16:00Z" },
  { slot: 1, modified: "2026-12-10T21:00:55Z" },
];

test("defaults to the most recently saved slot, but keeps the one you picked", () => {
  assert.strictEqual(source.pickSlot(slots, undefined), 1);
  assert.strictEqual(source.pickSlot(slots, 0), 0);
  assert.strictEqual(source.pickSlot(slots, 7), 1);
  assert.strictEqual(source.pickSlot([], undefined), null);
});

test("labels slots the way the game numbers them, with company and day", () => {
  assert.strictEqual(source.slotLabel({ slot: 1 }, { CompanyName: "SteveTech", CurrentDay: 2 }), "Slot 2 · SteveTech · Day 2");
  assert.strictEqual(source.slotLabel({ slot: 0 }, null), "Slot 1");
});

test("detects which slots were re-saved", () => {
  assert.deepStrictEqual(source.changedSlots(null, slots), [0, 1]);
  assert.deepStrictEqual(source.changedSlots(slots, slots), []);
  assert.deepStrictEqual(source.changedSlots(slots, [slots[0], { slot: 1, modified: "2026-12-10T21:05:00Z" }]), [1]);
});
