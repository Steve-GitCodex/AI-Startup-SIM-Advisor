const { BrowserWindow, ipcMain, screen } = require("electron");
const path = require("node:path");
const calibration = require("./calibration-store.js");
const { runApply, startHelper } = require("./clicker.js");
const { pointFor, sanitize, tune } = require("../apply-targets.js");

const { escapeHtml } = require("../render.js");

const GUIDE_MS = 5000;

const ADVISOR_ORIGIN = "http://localhost:47615/";
const END_ERRORS = {
  "outside-game": "That click was outside the game window.",
  reversed: "Click the LEFT end first, then the RIGHT end.",
  "too-short": "Those two clicks are too close together.",
  "not-level": "The two ends should be on the same height.",
};

function registerApplyBridge({ file, hideOverlay, showOverlay, getMode }) {
  let helper = null;
  let guide = null;
  let busy = false;
  const ensureHelper = () => (helper = helper && helper.isAlive() ? helper : startHelper());

  async function gameWindow() {
    const game = await ensureHelper().send({ cmd: "game" });
    return game.hwnd ? game : null;
  }

  function openGuide(rect) {
    const dip = screen.screenToDipRect(null, { x: rect[0], y: rect[1], width: rect[2] - rect[0], height: rect[3] - rect[1] });
    if (!guide || guide.isDestroyed()) {
      guide = new BrowserWindow({
        ...dip, frame: false, transparent: true, resizable: false, skipTaskbar: true, focusable: false, hasShadow: false, show: false,
        alwaysOnTop: true, title: "Calibrate sliders",
        webPreferences: { preload: path.join(__dirname, "calibrate-preload.js"), contextIsolation: true, sandbox: true },
      });
      guide.setIgnoreMouseEvents(true);
      guide.setAlwaysOnTop(true, "screen-saver", 2);
      guide.loadFile(path.join(__dirname, "calibrate.html"));
    } else guide.setBounds(dip);
    return new Promise((resolve) => {
      const ready = () => { guide.showInactive(); resolve(dip); };
      if (guide.webContents.isLoading()) guide.webContents.once("did-finish-load", ready); else ready();
    });
  }

  const toLocal = (point, rect, dip) => {
    const d = screen.screenToDipPoint({ x: point.x, y: point.y });
    return { x: Math.round(d.x - dip.x), y: Math.round(d.y - dip.y) };
  };

  function closeGuide() {
    if (guide && !guide.isDestroyed()) guide.hide();
  }

  async function calibrate(type, targets) {
    const game = await gameWindow();
    if (!game) return { ok: false, reason: "game-not-running" };
    if (!targets.length) return { ok: false, reason: "nothing-to-apply" };
    await hideOverlay();
    const dip = await openGuide(game.rect);
    const show = (view) => guide.webContents.send("calibrate:show", view);
    const sliders = {};
    try {
      for (const t of targets) {
        let problem = "";
        for (;;) {
          const ends = [];
          for (const side of ["LEFT", "RIGHT"]) {
            show({ prompt: `Click the <b>${side}</b> end of the <b>${escapeHtml(t.name)}</b> slider`, hint: `${problem ? `${problem} ` : ""}${Object.keys(sliders).length + 1} of ${targets.length} · Esc cancels` });
            const p = await helper.send({ cmd: "waitClick" });
            if (p.error || p.cancelled) { closeGuide(); return { ok: false, reason: p.cancelled ? "cancelled" : "helper-error" }; }
            ends.push(p);
          }
          const bad = calibration.validateEnds(ends[0], ends[1], game.rect);
          if (!bad) { sliders[t.name] = { left: ends[0].x, right: ends[1].x, y: Math.round((ends[0].y + ends[1].y) / 2) }; break; }
          problem = END_ERRORS[bad];
        }
      }
      const store = calibration.record(calibration.load(file), type, game.rect, sliders);
      calibration.save(file, store);
      const marks = targets.map((t) => ({ ...toLocal(pointFor(sliders[t.name], t), game.rect, dip), label: t.name }));
      show({ prompt: "Calibrated. The lines show where Apply will click.", hint: "Check they sit on the right spots.", marks });
      setTimeout(closeGuide, GUIDE_MS);
      return { ok: true };
    } catch (err) {
      closeGuide();
      return { ok: false, reason: String(err.message || err) };
    } finally {
      await showOverlay();
    }
  }

  async function apply(type, targets) {
    const game = await gameWindow();
    if (!game) return { done: 0, aborted: true, reason: "game-not-running" };
    const sliders = calibration.lookup(calibration.load(file), type, game.rect);
    if (!sliders) return { done: 0, aborted: true, reason: "needs-calibration" };
    if (targets.some((t) => !sliders[t.name])) return { done: 0, aborted: true, reason: "needs-calibration" };
    const points = targets.map((t) => pointFor(sliders[t.name], t));
    return runApply({ helper, points, hideOverlay, showOverlay, rect: game.rect, mode: getMode() });
  }

  async function retune(type, readings) {
    const game = await gameWindow();
    if (!game) return { done: 0, aborted: true, reason: "game-not-running" };
    const store = calibration.load(file);
    const sliders = calibration.lookup(store, type, game.rect);
    if (!sliders) return { done: 0, aborted: true, reason: "needs-calibration" };
    calibration.save(file, calibration.record(store, type, game.rect, tune(type, sliders, readings)));
    return apply(type, sanitize(type, readings.map((r) => ({ name: r.name, value: r.target }))));
  }

  const cleanReadings = (type, list) => (Array.isArray(list) ? list : []).filter((r) => r && typeof r.name === "string")
    .map((r) => ({ name: r.name, target: Number(r.target), shown: Number(r.shown) }));

  const fromAdvisor = (e) => Boolean(e.senderFrame && e.senderFrame.url.startsWith(ADVISOR_ORIGIN));
  const exclusive = (fn, clean = sanitize) => async (e, type, list) => {
    if (!fromAdvisor(e) || typeof type !== "string") return { ok: false, aborted: true, reason: "refused" };
    if (busy) return { ok: false, aborted: true, reason: "busy" };
    busy = true;
    try { return await fn(type, clean(type, list)); } catch (err) { return { ok: false, aborted: true, reason: String(err.message || err) }; } finally { busy = false; }
  };

  ipcMain.handle("apply:run", exclusive(apply));
  ipcMain.handle("calibrate:start", exclusive(calibrate));
  ipcMain.handle("calibrate:tune", exclusive(retune, cleanReadings));
  ipcMain.handle("calibrate:state", async (e, type) => {
    if (!fromAdvisor(e) || busy) return { calibrated: false, reason: busy ? "busy" : "refused" };
    const game = await gameWindow();
    if (!game) return { calibrated: false, reason: "game-not-running" };
    return { calibrated: !calibration.isStale(calibration.load(file), type, game.rect) };
  });

  return { stop: () => helper && helper.stop(), isBusy: () => busy, fromAdvisor };
}

module.exports = { registerApplyBridge };
