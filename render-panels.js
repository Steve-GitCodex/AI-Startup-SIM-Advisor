(function (root) {
  const ns = (root.AISS = root.AISS || {});
  const load = (key, file) => root.AISS[key] || (typeof require !== "undefined" && require(file));
  const formulas = load("formulas", "./game-formulas.js");
  const modelTypes = load("modelTypes", "./model-types.js");
  const architectures = load("architectures", "./architectures.js");
  const dataQuality = load("dataQuality", "./data-quality.js");
  const aiLab = load("aiLab", "./ai-lab.js");
  const { escapeHtml, fmt, smart, pct } = load("render", "./render.js");

  const TIER_LABELS = { bronzeMb: "Bronze", silverMb: "Silver", goldMb: "Gold" };
  const RATING_TONE = { Excellent: "good", Good: "good", Fair: "warn", Poor: "bad", "No data": "bad" };
  const sum = (d) => d.bronzeMb + d.silverMb + d.goldMb;

  function tierBar(tiers, totalMb) {
    if (totalMb <= 0) return `<div class="tierbar empty"></div>`;
    return `<div class="tierbar">${Object.entries(TIER_LABELS).map(([k, label]) => {
      const share = tiers[k] / totalMb;
      return share > 0 ? `<span class="tier ${k}" style="width:${(share * 100).toFixed(2)}%" title="${label}: ${fmt(tiers[k], 1)} MB">${share >= 0.18 ? label : ""}</span>` : "";
    }).join("")}</div>`;
  }

  function quality(value) {
    const r = dataQuality.rating(value);
    return `<b class="${RATING_TONE[r]}">${r}</b>`;
  }

  function kpi(label, value, note = "", tone = "") {
    return `<div class="kpi"><span>${escapeHtml(label)}</span><b class="${tone}">${value}</b><small>${note}</small></div>`;
  }

  const chip = (label, value, tone = "") => `<span class="chip"><span>${escapeHtml(label)}</span><b class="${tone}">${value}</b></span>`;

  function summaryHtml(inventory, result) {
    const hw = result.hardware;
    const d = result.data;
    const researched = architectures.available(result.type, inventory.research).length;
    const chips = [
      hw ? chip("AI Lab", `${fmt(hw.cu)} CU · ${fmt(hw.vramGb, 0)} GB`) : "",
      d ? chip("Data", `${fmt(sum(d), 1)} MB`, sum(d) > 0 ? "" : "bad") : "",
      chip("Architectures", `${researched}/${architectures.forType(result.type).length}`, researched ? "" : "bad"),
    ];
    return chips.join("");
  }

  function usedDataHtml(type, d) {
    if (!d.available) return `<p class="muted">No ${escapeHtml(modelTypes.DOMAIN_LABELS[modelTypes.get(type).domain])} data collected yet.</p>`;
    const rows = Object.entries(TIER_LABELS).map(([t, label]) => `<tr><th>${label}</th><td>${fmt(d.available[t], 1)} MB</td><td>${fmt(d.tierPct[t])}%</td><td>${fmt(d[t], 1)} MB</td></tr>`).join("");
    return `<p><b>${escapeHtml(d.profileId)}</b> <span class="muted">(${dataSource(d)})</span> · quality ${quality(formulas.averagePotency(d.bronzeMb, d.silverMb, d.goldMb))}</p>
      <table class="data"><thead><tr><th>Grade</th><th>Have</th><th>Slider</th><th>Used</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  function dataSource(d) {
    if (d.fromLab) return "the dataset selected in your AI Lab";
    if (d.options.length < 2) return "your only compatible dataset";
    return d.labProfileId ? `select it in the AI Lab instead of ${escapeHtml(d.labProfileId)}` : "select it in the AI Lab";
  }

  function datasetChoicesHtml(result) {
    if (!result.byDataset || result.byDataset.length < 2) return "";
    const rows = result.byDataset.map((c) => `<tr><th>${escapeHtml(c.settings.data.profileId)}</th><td>${fmt(sum(c.settings.data.available), 1)} MB</td><td>+${fmt(c.projection.TotalIpGain)}</td><td>${pct(c.projection.FailureChance)}</td></tr>`).join("");
    return `<p class="small muted">The AI Lab trains on one dataset at a time. Best run on each:</p>
      <table class="data"><thead><tr><th>Dataset</th><th>Have</th><th>IP</th><th>Failure</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  function dataHtml(inventory, type, result) {
    const all = dataQuality.byProfile(inventory.packs).map((d) => `<tr><th>${escapeHtml(d.profileId)}</th><td>${tierBar(d.tiers, d.totalMb)}</td><td>${fmt(d.totalMb, 1)} MB</td><td>${quality(d.strength)}</td></tr>`).join("");
    return `<div class="panel-box"><h3>Data for this run</h3>${usedDataHtml(type, result.data)}${datasetChoicesHtml(result)}</div>
      <div class="panel-box"><h3>All your data</h3>
        <table class="data bars"><thead><tr><th>Kind</th><th>Mix</th><th>Total</th><th>Quality</th></tr></thead><tbody>${all || `<tr><td colspan="4" class="muted">No data collected yet.</td></tr>`}</tbody></table></div>
      <details class="fold"><summary>How data grades work</summary><p class="small">Bronze is raw data (strength 100), Silver is refined (300) and Gold is the best (800).
        Quality is the average strength of the data a run uses; higher quality means more IP. More data of any grade lowers overfit risk.
        The Bronze, Silver and Gold sliders in the AI Lab set how much of each grade a run uses.</p></details>`;
  }

  function strengths(c, all) {
    const pick = (f) => all.reduce((x, y) => (f(y) < f(x) ? y : x));
    const tags = [];
    if (pick((x) => -x.projection.TotalIpGain) === c) tags.push("most IP");
    if (pick((x) => x.projection.EstimatedSeconds) === c) tags.push("fastest");
    if (pick((x) => x.projection.RequiredVramGb) === c) tags.push("lightest");
    if (pick((x) => x.projection.FailureChance) === c) tags.push("safest");
    return tags.join(", ");
  }

  function comparisonHtml(result) {
    const all = result.byArchitecture || [];
    if (all.length < 2) return "";
    const rows = all.map((c) => {
      const p = c.projection;
      return `<tr${c.settings.architecture.id === result.architectureChoice.id ? ' class="chosen"' : ""}><th>${escapeHtml(c.settings.architecture.name)}<br><span class="muted small">${strengths(c, all)}</span></th>
        <td>${fmt(c.settings.shape.paramsB, 1)}B</td><td>+${fmt(p.TotalIpGain)}</td><td>${fmt(p.EstimatedSeconds / 30, 1)} h</td><td>${fmt(p.RequiredVramGb, 1)} GB</td><td>${pct(p.FailureChance)}</td></tr>`;
    }).join("");
    return `<h3>Your architectures on this hardware and data</h3>
      <table class="data"><thead><tr><th>Architecture</th><th>Size</th><th>IP</th><th>Time</th><th>VRAM</th><th>Failure</th></tr></thead><tbody>${rows}</tbody></table>
      <p class="muted small">Each row is that architecture's own best settings. Newer isn't always better: a higher IP multiplier usually costs more time and VRAM, which forces a smaller model. Time is in-game hours.</p>`;
  }

  function architectureHtml(type, result, inventory) {
    const unlocked = new Set(inventory.research || []);
    const chosenId = result.architectureChoice && result.architectureChoice.id;
    const rows = architectures.forType(type).map((a) => {
      const status = unlocked.has(a.id) ? `<span class="good">Ready</span>` : `<span class="muted">Locked</span>`;
      return `<tr${a.id === chosenId ? " class=\"chosen\"" : ""}><td>${escapeHtml(a.name)}</td><td>×${a.ip}</td><td>×${a.time}</td><td>×${a.vram}</td><td>${status}</td></tr>`;
    }).join("");
    const why = result.locked
      ? `No ${escapeHtml(modelTypes.get(type).label)} architecture is researched yet, so this type can't be trained.`
      : !result.feasible ? "No architecture can train this model yet."
        : result.architectureAuto
          ? `<b>${escapeHtml(result.architectureChoice.name)}</b> gives the most IP within your VRAM and failure limit.`
          : `You picked <b>${escapeHtml(result.architectureChoice.name)}</b>.`;
    return `<div class="panel-box"><p>${why}</p>${result.feasible ? comparisonHtml(result) : ""}</div>
      <div class="panel-box"><h3>All architectures</h3>
      <table class="data"><thead><tr><th>Architecture</th><th>IP</th><th>Time</th><th>VRAM</th><th></th></tr></thead><tbody>${rows}</tbody></table>
      <p class="muted small">The game's multipliers on a run's IP, training time and training VRAM.</p></div>`;
  }

  function precisionWhy(result) {
    const label = escapeHtml(formulas.PRECISION[result.precision].label);
    if (result.notDeployed) return `<b>${label}</b>: this model won't serve customers, so serving VRAM never matters and full precision gives the most IP (43% more than 4-bit).`;
    if (result.precisionAuto) return `<b>${label}</b> gives the most IP per GB of serving VRAM. 8-bit gives 26% more IP but holds twice the VRAM, and FP16 gives 43% more for four times the VRAM, for as long as the model is deployed. If you're training this model only for IP and won't deploy it, choose "just for IP" instead.`;
    return `You picked <b>${label}</b>.`;
  }

  function precisionHtml(result) {
    if (!result.feasible) return `<div class="panel-box"><p class="muted">Pick a model that can train first.</p></div>`;
    const rows = result.precisionOptions.map((o) => {
      const p = formulas.PRECISION[o.precision];
      const left = !o.fits ? `<span class="bad">short ${fmt(-o.leftGb, 1)} GB</span>`
        : `<span class="${o.keepsTraining ? "good" : "warn"}">${fmt(o.leftGb, 1)} GB</span>`;
      return `<tr${o.precision === result.precision ? " class=\"chosen\"" : ""}><td>${escapeHtml(p.label)}</td><td>+${fmt(o.ipGain)}</td><td>${fmt(o.vramGb, 1)} GB</td><td>${fmt(o.ipGain / o.vramGb)}</td><td>${left}</td></tr>`;
    }).join("");
    return `<div class="panel-box"><p>${precisionWhy(result)}</p>
      <table class="data"><thead><tr><th>Precision</th><th>IP</th><th>Serving VRAM</th><th>IP per serving GB</th><th>VRAM left</th></tr></thead><tbody>${rows}</tbody></table>
      <p class="muted small">Precision is fixed when you train. It changes the run's IP (which is also what your company gains) and the VRAM the model holds for as long as it serves customers. It doesn't change training time, training VRAM or risk.</p></div>`;
  }

  function limitsHtml(type, limits) {
    if (!limits) return "";
    const capped = aiLab.sliders(type).filter((p) => limits.maxima[p.name] < p.max)
      .map((p) => `<li>${escapeHtml(p.name)} up to ${smart(limits.maxima[p.name])}</li>`).join("");
    return `<h3>AI Lab slider limits</h3><p class="small">On ${fmt(limits.hardwareVramGb)} GB of GPU VRAM the game caps depth at ${fmt(limits.depthMax)}% and width at ${fmt(limits.widthMax)}%.</p>
      ${capped ? `<ul class="small">${capped}</ul>` : `<p class="muted small">No other sliders are capped.</p>`}`;
  }

  function trainingHardwareLine(hw) {
    if (!hw) return "";
    const source = hw.entered ? "as you entered them" : "estimated from your GPUs minus services and mining; enter the AI Lab's own numbers under Advanced for exact results";
    return `<p>The AI Lab has <b>${fmt(hw.available.cu)} CU</b> and <b>${fmt(hw.available.vramGb, 0)} GB</b> available (${source}). Its compute slider is at <b>${fmt(hw.cuPct)}%</b>, so training gets ${fmt(hw.cu)} CU and about ${fmt(hw.vramGb, 0)} GB.</p>`;
  }

  function coolingHtml(cooling) {
    if (!cooling || cooling.quality >= 1) return "";
    return `<p class="warn">Cooling covers only <b>${pct(cooling.quality)}</b> of your GPUs' heat (from the game's last AI Lab forecast). Poor cooling lowers training stability, which raises instability and failure risk. Add cooling to bring it to 100%.</p>`;
  }

  function hardwareHtml(inventory, result) {
    const byModel = new Map();
    for (const g of inventory.gpus) {
      const entry = byModel.get(g.name) || { count: 0, cu: 0, vramGb: 0 };
      byModel.set(g.name, { count: entry.count + 1, cu: entry.cu + g.cu, vramGb: entry.vramGb + g.vramGb });
    }
    const rows = [...byModel.entries()].sort((a, b) => b[1].cu - a[1].cu)
      .map(([name, e]) => `<tr><td>${escapeHtml(name)}</td><td>${e.count}</td><td>${fmt(e.cu)}</td><td>${fmt(e.vramGb)}</td></tr>`).join("");
    const spare = inventory.spareGpus.count
      ? `<p class="warn">${inventory.spareGpus.count} GPU${inventory.spareGpus.count === 1 ? " isn't" : "s aren't"} mounted in a rack.</p>` : "";
    return `<div class="panel-box"><p>Installed <b>${fmt(inventory.installed.cu)} CU</b> and <b>${fmt(inventory.installed.vramGb)} GB</b>. Services reserve ${fmt(inventory.reserved.cu)} CU and ${fmt(inventory.reserved.vramGb)} GB.</p>${spare}${coolingHtml(inventory.cooling)}
      <table class="data"><thead><tr><th>GPU</th><th>Count</th><th>CU</th><th>GB</th></tr></thead><tbody>${rows || `<tr><td colspan="4" class="muted">No GPUs installed.</td></tr>`}</tbody></table>${trainingHardwareLine(result.hardware)}</div>
      <div class="panel-box">${limitsHtml(result.type, result.limits)}</div>`;
  }

  ns.renderPanels = { summaryHtml, dataHtml, architectureHtml, precisionHtml, hardwareHtml, tierBar, kpi };
  if (typeof module !== "undefined") module.exports = ns.renderPanels;
})(globalThis);
