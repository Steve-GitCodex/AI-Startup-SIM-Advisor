(function (root) {
  const ns = (root.AISS = root.AISS || {});
  const { applyTargets, renderHome } = root.AISS;
  const api = root.overlayApi || null;

  const REASONS = {
    "game-not-running": "Start the game first.",
    "game-not-focused": "Couldn't bring the game to the front. Click the game once, then try again.",
    "needs-calibration": "The game window moved or this model type isn't calibrated. Press Calibrate.",
    "mouse-moved": "Stopped: you moved the mouse. Nothing else was changed.",
    "nothing-to-apply": "Nothing to apply.",
    busy: "Already running.",
    "window-moved": "Stopped: the game window moved. Press Calibrate again.",
    "helper-error": "Stopped: the input helper had a problem. Try again.",
    cancelled: "Calibration cancelled.",
    refused: "Refused: the request didn't come from the advisor page.",
  };

  const state = { calibrated: false, message: "", status: null, type: null, applied: null };

  function view() {
    return api ? { available: true, calibrated: state.calibrated, message: state.message, status: state.status, applied: state.applied } : null;
  }

  async function refreshCalibration(type) {
    if (!api) return;
    state.type = type;
    let r;
    try { r = await api.calibrationState(type); } catch { r = { calibrated: false }; }
    if (state.type !== type) return;
    state.calibrated = Boolean(r.calibrated);
    state.message = r.calibrated ? "" : REASONS[r.reason] || "Calibrate once so Apply knows where the sliders are.";
  }

  function readTuning() {
    return [...root.document.querySelectorAll("[data-tune]")].map((input) => ({ name: input.dataset.tune, target: Number(input.dataset.target), shown: Number(input.value) }));
  }

  async function send(action, type, targets) {
    if (action === "apply") return api.apply(type, targets);
    if (action === "tune") return api.tune(state.applied ? state.applied.type : type, readTuning());
    return api.calibrate(type, targets);
  }

  async function run(action, type, result, rerender) {
    const targets = applyTargets.targets(result, type);
    state.status = { text: action === "calibrate" ? "Follow the prompts at the top of the game screen." : "Applying… keep your hands off the mouse.", tone: "" };
    rerender();
    let r;
    try {
      r = await send(action, type, targets);
      if (action === "calibrate") await refreshCalibration(type);
    } catch (err) {
      r = { ok: false, aborted: true, reason: String((err && err.message) || err) };
    }
    const applying = action !== "calibrate";
    const ok = applying ? !r.aborted : r.ok;
    if (applying && ok && action === "apply") state.applied = { type, targets };
    if (action === "calibrate" && ok) state.applied = null;
    const doneText = applying ? `Set ${r.done} sliders. Check them, then press Train.` : "Calibrated. The blue lines show where Apply will click.";
    state.status = ok ? { text: doneText, tone: "good" } : { text: REASONS[r.reason] || `Stopped: ${r.reason}`, tone: "warn" };
    rerender();
  }

  function publish(request, result) {
    if (api) api.status(renderHome.statusOf(request, result));
  }

  function showStatusLine(hint) {
    const line = root.document && root.document.getElementById("statusline");
    if (!line || !hint) return;
    line.hidden = !hint.show;
    line.classList.toggle("on", Boolean(hint.gameRunning));
    root.document.getElementById("game-state").textContent = hint.gameRunning ? "Game running" : "Game not running";
  }

  if (api && api.onHint) api.onHint(showStatusLine);

  ns.uiOverlay = { available: Boolean(api), view, refreshCalibration, run, publish };
})(globalThis);
