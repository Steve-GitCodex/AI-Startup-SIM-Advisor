(function (root) {
  const ns = (root.AISS = root.AISS || {});
  const load = (key, file) => root.AISS[key] || (typeof require !== "undefined" && require(file));
  const formulas = load("formulas", "./game-formulas.js");
  const modelTypes = load("modelTypes", "./model-types.js");

  const UNITS = {
    "Input Resolution": "px (sq)", "Sample Window": " ms", "Instruction Weight": " β", "Base Resolution": "px",
    "Artifact Reduction": "%", Quantization: "-bit", "Synapse Pruning": "% cutoff", "Memory Budget": " GB",
    "Training Steps": "M steps", "Reward Scale": " γ", "Exploration Rate": "% chance", "Vision Encoder Dim": " d",
    "Text Encoder Dim": " d", "Cross-Alignment Focus": "x multiplier",
  };
  const HIDDEN_PARAMETERS = new Set(["Epochs", "Batch Size", "Learning Rate", "Regularization", "Validation Split"]);

  const fmt = (v, d = 0) => Number(v).toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d });
  const smart = (v) => (Math.abs(v) >= 100 ? String(Math.round(v)) : Math.abs(v) >= 1 ? fmt(v, 2).replace(/\.?0+$/, "") : String(+v.toPrecision(2)));
  const pct = (v) => `${fmt(v * 100)}%`;
  const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const pad = (n) => String(n).padStart(2, "0");

  const GAME_SECONDS_PER_SECOND = 120;

  function gameClock(seconds) {
    const s = Math.round(seconds * GAME_SECONDS_PER_SECOND);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    return h > 0 ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
  }

  function labSettings(type, result) {
    const s = result.settings;
    const a = result.architecture;
    const p = s.parameters;
    const typeRows = Object.entries(p)
      .filter(([name, v]) => !HIDDEN_PARAMETERS.has(name) && Number.isFinite(v))
      .map(([name, v]) => ({ label: name, value: `${smart(v)}${UNITS[name] || ""}` }));
    return [
      { label: "Model architecture", value: result.architectureChoice && result.architectureChoice.id ? result.architectureChoice.name : "—" },
      { label: "Architecture depth", value: `${a.depthBlocks} blocks` },
      { label: "Representation width", value: `${fmt(a.widthDimension)} dimensions` },
      { label: "Deployment precision", value: formulas.PRECISION[result.precision].label },
      { label: "Epochs", value: fmt(s.epochs) },
      { label: "Batch Size", value: `${fmt(s.batchSize)}${type === "Vision" ? " img/b" : ""}` },
      ...typeRows,
      { label: "Learning Rate", value: smart(s.learningRate) },
      { label: "Regularization", value: smart(p.Regularization ?? 0.15) },
      { label: "Validation Split", value: smart(p["Validation Split"] ?? 0.1) },
    ];
  }

  const tone = (v, good, bad) => (v <= good ? "good" : v >= bad ? "bad" : "warn");

  function forecast(result, inventory) {
    const p = result.projection;
    return [
      { label: "Model scale", value: `${fmt(result.architecture.paramsB, 1).replace(/\.0$/, "")}B` },
      { label: "Required VRAM", value: `${fmt(p.RequiredVramGb, 1)} GB`, tone: p.HasEnoughVram ? "" : "bad", note: `of ${fmt(inventory.totalVramGb)} GB free` },
      { label: "Estimated time", value: gameClock(p.EstimatedSeconds) },
      { label: "Expected IP", value: `+${fmt(p.TotalIpGain)} IP` },
      { label: "Convergence", value: pct(p.ConvergenceSpeed) },
      { label: "Overfit risk", value: pct(p.OverfitRisk), tone: tone(p.OverfitRisk, 0.15, 0.3) },
      { label: "Failure risk", value: pct(p.FailureChance), tone: tone(p.FailureChance, 0.03, 0.1) },
    ];
  }

  const rowsHtml = (rows) => rows.map((r) => `<tr><th>${escapeHtml(r.label)}</th><td class="${r.tone || ""}">${escapeHtml(r.value)}${r.note ? ` <span class="muted">${escapeHtml(r.note)}</span>` : ""}</td></tr>`).join("");

  const sizeLabel = (b) => `${fmt(b, 1).replace(/\.0$/, "")}B`;

  function verdictHtml(request, result) {
    const label = escapeHtml(modelTypes.get(request.type).label);
    if (result.locked) return `<div class="verdict bad"><b>${label} is locked.</b> Research an architecture for this model type first (see the Architecture tab).</div>`;
    if (!result.feasible) return `<div class="verdict bad"><b>Can't train a ${sizeLabel(request.targetParamsB)} ${label} safely yet.</b> Closest attempt shown; fixes are under “What to do next”.</div>`;
    return `<div class="verdict good"><b>Ready to train a ${sizeLabel(request.targetParamsB)} ${label}.</b> Copy the settings on the left into the AI Lab.</div>`;
  }

  function alternativesHtml(result) {
    if (!result.alternatives.length) return "";
    const rows = result.alternatives.map((a) => `<tr><td>${a.settings.epochs}</td><td>${a.settings.batchSize}</td><td>+${fmt(a.projection.TotalIpGain)} IP</td><td>${gameClock(a.projection.EstimatedSeconds)}</td><td>${pct(a.projection.OverfitRisk)}</td><td>${pct(a.projection.FailureChance)}</td></tr>`).join("");
    return `<details class="fold"><summary>Other good options</summary><table class="data"><thead><tr><th>Epochs</th><th>Batch</th><th>IP</th><th>Time</th><th>Overfit</th><th>Failure</th></tr></thead><tbody>${rows}</tbody></table></details>`;
  }

  function findingsHtml(findings) {
    if (findings.length === 0) return `<h3>What to do next</h3><p class="good">Nothing to fix. This is close to the best your hardware and data allow.</p>`;
    const items = findings.map((f) => `<li><span class="tag ${f.severity === "blocker" ? "bad" : "warn"}">${f.severity === "blocker" ? "Must fix" : "Optional"}</span>${escapeHtml(f.message)}</li>`).join("");
    return `<h3>What to do next</h3><ol class="actions">${items}</ol>`;
  }

  function gameCheckHtml(tunedToGame) {
    const status = tunedToGame
      ? `<p class="good small">Tuned to the forecast you entered. <button type="button" class="linkish" data-action="reset-forecast">Undo</button></p>` : "";
    return `${status}<details class="fold"${tunedToGame ? "" : " open"}><summary>Game shows different numbers?</summary>
      <p class="muted small">Type the game's Live Forecast for these exact settings and the advisor tunes itself to match.</p>
      <form id="forecast-form" class="forecast-form">
        <label>VRAM (GB)<input name="vram" type="number" step="0.1" min="0"></label>
        <label>Time<input name="time" placeholder="21:15:10"></label>
        <label>Expected IP<input name="ip" type="number" step="1" min="0"></label>
        <label>Failure %<input name="failure" type="number" step="1" min="0" max="100"></label>
        <button class="button" type="submit">Tune</button>
      </form></details>`;
  }

  function planHtml(request, result, inventory, findings) {
    if (result.locked) return `${verdictHtml(request, result)}<div class="panel-box">${findingsHtml(findings)}</div>`;
    const tunedToGame = Boolean(inventory.forecastCalibration && inventory.forecastCalibration[request.type]);
    const calibration = tunedToGame ? "" : result.projection.calibrated
      ? "Tuned to your last run of this model type."
      : "Not tuned yet (no previous run of this type in this playthrough), so the game may show somewhat different numbers.";
    return `${verdictHtml(request, result)}<div class="columns">
        <div class="panel-box"><h3>Set these in the AI Lab</h3><table class="kv">${rowsHtml(labSettings(request.type, result))}</table></div>
        <div class="panel-box"><h3>The game's forecast should read</h3><table class="kv">${rowsHtml(forecast(result, inventory))}</table>
          <p class="muted small">${calibration}</p>${gameCheckHtml(tunedToGame)}</div>
      </div><div class="panel-box">${findingsHtml(findings)}</div>${alternativesHtml(result)}`;
  }
  ns.render = { GAME_SECONDS_PER_SECOND, gameClock, labSettings, forecast, planHtml, findingsHtml, rowsHtml, escapeHtml, fmt, pct, smart, sizeLabel };
  if (typeof module !== "undefined") module.exports = ns.render;
})(globalThis);
