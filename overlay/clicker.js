const path = require("node:path");
const { spawn } = require("node:child_process");

const DRIFT_PX = 40;
const RECT_TOLERANCE_PX = 2;
const DEFAULT_DELAY_MS = 60;
const FOCUS_SETTLE_MS = 150;
const FOCUS_TRIES = 4;
const SEND_TIMEOUT_MS = 5000;
const WAIT_CLICK_TIMEOUT_MS = 120000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const drifted = (a, b) => Math.abs(a.x - b.x) > DRIFT_PX || Math.abs(a.y - b.y) > DRIFT_PX;
const isPoint = (p) => p && !p.error && Number.isFinite(p.x) && Number.isFinite(p.y);
const sameRect = (a, b) => Array.isArray(a) && Array.isArray(b) && a.every((v, i) => Math.abs(v - b[i]) <= RECT_TOLERANCE_PX);

function startHelper() {
  const child = spawn("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(__dirname, "input-helper.ps1")], { windowsHide: true });
  const waiting = [];
  let buffer = "";
  let alive = true;
  let markReady;
  const ready = new Promise((r) => (markReady = r));
  const failAll = (error) => { while (waiting.length) waiting.shift().resolve({ error }); };
  child.stdout.on("data", (chunk) => {
    buffer += chunk;
    let i;
    while ((i = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, i).trim();
      buffer = buffer.slice(i + 1);
      let msg;
      try { msg = JSON.parse(line); } catch { continue; }
      if (msg.ready) markReady(true);
      else if (waiting.length) waiting.shift().resolve(msg);
    }
  });
  child.stdin.on("error", () => {});
  child.on("error", () => { alive = false; markReady(false); failAll("helper-failed"); });
  child.on("exit", () => { alive = false; markReady(false); failAll("helper-exited"); });

  return {
    isAlive: () => alive,
    async send(cmd) {
      const timeoutMs = cmd.cmd === "waitClick" ? WAIT_CLICK_TIMEOUT_MS : SEND_TIMEOUT_MS;
      const up = await Promise.race([ready, sleep(SEND_TIMEOUT_MS).then(() => false)]);
      if (!up || !alive) return { error: "helper-unavailable" };
      return new Promise((resolve) => {
        const entry = { resolve: (msg) => { clearTimeout(timer); resolve(msg); } };
        const timer = setTimeout(() => { child.kill(); }, timeoutMs);
        waiting.push(entry);
        child.stdin.write(`${JSON.stringify(cmd)}\n`);
      });
    },
    stop: () => child.kill(),
  };
}

async function press(helper, point, mode) {
  if (mode === "drag") return helper.send({ cmd: "drag", x1: point.x, y1: point.y, x2: point.x, y2: point.y });
  return helper.send({ cmd: "click", x: point.x, y: point.y });
}

async function ensureFocus(helper, delayMs) {
  let game = await helper.send({ cmd: "game" });
  for (let i = 0; !game.error && !game.foreground && i < FOCUS_TRIES; i++) {
    await helper.send({ cmd: "focusGame" });
    if (delayMs) await sleep(FOCUS_SETTLE_MS * (i + 1));
    game = await helper.send({ cmd: "game" });
  }
  return game;
}

async function runApply({ helper, points, hideOverlay, showOverlay, rect = null, mode = "click", delayMs = DEFAULT_DELAY_MS }) {
  if (!points.length || points.some((p) => !isPoint(p))) return { done: 0, aborted: true, reason: "nothing-to-apply" };
  const start = await helper.send({ cmd: "cursor" });
  if (!isPoint(start)) return { done: 0, aborted: true, reason: "helper-error" };
  await hideOverlay();
  let done = 0;
  let expected = start;
  let userTookOver = false;
  const stop = (reason) => ({ done, aborted: true, reason });
  try {
    for (const point of points) {
      const now = await helper.send({ cmd: "cursor" });
      if (!isPoint(now)) return stop("helper-error");
      if (drifted(now, expected)) { userTookOver = true; return stop("mouse-moved"); }
      const g = await ensureFocus(helper, delayMs);
      if (g.error) return stop("helper-error");
      if (!g.foreground) return stop("game-not-focused");
      if (rect && !sameRect(g.rect, rect)) return stop("window-moved");
      const r = await press(helper, point, mode);
      if (!r || r.error) return stop("helper-error");
      done++;
      expected = point;
      if (delayMs) await sleep(delayMs);
    }
    const last = await helper.send({ cmd: "cursor" });
    if (isPoint(last) && drifted(last, expected)) userTookOver = true;
    return { done, aborted: false };
  } finally {
    if (!userTookOver) await helper.send({ cmd: "setCursor", x: start.x, y: start.y }).catch(() => {});
    await showOverlay();
  }
}

module.exports = { runApply, startHelper };
