(function (root) {
  const { saveReader, optimizer, diagnosis, formulas, resourceFactor } = root.AISS;
  const $ = (id) => document.getElementById(id);
  const fmt = (v, d = 0) => Number(v).toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d });
  const pct = (v) => `${fmt(v * 100, 1)}%`;
  const duration = (s) => (s >= 3600 ? `${fmt(s / 3600, 1)} h` : s >= 90 ? `${fmt(s / 60, 1)} min` : `${fmt(s)} s`);
  const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const tone = (v, good, bad) => (v <= good ? "good" : v >= bad ? "bad" : "warn");
  let inventory = null;

  const base64ToBytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

  async function loadBytes(bytes, label) {
    try {
      inventory = saveReader.extractInventory(await saveReader.decryptSave(bytes));
      $("save-status").textContent = label;
      renderInventory();
      $("request").hidden = false;
      $("assumptions").hidden = false;
      runRecommendation();
    } catch (err) {
      const reason = err.name === "SaveError" ? err.message : "Unexpected error reading the save.";
      $("save-status").innerHTML = `<span class="bad">Couldn't read save: ${escapeHtml(reason)}</span> Close the game's save screen and relaunch, or use “Change save…”.`;
    }
  }

  function stat(label, value, cls = "") {
    return `<div class="stat"><b class="${cls}">${value}</b><span>${label}</span></div>`;
  }

  function renderInventory() {
    const d = inventory.datasets;
    const tiers = (x) => `${fmt(x.bronzeMb, 1)} / ${fmt(x.silverMb, 1)} / ${fmt(x.goldMb, 1)}`;
    $("inventory").hidden = false;
    $("inventory").innerHTML = `<h2>What you have</h2><div class="grid">
      ${stat(inventory.spareGpus.count ? `GPUs installed (+${inventory.spareGpus.count} spare)` : "GPUs installed", inventory.gpus.length)}${stat(`Free compute (CU) · ${fmt(inventory.reserved.cu)} of ${fmt(inventory.installed.cu)} used by services`, fmt(inventory.totalCu))}${stat(`Free VRAM (GB) · ${fmt(inventory.reserved.vramGb)} of ${fmt(inventory.installed.vramGb)} used by services`, fmt(inventory.totalVramGb))}
      ${stat("Vision MB (B/S/G)", tiers(d.vision))}${stat("Speech MB (B/S/G)", tiers(d.speech))}${stat("Text MB (B/S/G)", tiers(d.text))}</div>`;
  }

  function settingsLine(type, s) {
    const grid = resourceFactor.SEARCH_GRID[type];
    const slider = grid ? ` · ${grid.name} <b>${fmt(s.parameters[grid.name])}</b>` : "";
    return `Epochs <b>${s.epochs}</b> · Batch <b>${s.batchSize}</b> · Learning rate <b>${s.learningRate.toPrecision(2)}</b>${slider}`;
  }

  function architectureLine(result) {
    const a = result.architecture;
    const precision = formulas.PRECISION[result.precision];
    const serving = `${fmt(result.serving.cu)} CU / ${fmt(result.serving.vramGb, 1)} GB VRAM`;
    return `<p>Architecture depth <b>${a.depthBlocks} blocks</b> · Representation width <b>${fmt(a.widthDimension)} dimensions</b> → <b>${fmt(a.paramsB, 1)}B</b>
      <span class="muted">(depth slider ≈ ${fmt(a.depthPercent)}%, width slider ≈ ${fmt(a.widthPercent)}%)</span><br>
      Deployment <b>${escapeHtml(precision.label)}</b> · IP ×${precision.ip} · serving the model needs ${serving}</p>`;
  }

  function renderResult(request, result) {
    const p = result.projection;
    const heading = result.feasible
      ? `<h2>Best setup for a ${fmt(request.targetParamsB, 1)}B ${request.type}</h2>`
      : `<h2 class="bad">No safe setup for a ${fmt(request.targetParamsB, 1)}B ${request.type} yet</h2><p class="muted">Closest attempt shown; see what's holding you back below.</p>`;
    const calibrationNote = p.calibrated
      ? `<p class="muted">Calibrated against your last ${escapeHtml(request.type)} run in this save.</p>`
      : `<p class="muted">Not calibrated (your last run was a different type) — absolute numbers may differ ~10–15% from the game.</p>`;
    const alts = result.alternatives.map((a) => `<li>${settingsLine(request.type, a.settings)} → IP ${fmt(a.projection.TotalIpGain)}, ${duration(a.projection.EstimatedSeconds)}</li>`).join("");
    $("result").hidden = false;
    $("result").innerHTML = `${heading}${architectureLine(result)}<p>${settingsLine(request.type, result.settings)}</p>
      <div class="grid">
        ${stat("IP gain", fmt(p.TotalIpGain))}${stat("Quality", fmt(p.QualityMultiplier, 3))}
        ${stat("Failure chance", pct(p.FailureChance), tone(p.FailureChance, 0.03, 0.1))}${stat("Overfit risk", pct(p.OverfitRisk), tone(p.OverfitRisk, 0.15, 0.3))}
        ${stat("Convergence", pct(p.ConvergenceSpeed))}${stat("Instability", pct(p.InstabilityRisk), tone(p.InstabilityRisk, 0.05, 0.15))}
        ${stat("Time", duration(p.EstimatedSeconds))}${stat("VRAM", `${fmt(p.RequiredVramGb)} / ${fmt(inventory.totalVramGb)} GB`, p.HasEnoughVram ? "" : "bad")}
      </div>${calibrationNote}${alts ? `<div class="alts"><b>Close alternatives</b><ul>${alts}</ul></div>` : ""}`;
  }

  function renderFindings(findings) {
    $("findings").hidden = false;
    $("findings").innerHTML = `<h2>What's holding you back</h2>` + (findings.length
      ? findings.map((f) => `<div class="finding"><span class="tag ${f.severity === "blocker" ? "bad" : "warn"}">${f.severity === "blocker" ? "Blocker" : "Improve"}</span>${escapeHtml(f.message)}</div>`).join("")
      : `<p class="good">Nothing major — this setup is close to the best your hardware and data allow.</p>`);
  }

  function runRecommendation() {
    const form = new FormData($("request"));
    inventory.cooling.quality = Number(form.get("cooling")) || 1;
    const request = { type: form.get("type"), precision: form.get("precision"), targetParamsB: Math.max(0.1, Number(form.get("size")) || 1), maxFailure: (Number(form.get("maxFailure")) || 5) / 100 };
    const result = optimizer.recommend(inventory, request);
    renderResult(request, result);
    renderFindings(diagnosis.diagnose(inventory, request, result));
  }

  function init() {
    $("assumptions").querySelector("ul").innerHTML = formulas.ASSUMPTIONS.concat([
      "Cooling isn't read from the save yet; set it in the form (1 = normal).",
    ]).map((a) => `<li>${escapeHtml(a)}</li>`).join("");
    $("request").addEventListener("submit", (e) => { e.preventDefault(); runRecommendation(); });
    $("request").addEventListener("change", () => inventory && runRecommendation());
    $("save-picker").addEventListener("change", async (e) => {
      const file = e.target.files[0];
      if (file) await loadBytes(new Uint8Array(await file.arrayBuffer()), `${file.name} · picked manually`);
    });
    const snap = root.AISS_SAVE;
    if (snap && snap.base64) {
      const when = new Date(snap.modified).toLocaleString();
      loadBytes(base64ToBytes(snap.base64), `${snap.path.split(/[\\/]/).pop()} · saved ${when}`);
    } else {
      $("save-status").textContent = "No save loaded. Open this page with “Open Advisor.cmd”, or use “Change save…” and pick your save_N.dat.";
    }
  }

  init();
})(globalThis);
