(function (root) {
  const ns = (root.AISS = root.AISS || {});
  const load = (key, file) => root.AISS[key] || (typeof require !== "undefined" && require(file));
  const formulas = load("formulas", "./game-formulas.js");
  const modelTypes = load("modelTypes", "./model-types.js");
  const architectures = load("architectures", "./architectures.js");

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

  function gameClock(seconds) {
    const s = Math.round(seconds);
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

  function inventoryHtml(inventory) {
    const hw = `${fmt(inventory.totalCu)} CU and ${fmt(inventory.totalVramGb)} GB VRAM free for training`
      + ` <span class="muted">(${inventory.gpus.length} GPUs installed · services use ${fmt(inventory.reserved.cu)} CU / ${fmt(inventory.reserved.vramGb)} GB)</span>`;
    const dataRows = Object.entries(inventory.datasets)
      .filter(([, d]) => d.bronzeMb + d.silverMb + d.goldMb > 0.001)
      .map(([domain, d]) => `<tr><th>${escapeHtml(modelTypes.DOMAIN_LABELS[domain])}</th><td>${fmt(d.bronzeMb, 1)}</td><td>${fmt(d.silverMb, 1)}</td><td>${fmt(d.goldMb, 1)}</td></tr>`)
      .join("");
    return `<h2>What you have</h2><p>${hw}</p>
      <table class="data"><thead><tr><th>Data (MB)</th><th>Bronze</th><th>Silver</th><th>Gold</th></tr></thead><tbody>${dataRows}</tbody></table>`;
  }

  function resultHtml(request, result, inventory) {
    const label = modelTypes.get(request.type).label;
    const heading = result.locked
      ? `<h2 class="bad">${escapeHtml(label)} is locked</h2><p class="muted">Research an architecture for this model type first (see “Model architecture” below).</p>`
      : result.feasible
      ? `<h2>Best setup: ${fmt(request.targetParamsB, 1).replace(/\.0$/, "")}B ${escapeHtml(label)}</h2>`
      : `<h2 class="bad">Can't train a ${fmt(request.targetParamsB, 1).replace(/\.0$/, "")}B ${escapeHtml(label)} safely yet</h2><p class="muted">Closest attempt below; the fixes are listed under “What to do next”.</p>`;
    const calibration = result.projection.calibrated
      ? "Tuned to your last run of this model type."
      : "Not tuned yet (no previous run of this type in your save), so the game may show somewhat different numbers.";
    const alts = result.alternatives.map((a) => `<tr><td>${a.settings.epochs}</td><td>${a.settings.batchSize}</td><td>+${fmt(a.projection.TotalIpGain)} IP</td><td>${gameClock(a.projection.EstimatedSeconds)}</td><td>${pct(a.projection.OverfitRisk)}</td><td>${pct(a.projection.FailureChance)}</td></tr>`).join("");
    return `${heading}<div class="columns">
        <div><h3>Set these in the AI Lab</h3><table class="kv">${rowsHtml(labSettings(request.type, result))}</table></div>
        <div><h3>The game's forecast should read</h3><table class="kv">${rowsHtml(forecast(result, inventory))}</table>
          <p class="muted small">${calibration}</p></div>
      </div>${architectureHtml(request.type, result, inventory)}${precisionHtml(result, inventory)}${alts ? `<details class="alts"><summary>Other good options</summary><table class="data"><thead><tr><th>Epochs</th><th>Batch</th><th>IP</th><th>Time</th><th>Overfit</th><th>Failure</th></tr></thead><tbody>${alts}</tbody></table></details>` : ""}`;
  }

  function architectureHtml(type, result, inventory) {
    const unlocked = new Set(inventory.research || []);
    const chosenId = result.architectureChoice && result.architectureChoice.id;
    const rows = architectures.forType(type).map((a) => {
      const status = unlocked.has(a.id) ? `<span class="good">researched</span>` : `<span class="muted">needs research</span>`;
      return `<tr${a.id === chosenId ? " class=\"chosen\"" : ""}><td>${escapeHtml(a.name)}</td><td>×${a.ip}</td><td>×${a.time}</td><td>×${a.vram}</td><td>${status}</td></tr>`;
    }).join("");
    const why = result.locked
      ? `You haven't researched any ${escapeHtml(modelTypes.get(type).label)} architecture yet, so the game won't let you train this type. Research one first.`
      : result.architectureAuto
        ? `Picked <b>${escapeHtml(result.architectureChoice.name)}</b>: the researched architecture that gives the most IP while staying within your VRAM and failure limit.`
        : `You chose <b>${escapeHtml(result.architectureChoice.name)}</b>. Pick “Auto” to let the advisor choose.`;
    return `<details class="alts"><summary>Model architecture: what it changes</summary>
      <p class="small">Each architecture multiplies the run's IP, training time and training VRAM. Higher-tier ones earn far more IP but
      usually take longer and need more VRAM. New ones are unlocked in Research.</p><p class="small">${why}</p>
      <table class="data"><thead><tr><th>Architecture</th><th>IP</th><th>Time</th><th>VRAM</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></details>`;
  }

  function precisionHtml(result, inventory) {
    const rows = result.precisionOptions.map((o) => {
      const p = formulas.PRECISION[o.precision];
      const chosen = o.precision === result.precision ? " class=\"chosen\"" : "";
      const fit = o.fits ? `<span class="good">fits</span>` : `<span class="bad">needs ${fmt(o.vramGb - inventory.totalVramGb)} GB more</span>`;
      return `<tr${chosen}><td>${escapeHtml(p.label)}</td><td>+${fmt(o.ipGain)} IP</td><td>${fmt(o.vramGb, 1)} GB</td><td>${fmt(o.cu)} CU</td><td>${fit}</td></tr>`;
    }).join("");
    const why = result.precisionAuto
      ? `Picked <b>${escapeHtml(formulas.PRECISION[result.precision].label)}</b>: the highest-IP option whose running cost fits your ${fmt(inventory.totalVramGb)} GB of free VRAM.`
      : `You chose <b>${escapeHtml(formulas.PRECISION[result.precision].label)}</b>. Pick “Auto” to let the advisor choose.`;
    return `<details class="alts" open><summary>Deployment precision: what it means</summary>
      <p class="small">Precision is how much detail the finished model keeps when it runs in your services. Lower precision (4-bit) compresses it, so it
      needs far less VRAM to serve customers, but the game pays out less IP for the training run. It does <b>not</b> change training VRAM, time or risk.</p>
      <p class="small">${why}</p>
      <table class="data"><thead><tr><th>Precision</th><th>IP from this run</th><th>VRAM to run it</th><th>CU to run it</th><th>Your free VRAM</th></tr></thead><tbody>${rows}</tbody></table></details>`;
  }

  function findingsHtml(findings) {
    if (findings.length === 0) return `<h2>What to do next</h2><p class="good">Nothing to fix. This is close to the best your hardware and data allow.</p>`;
    const items = findings.map((f) => `<li><span class="tag ${f.severity === "blocker" ? "bad" : "warn"}">${f.severity === "blocker" ? "Must fix" : "Optional"}</span>${escapeHtml(f.message)}</li>`).join("");
    return `<h2>What to do next</h2><ol class="actions">${items}</ol>`;
  }

  ns.render = { gameClock, labSettings, forecast, inventoryHtml, resultHtml, findingsHtml, escapeHtml };
  if (typeof module !== "undefined") module.exports = ns.render;
})(globalThis);
