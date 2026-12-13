(function (root) {
  const ns = (root.AISS = root.AISS || {});
  const { escapeHtml, fmt } = root.AISS.render || require("./render.js");
  const { kpi } = root.AISS.renderPanels || require("./render-panels.js");
  const { PRECISION } = root.AISS.formulas || require("./game-formulas.js");
  const { PLANS } = root.AISS.servicePlanner || require("./service-planner.js");

  const ACTION_LABEL = { live: "Already live", deploy: "Deploy from your vault", train: "Train new" };
  const res = (cu, vramGb) => `${fmt(cu)} CU · ${fmt(vramGb, 1)} GB`;

  function controlsHtml(options) {
    const plans = PLANS.map((p) => `<label><input type="checkbox" name="plan" value="${p.type}"${options.plans.includes(p.type) ? " checked" : ""}> ${p.name}${p.minParamsB ? ` <span class="muted">${p.minParamsB}B+</span>` : ""}</label>`).join("");
    return `<form id="svc-form" class="svc-controls">
      <div class="svc-plans">${plans}</div>
      <label><input type="checkbox" name="share"${options.share ? " checked" : ""}> Share one model across plans <span class="muted">(the game only charges for it once)</span></label>
      <label>Keep free for training <input type="number" name="reserve" min="0" max="90" step="5" value="${options.reservePct}">%</label>
    </form>`;
  }

  function modelCell(row) {
    if (row.model) return `${escapeHtml(row.model.name)} <span class="muted">${fmt(row.paramsB, 1)}B</span>`;
    const arch = row.architecture ? ` with ${escapeHtml(row.architecture.name)}` : "";
    return `${fmt(row.paramsB)}B${arch}`;
  }

  function statusCell(row) {
    if (!row.fits) return `<span class="bad">Doesn't fit yet: needs +${res(row.short.cu, row.short.vramGb)}</span>`;
    const note = row.outdated
      ? `<br><span class="warn">Old architecture: retrain with ${escapeHtml(row.outdated.architecture.name)} for ~${fmt(row.outdated.ipGain, 1)}× IP</span>` : "";
    return `<span class="${row.action === "train" ? "warn" : "good"}">${ACTION_LABEL[row.action]}</span>${note}`;
  }

  function rowHtml(row) {
    const cost = row.fits ? ` · serves on ${res(row.cu, row.vramGb)}` : "";
    return `<li class="svc-row"><div><b>${escapeHtml(row.type)}</b> <span class="muted">· ${row.plans.map((p) => p.name).join(", ")}</span></div>
      <div class="small">${modelCell(row)} · ${escapeHtml(PRECISION[row.precision].label)}${cost}</div>
      <div class="small">${statusCell(row)}</div></li>`;
  }

  function planVerdictHtml(view) {
    const missing = view.rows.filter((r) => !r.fits);
    const saved = { cu: view.current.cu - view.used.cu, vramGb: view.current.vramGb - view.used.vramGb };
    const lines = [];
    if (missing.length) lines.push(`<p class="warn">${missing.map((r) => r.plans.map((p) => p.name).join("/")).join(", ")} won't fit while keeping ${view.options.reservePct}% free for training. Add GPUs, lower the reserve, or turn on sharing.</p>`);
    if (view.current.cu > 0 && saved.cu > 1) lines.push(`<p class="good">This setup uses ${res(saved.cu, saved.vramGb)} less than your services use now.</p>`);
    if (!lines.length) lines.push(`<p class="good">Everything fits, with ${res(view.leftForTraining.cu, view.leftForTraining.vramGb)} left for training.</p>`);
    return lines.join("");
  }

  function servicesHtml(view) {
    if (!view) return `<div class="panel-box"><p>Load a save to plan your services.</p></div>`;
    return `<div class="kpis">${kpi("Services would use", res(view.used.cu, view.used.vramGb), `of ${res(view.hardware.cu, view.hardware.vramGb)}`)}${
      kpi("Left for training", res(view.leftForTraining.cu, view.leftForTraining.vramGb), view.current.cu > 0 ? `now: ${res(view.hardware.cu - view.current.cu, view.hardware.vramGb - view.current.vramGb)}` : "no services live yet")}</div>
      <div class="panel-box"><h3>Service planner</h3>
      <p class="small">Pick the plans you want live. Each plan needs a model at least its minimum size; a shared model is loaded once and serves every plan it's assigned to.
      New models use 4-bit: the cheapest VRAM to serve, so early plans pay for themselves.</p>
      ${controlsHtml(view.options)}${planVerdictHtml(view)}
      <ul class="svc-rows">${view.rows.map(rowHtml).join("")}</ul>
      <p class="small muted">Serving cost barely grows with subscribers: one copy of a model handles hundreds of people online at once. Sharing works because the game charges a shared model once; a future update could change that.</p></div>`;
  }

  ns.renderServices = { servicesHtml };
  if (typeof module !== "undefined") module.exports = ns.renderServices;
})(globalThis);
