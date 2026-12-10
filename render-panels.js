(function (root) {
  const ns = (root.AISS = root.AISS || {});
  const load = (key, file) => root.AISS[key] || (typeof require !== "undefined" && require(file));
  const formulas = load("formulas", "./game-formulas.js");
  const modelTypes = load("modelTypes", "./model-types.js");
  const architectures = load("architectures", "./architectures.js");
  const dataQuality = load("dataQuality", "./data-quality.js");
  const { escapeHtml, fmt, pct } = load("render", "./render.js");

  const TIER_LABELS = { bronzeMb: "Bronze", silverMb: "Silver", goldMb: "Gold" };
  const RATING_TONE = { Excellent: "good", Good: "good", Fair: "warn", Poor: "bad", "No data": "bad" };

  function tierBar(tiers, totalMb) {
    if (totalMb <= 0) return `<div class="tierbar empty"></div>`;
    return `<div class="tierbar">${Object.entries(TIER_LABELS).map(([k, label]) => {
      const share = tiers[k] / totalMb;
      return share > 0 ? `<span class="tier ${k}" style="width:${(share * 100).toFixed(2)}%" title="${label}: ${fmt(tiers[k], 1)} MB">${share >= 0.12 ? label : ""}</span>` : "";
    }).join("")}</div>`;
  }

  const strengthCell = (value) => {
    const r = dataQuality.rating(value);
    return `<b class="${RATING_TONE[r]}">${r}</b> <span class="muted">${fmt(value)} / ${dataQuality.MAX_STRENGTH}</span>`;
  };

  function kpi(label, value, note = "", tone = "") {
    return `<div class="kpi"><span>${escapeHtml(label)}</span><b class="${tone}">${value}</b><small>${note}</small></div>`;
  }

  function summaryHtml(inventory, type) {
    const data = dataQuality.forModel(inventory.datasets, type);
    const rating = dataQuality.rating(data.strength);
    const researched = architectures.available(type, inventory.research).length;
    return kpi("Free compute", `${fmt(inventory.totalCu)} CU`, `${fmt(inventory.reserved.cu)} used by services`)
      + kpi("Free VRAM", `${fmt(inventory.totalVramGb)} GB`, `${fmt(inventory.reserved.vramGb)} used by services`)
      + kpi(`Data for ${modelTypes.get(type).label}`, `${fmt(data.usableMb, 1)} MB`, `quality: ${rating}`, RATING_TONE[rating])
      + kpi("Architectures researched", `${researched} / ${architectures.forType(type).length}`, "for this model type", researched ? "" : "bad");
  }

  function dataHtml(inventory, type) {
    const model = dataQuality.forModel(inventory.datasets, type);
    const sourceRows = model.sources.map((s) => `<tr><th>${escapeHtml(s.label)}${s.efficiency < 1 ? ` <span class="muted">counts ${pct(s.efficiency)}</span>` : ""}</th>
      <td>${tierBar(s.tiers, s.totalMb)}</td><td>${fmt(s.totalMb * s.efficiency, 1)} MB</td></tr>`).join("");
    const allRows = dataQuality.summary(inventory.datasets).map((d) => {
      const refine = d.tiers.bronzeMb > 0.05
        ? `${fmt(d.tiers.bronzeMb, 1)} MB → ${fmt(d.strengthIfRefined)}`
        : `<span class="muted">—</span>`;
      return `<tr><th>${escapeHtml(d.label)}</th><td>${tierBar(d.tiers, d.totalMb)}</td><td>${fmt(d.tiers.bronzeMb, 1)}</td><td>${fmt(d.tiers.silverMb, 1)}</td><td>${fmt(d.tiers.goldMb, 1)}</td><td>${strengthCell(d.strength)}</td><td>${refine}</td></tr>`;
    }).join("");
    return `<div class="panel-box"><h3>Data this ${escapeHtml(modelTypes.get(type).label)} trains on</h3>
        <p>${fmt(model.usableMb, 1)} MB usable · quality ${strengthCell(model.strength)}</p>
        <table class="data bars">${sourceRows}</table></div>
      <div class="panel-box"><h3>All your data</h3>
        <table class="data bars"><thead><tr><th>Kind</th><th>Mix</th><th>Bronze</th><th>Silver</th><th>Gold</th><th>Quality</th><th title="Quality after refining all Bronze to Silver">If refined</th></tr></thead><tbody>${allRows || `<tr><td colspan="7" class="muted">No data collected yet.</td></tr>`}</tbody></table></div>
      <details class="fold"><summary>What Bronze, Silver and Gold mean</summary><p class="small">Every MB of data has a grade. Bronze is raw data from jobs (strength 100),
        Silver is refined Bronze (300) and Gold is top quality (800). Quality is the average strength of the data a model trains on: higher quality means more IP
        and better models. The total amount (any grade) is what keeps overfit risk down. Image Generation also learns from Vision data at 60%; Edge AI uses all of it.</p></details>`;
  }

  function architectureHtml(type, result, inventory) {
    const unlocked = new Set(inventory.research || []);
    const chosenId = result.architectureChoice && result.architectureChoice.id;
    const rows = architectures.forType(type).map((a) => {
      const status = unlocked.has(a.id) ? `<span class="good">researched</span>` : `<span class="muted">needs research</span>`;
      return `<tr${a.id === chosenId ? " class=\"chosen\"" : ""}><td>${escapeHtml(a.name)}</td><td>×${a.ip}</td><td>×${a.time}</td><td>×${a.vram}</td><td>${status}</td></tr>`;
    }).join("");
    const why = result.locked
      ? `You haven't researched any ${escapeHtml(modelTypes.get(type).label)} architecture yet, so the game won't let you train this type.`
      : result.architectureAuto
        ? `Picked <b>${escapeHtml(result.architectureChoice.name)}</b>: the researched architecture that gives the most IP within your VRAM and failure limit.`
        : `You chose <b>${escapeHtml(result.architectureChoice.name)}</b>. Pick “Auto” to let the advisor choose.`;
    return `<div class="panel-box"><p class="small">Each architecture multiplies the run's IP, training time and training VRAM. Higher tiers earn far more IP but
      usually take longer and need more VRAM. New ones are unlocked in Research.</p><p>${why}</p>
      <table class="data"><thead><tr><th>Architecture</th><th>IP</th><th>Time</th><th>VRAM</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  function precisionHtml(result, inventory) {
    const rows = result.precisionOptions.map((o) => {
      const p = formulas.PRECISION[o.precision];
      const left = !o.fits ? `<span class="bad">needs ${fmt(-o.leftGb, 1)} GB more</span>`
        : `<span class="${o.keepsTraining ? "good" : "warn"}">${fmt(o.leftGb, 1)} GB${o.keepsTraining ? "" : " – too little to train again"}</span>`;
      return `<tr${o.precision === result.precision ? " class=\"chosen\"" : ""}><td>${escapeHtml(p.label)}</td><td>+${fmt(o.ipGain)} IP</td><td>${fmt(o.vramGb, 1)} GB</td><td>${fmt(o.cu)} CU</td><td>${left}</td></tr>`;
    }).join("");
    const why = result.precisionAuto
      ? `Picked <b>${escapeHtml(formulas.PRECISION[result.precision].label)}</b>: the highest-IP option that still leaves ${fmt(result.projection.RequiredVramGb, 1)} GB free, so you can keep training a model this size while this one serves customers. If you won't put it in a service, pick FP16 for the most IP.`
      : `You chose <b>${escapeHtml(formulas.PRECISION[result.precision].label)}</b>. Pick “Auto” to let the advisor choose.`;
    return `<div class="panel-box"><p class="small">Precision is how much detail the finished model keeps when it runs in your services. Lower precision (4-bit) compresses it,
      so it needs far less VRAM to serve customers, but the game pays out less IP for the training run. It does <b>not</b> change training VRAM, time or risk.</p>
      <p>${why}</p>
      <table class="data"><thead><tr><th>Precision</th><th>IP from this run</th><th>VRAM to run it</th><th>CU to run it</th><th>VRAM left while it serves</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  function hardwareHtml(inventory) {
    const byModel = new Map();
    for (const g of inventory.gpus) {
      const entry = byModel.get(g.name) || { count: 0, cu: 0, vramGb: 0 };
      byModel.set(g.name, { count: entry.count + 1, cu: entry.cu + g.cu, vramGb: entry.vramGb + g.vramGb });
    }
    const rows = [...byModel.entries()].sort((a, b) => b[1].cu - a[1].cu)
      .map(([name, e]) => `<tr><td>${escapeHtml(name)}</td><td>${e.count}</td><td>${fmt(e.cu)}</td><td>${fmt(e.vramGb)}</td></tr>`).join("");
    const spare = inventory.spareGpus.count
      ? `<p class="warn">${inventory.spareGpus.count} GPUs (${fmt(inventory.spareGpus.cu)} CU, ${fmt(inventory.spareGpus.vramGb)} GB) aren't installed in a rack.</p>` : "";
    return `<div class="panel-box"><p>Installed: <b>${fmt(inventory.installed.cu)} CU</b> and <b>${fmt(inventory.installed.vramGb)} GB VRAM</b>.
      Services reserve ${fmt(inventory.reserved.cu)} CU and ${fmt(inventory.reserved.vramGb)} GB, leaving <b>${fmt(inventory.totalCu)} CU / ${fmt(inventory.totalVramGb)} GB</b> for training.</p>${spare}
      <table class="data"><thead><tr><th>GPU</th><th>Count</th><th>CU</th><th>VRAM (GB)</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }

  ns.renderPanels = { summaryHtml, dataHtml, architectureHtml, precisionHtml, hardwareHtml, tierBar, kpi };
  if (typeof module !== "undefined") module.exports = ns.renderPanels;
})(globalThis);
