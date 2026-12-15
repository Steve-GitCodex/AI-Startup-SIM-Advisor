const test = require("node:test");
const assert = require("node:assert");
const { runApply } = require("../overlay/clicker.js");

function fakeHelper({ foreground = true, focusWorks = true, driftAfter = Infinity, driftPx = 50 } = {}) {
  const clicks = [];
  let front = foreground;
  let cursor = { x: 5, y: 5 };
  const helper = {
    clicks,
    async send(cmd) {
      if (cmd.cmd === "game") return { hwnd: 1, rect: [0, 0, 100, 100], foreground: front };
      if (cmd.cmd === "focusGame") { if (focusWorks) front = true; return { ok: focusWorks }; }
      if (cmd.cmd === "cursor") return { ...cursor };
      if (cmd.cmd === "setCursor") { cursor = { x: cmd.x, y: cmd.y }; return { ok: true }; }
      if (cmd.cmd === "click") {
        clicks.push([cmd.x, cmd.y]);
        cursor = clicks.length >= driftAfter ? { x: cmd.x + driftPx, y: cmd.y } : { x: cmd.x, y: cmd.y };
        return { ok: true };
      }
      return { error: "unknown" };
    },
  };
  return helper;
}

const POINTS = [{ x: 10, y: 20 }, { x: 30, y: 40 }, { x: 50, y: 60 }];
const overlay = () => {
  const calls = [];
  return { calls, hideOverlay: async () => calls.push("hide"), showOverlay: async () => calls.push("show") };
};

test("clicks every point in order", async () => {
  const helper = fakeHelper();
  const o = overlay();
  const r = await runApply({ helper, points: POINTS, delayMs: 0, ...o });
  assert.deepStrictEqual(helper.clicks, [[10, 20], [30, 40], [50, 60]]);
  assert.deepStrictEqual(r, { done: 3, aborted: false });
});

test("abort on cursor drift: the user moving the mouse stops the sequence", async () => {
  const helper = fakeHelper({ driftAfter: 2 });
  const r = await runApply({ helper, points: POINTS, delayMs: 0, ...overlay() });
  assert.deepStrictEqual(r, { done: 2, aborted: true, reason: "mouse-moved" });
  assert.strictEqual(helper.clicks.length, 2);
});

test("brings the game to the front after hiding the overlay", async () => {
  const helper = fakeHelper({ foreground: false });
  const r = await runApply({ helper, points: POINTS, delayMs: 0, ...overlay() });
  assert.deepStrictEqual(r, { done: 3, aborted: false });
});

test("refuses when the game cannot be brought to the front, and restores the overlay", async () => {
  const helper = fakeHelper({ foreground: false, focusWorks: false });
  const o = overlay();
  const r = await runApply({ helper, points: POINTS, delayMs: 0, ...o });
  assert.deepStrictEqual(r, { done: 0, aborted: true, reason: "game-not-focused" });
  assert.strictEqual(helper.clicks.length, 0);
  assert.deepStrictEqual(o.calls, ["hide", "show"]);
});

test("overlay is restored after an abort", async () => {
  const o = overlay();
  await runApply({ helper: fakeHelper({ driftAfter: 1 }), points: POINTS, delayMs: 0, ...o });
  assert.deepStrictEqual(o.calls, ["hide", "show"]);
});

test("an empty point list does nothing", async () => {
  const helper = fakeHelper();
  const r = await runApply({ helper, points: [], delayMs: 0, ...overlay() });
  assert.deepStrictEqual(r, { done: 0, aborted: true, reason: "nothing-to-apply" });
});

test("a helper error reply aborts instead of counting as success", async () => {
  const helper = fakeHelper();
  const base = helper.send;
  helper.send = async (cmd) => (cmd.cmd === "click" && helper.clicks.length === 1 ? (helper.clicks.push([cmd.x, cmd.y]), { error: "boom" }) : base(cmd));
  const r = await runApply({ helper, points: POINTS, delayMs: 0, ...overlay() });
  assert.deepStrictEqual(r, { done: 1, aborted: true, reason: "helper-error" });
});

test("an unreadable cursor aborts", async () => {
  const helper = fakeHelper();
  const base = helper.send;
  let reads = 0;
  helper.send = async (cmd) => (cmd.cmd === "cursor" && ++reads === 2 ? { error: "no cursor" } : base(cmd));
  const r = await runApply({ helper, points: POINTS, delayMs: 0, ...overlay() });
  assert.strictEqual(r.aborted, true);
  assert.strictEqual(r.reason, "helper-error");
});

test("a game window that moves during Apply stops it", async () => {
  const helper = fakeHelper();
  const base = helper.send;
  let games = 0;
  helper.send = async (cmd) => (cmd.cmd === "game" ? { hwnd: 1, rect: ++games > 2 ? [50, 0, 150, 100] : [0, 0, 100, 100], foreground: true } : base(cmd));
  const r = await runApply({ helper, points: POINTS, delayMs: 0, rect: [0, 0, 100, 100], ...overlay() });
  assert.strictEqual(r.reason, "window-moved");
});

test("a small hand jitter on the mouse does not stop the sequence", async () => {
  const helper = fakeHelper({ driftAfter: 1, driftPx: 12 });
  const r = await runApply({ helper, points: POINTS, delayMs: 0, ...overlay() });
  assert.deepStrictEqual(r, { done: 3, aborted: false });
});

test("moving the mouse after the last click still counts as done", async () => {
  const helper = fakeHelper({ driftAfter: 3 });
  const r = await runApply({ helper, points: POINTS, delayMs: 0, ...overlay() });
  assert.deepStrictEqual(r, { done: 3, aborted: false });
});
