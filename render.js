(function (root) {
  const ns = (root.AISS = root.AISS || {});
  const load = (key, file) => root.AISS[key] || (typeof require !== "undefined" && require(file));
  const formulas = load("formulas", "./game-formulas.js");
  const modelTypes = load("modelTypes", "./model-types.js");
  const aiLab = load("aiLab", "./ai-lab.js");

  const UNITS = {
    "Input Resolution": "px (sq)", "Sample Window": " ms", "Instruction Weight": " β", "Base Resolution": "px",
    "Artifact Reduction": "%", Quantization: "-bit", "Synapse Pruning": "% cutoff", "Memory Budget": " GB",
    "Training Steps": "M steps", "Reward Scale": " γ", "Exploration Rate": "% chance", "Vision Encoder Dim": " d",
    "Text Encoder Dim": " d", "Cross-Alignment Focus": "x multiplier",
  };
  const CATALOG_NAMES = {
    Vision: ["Epochs", "Batch Size", "Input Resolution"], Speech: ["Epochs", "Sample Window", "Clarity Target"],
    LLM: ["Context Length", "Instruction Weight", "Reasoning Bias"], ImageGen: ["Base Resolution", "Style Weight", "Artifact Reduction"],
    RL: ["Training Steps", "Reward Scale", "Exploration Rate"],
    Multimodal: ["Vision Encoder Dim", "Text Encoder Dim", "Cross-Alignment Focus"],
  };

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

  function sliderText(type, name, value) {
    const p = aiLab.sliders(type).find((x) => x.name === name);
    return p && p.step < 1 ? fmt(value, Math.round(-Math.log10(p.step))) : smart(value);
  }

  const TIER_LABELS = { bronzeMb: "Bronze data", silverMb: "Silver data", goldMb: "Gold data" };

  function labSettings(type, result) {
    const s = result.settings;
    const a = result.architecture;
    const slider = (name) => ({ label: name, value: `${sliderText(type, name, s.parameters[name])}${UNITS[name] || ""}` });
    const typeRows = (CATALOG_NAMES[type] || []).map(slider);
    const d = result.data;
    const tiers = Object.entries(TIER_LABELS).filter(([t]) => d.available && d.available[t] > 0)
      .map(([t, label]) => ({ label, value: `${fmt(d.tierPct[t])}%`, note: `${fmt(d.available[t], 1)} MB` }));
    return [
      { label: "Architecture", value: s.architecture.id ? s.architecture.name : "None" },
      { label: "Depth", value: `${fmt(a.depthBlocks)} blocks`, note: `slider ${fmt(a.depthPercent, 1)}%` },
      { label: "Width", value: `${fmt(a.widthDimension)} dims`, note: `slider ${fmt(a.widthPercent, 1)}%` },
      ...typeRows,
      { label: "Dataset", value: d.profileId || "None" },
      ...tiers,
      { label: "Deployment", value: formulas.PRECISION[result.precision].label },
    ];
  }

  const tone = (v, good, bad) => (v <= good ? "good" : v >= bad ? "bad" : "warn");

  function forecast(result) {
    const p = result.projection;
    const hw = result.hardware;
    return [
      { label: "Model scale", value: sizeLabel(result.architecture.paramsB) },
      { label: "Required VRAM", value: `${fmt(p.RequiredVramGb, 1)} GB`, tone: p.HasEnoughVram ? "" : "bad", note: `of ${fmt(hw.vramGb, 1)} GB` },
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
    if (result.blocker === "edge-locked") return `<div class="verdict bad"><b>Edge isn't available for ${label}.</b> It needs the Edge research and works on Vision, Speech, LLM, Image Generation and RL.</div>`;
    if (result.locked) return `<div class="verdict bad"><b>${label} is locked.</b> Research an architecture for it first.</div>`;
    const size = request.targetParamsB > 0 ? `${sizeLabel(request.targetParamsB)} ` : "";
    if (!result.feasible) return `<div class="verdict bad"><b>You can't train a ${size}${label} yet.</b> See what's blocking it below.</div>`;
    const why = result.sizeAuto ? " Auto picked this size: it earns the most IP your hardware and data allow." : "";
    const edge = result.edge ? " (Edge)" : "";
    return `<div class="verdict good"><b>Ready to train: ${label}${edge}, ${sizeLabel(result.architecture.paramsB)}.</b>${why}</div>`;
  }

  function hardwareNote(result) {
    const hw = result.hardware;
    const from = hw.entered ? "the AI Lab's available compute you entered" : "estimated; type the AI Lab's Available Compute and VRAM under Advanced for exact numbers";
    return `<p class="muted small">Training hardware: ${fmt(hw.cu)} CU and ${fmt(hw.vramGb, 1)} GB on ${hw.gpuCount} GPU${hw.gpuCount === 1 ? "" : "s"}, ${fmt(hw.cuPct)}% of ${fmt(hw.available.cu)} CU available (${from}).</p>`;
  }


  function alternativesHtml(result) {
    if (!result.alternatives.length) return "";
    const rows = result.alternatives.map((a) => `<tr><td>${escapeHtml(a.settings.architecture.name)}</td><td>${sizeLabel(a.settings.shape.paramsB)}</td><td>+${fmt(a.projection.TotalIpGain)}</td><td>${gameClock(a.projection.EstimatedSeconds)}</td><td>${pct(a.projection.FailureChance)}</td></tr>`).join("");
    return `<details class="fold"><summary>Other options</summary><table class="data"><thead><tr><th>Architecture</th><th>Size</th><th>IP</th><th>Time</th><th>Failure</th></tr></thead><tbody>${rows}</tbody></table></details>`;
  }

  function findingsHtml(findings) {
    if (findings.length === 0) return `<h3>Next steps</h3><p class="good">Nothing to fix. This is close to the best your hardware and data allow.</p>`;
    const items = findings.map((f) => `<li><span class="tag ${f.severity === "blocker" ? "bad" : "warn"}">${f.severity === "blocker" ? "Blocker" : "Tip"}</span>${escapeHtml(f.message)}</li>`).join("");
    return `<h3>Next steps</h3><ol class="actions">${items}</ol>`;
  }

  function planHtml(request, result, inventory, findings) {
    if (!result.feasible) return `${verdictHtml(request, result)}<div class="panel-box">${findingsHtml(findings)}</div>${result.hardware ? hardwareNote(result) : ""}`;
    return `${verdictHtml(request, result)}<div class="columns">
        <div class="panel-box"><h3>Set in the AI Lab</h3><table class="kv">${rowsHtml(labSettings(request.type, result))}</table></div>
        <div class="panel-box"><h3>Forecast</h3><table class="kv">${rowsHtml(forecast(result))}</table></div>
      </div><div class="panel-box">${findingsHtml(findings)}</div>${alternativesHtml(result)}${hardwareNote(result)}`;
  }

  ns.render = { GAME_SECONDS_PER_SECOND, gameClock, labSettings, forecast, planHtml, findingsHtml, rowsHtml, escapeHtml, fmt, pct, smart, sizeLabel };
  if (typeof module !== "undefined") module.exports = ns.render;
})(globalThis);
