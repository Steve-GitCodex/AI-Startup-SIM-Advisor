(function (root) {
  const ns = (root.AISS = root.AISS || {});
  const render = root.AISS.render || require("./render.js");
  const architectures = root.AISS.architectures || require("./architectures.js");
  const modelTypes = root.AISS.modelTypes || require("./model-types.js");
  const formulas = root.AISS.formulas || require("./game-formulas.js");
  const nextSteps = root.AISS.nextSteps || require("./next-steps.js");
  const { escapeHtml, fmt, pct, gameClock, sizeLabel } = render;

  const dataMb = (d) => (d ? (d.bronzeMb || 0) + (d.silverMb || 0) + (d.goldMb || 0) : 0);
  const stat = (value, label) => `<div class="stat"><div class="v">${value}</div><div class="k">${escapeHtml(label)}</div></div>`;

  function haveHtml(inventory, result) {
    const researched = architectures.available(result.type, inventory.research).length;
    return `<section class="sec"><div class="sec-h">What you have</div><div class="have">
      ${stat(fmt(inventory.installed.cu), "CU")}${stat(fmt(inventory.installed.vramGb, 0), "GB VRAM")}
      ${stat(fmt(dataMb(result.data), 1), "MB data")}${stat(`${researched}/${architectures.forType(result.type).length}`, "archs")}
      ${stat(`$${fmt(inventory.cash)}`, "cash")}</div></section>`;
  }

  function chipText(request, result) {
    const type = modelTypes.get(request.type).label;
    const size = request.targetParamsB > 0 ? sizeLabel(request.targetParamsB) : "Auto";
    const precision = formulas.PRECISION[result.precision];
    return [type, size, precision ? precision.label.split(" / ")[0] : "Auto"].map(escapeHtml).join(" · ");
  }

  function gauge(label, value, share, limitShare, tone) {
    const tick = limitShare === null ? "" : `<span class="lim" style="left:${Math.min(100, limitShare * 100)}%"></span>`;
    return `<div class="gauge"><div class="top"><span class="k">${label}</span><span class="v ${tone}">${value}</span></div>
      <div class="bar"><i class="${tone || "accent"}" style="width:${Math.min(100, Math.max(2, share * 100))}%"></i>${tick}</div></div>`;
  }

  function gaugesHtml(result) {
    const p = result.projection;
    const overfitTone = p.OverfitRisk >= nextSteps.OVERFIT_RISKY ? "bad" : p.OverfitRisk >= nextSteps.OVERFIT_RISKY / 2 ? "warn" : "good";
    const failScale = result.maxFailure * 2;
    const failTone = p.FailureChance > result.maxFailure ? "bad" : p.FailureChance > result.maxFailure * 0.8 ? "warn" : "good";
    return `<div class="gauges">
      ${gauge("Overfit", pct(p.OverfitRisk), p.OverfitRisk, nextSteps.OVERFIT_RISKY, overfitTone)}
      ${gauge("Failure", pct(p.FailureChance), p.FailureChance / failScale, 0.5, failTone)}
      ${gauge("Time", gameClock(p.EstimatedSeconds), 0.5, null, "")}</div>`;
  }

  function verdictCard(request, result) {
    if (!result.feasible) {
      return `<div class="hero risk"><div><div class="t">Can't train this yet</div><div class="s">${escapeHtml(blockerText(request, result))}</div></div></div>`;
    }
    const risky = nextSteps.isRisky(result);
    const label = `${modelTypes.get(request.type).label} · ${sizeLabel(result.architecture.paramsB)}${result.edge ? " Edge" : ""}`;
    const title = risky ? `Will overfit at ${sizeLabel(result.architecture.paramsB)}` : `Ready to train · ${label}`;
    const sub = risky ? "Not enough data for this size. See Fix it below." : result.sizeAuto ? "Best size for your hardware and data" : "The size you picked";
    return `<div class="hero ${risky ? "risk" : "ok"}"><div><div class="t">${escapeHtml(title)}</div><div class="s">${escapeHtml(sub)}</div></div>
      <div class="ip">+${fmt(result.projection.TotalIpGain)}<small>expected IP</small></div></div>`;
  }

  function blockerText(request, result) {
    if (result.blocker === "edge-locked") return "Edge needs the Edge research first.";
    if (result.locked) return "Research an architecture for this model type first.";
    return "See Fix it below for what's blocking it.";
  }

  const compactRow = (r) => ({
    label: r.label.replace(/ data$/, ""),
    value: r.label === "Deployment" ? r.value.split(" / ")[0] : r.value.replace(/ (blocks|dims)$/, ""),
    note: r.note,
  });

  function settingsHtml(request, result) {
    const rows = render.labSettings(request.type, result).filter((r) => r.label !== "Dataset").map(compactRow);
    return `<div class="settings">${rows.map((r) => `<div class="row${r.label === "Architecture" ? " wide" : ""}"><span class="k">${escapeHtml(r.label)}</span><span class="v">${escapeHtml(r.value)}${r.note ? ` <span class="k">${escapeHtml(r.note.replace(/^slider /, ""))}</span>` : ""}</span></div>`).join("")}</div>`;
  }

  function tuneHtml(apply) {
    if (!apply.applied || !apply.applied.targets.length) return "";
    const rows = apply.applied.targets.map((t) => `<label class="tune-row"><span class="k">${escapeHtml(t.name)}</span><input type="number" step="any" data-tune="${escapeHtml(t.name)}" data-target="${t.value}" value="${t.value}"></label>`).join("");
    return `<details class="tune"><summary>Game shows a different number?</summary>
      <p class="k small">Type what the game shows for each slider, then press Fix. The advisor learns the offset and applies again.</p>
      ${rows}<button type="button" class="btn ghost" data-action="tune">Fix and apply again</button></details>`;
  }

  function applyHtml(result, apply) {
    if (!apply || !apply.available) return "";
    const ready = result.feasible && apply.calibrated;
    const why = !result.feasible ? "Nothing to apply yet." : apply.calibrated ? "Clicks each slider to the value above. You press Train." : escapeHtml(apply.message || "Calibrate once so Apply knows where the sliders are.");
    return `<div class="apply"><div class="apply-row">
        <button type="button" class="btn" data-action="apply"${ready ? "" : " disabled"}>Apply to AI Lab</button>
        <button type="button" class="btn ghost" data-action="calibrate"${result.feasible ? "" : " disabled"}>${apply.calibrated ? "Recalibrate" : "Calibrate"}</button></div>
      <p class="k small">${why}</p>
      ${apply.status ? `<p class="small ${apply.status.tone || ""}">${escapeHtml(apply.status.text)}</p>` : ""}${tuneHtml(apply)}</div>`;
  }

  function stepsHtml(result, findings, steps) {
    const risky = nextSteps.isRisky(result);
    const tips = risky ? findings.map((f) => ({ label: f.message, gain: f.severity === "blocker" ? "blocker" : "tip" })) : [];
    const paid = (steps || []).map((s) => ({ label: s.label, gain: `+${fmt(s.ipGain)} IP${s.cost ? ` · $${fmt(s.cost)}` : ""}` }));
    const items = [...tips, ...paid].slice(0, 4);
    const title = risky ? "Fix it" : "Do next";
    if (steps === null && !tips.length) return `<section class="sec"><div class="sec-h">${title}</div><p class="k">Working out your best next moves…</p></section>`;
    if (!items.length) return `<section class="sec"><div class="sec-h">${title}</div><p class="k">Nothing you can afford right now would beat this. This is close to the best you can train.</p></section>`;
    return `<section class="sec"><div class="sec-h">${title}</div><ol class="next">${items.map((s, i) =>
      `<li><span class="n">${i + 1}</span><span>${escapeHtml(s.label)}</span><span class="gain">${escapeHtml(s.gain)}</span></li>`).join("")}</ol></section>`;
  }

  function homeHtml({ inventory, request, result, findings = [], steps = null, apply = null }) {
    const model = `<section class="sec"><div class="sec-h">Next model <button type="button" class="chip edit" data-view="edit">${chipText(request, result)} ✎</button></div>
      ${verdictCard(request, result)}${result.feasible ? settingsHtml(request, result) + gaugesHtml(result) : ""}${applyHtml(result, apply)}</section>`;
    return haveHtml(inventory, result) + model + stepsHtml(result, findings, steps);
  }

  function statusOf(request, result) {
    if (!result.feasible) return { level: "bad", message: `Can't train ${modelTypes.get(request.type).label} yet` };
    const p = result.projection;
    const level = nextSteps.isRisky(result) || p.FailureChance > result.maxFailure ? "bad"
      : p.OverfitRisk >= nextSteps.OVERFIT_RISKY * 0.8 || p.FailureChance > result.maxFailure * 0.8 ? "warn" : "good";
    return {
      level, type: modelTypes.get(request.type).label, size: sizeLabel(result.architecture.paramsB),
      ip: `+${fmt(p.TotalIpGain)}`, overfit: pct(p.OverfitRisk), time: gameClock(p.EstimatedSeconds),
    };
  }

  function previewHtml(request, result) {
    return verdictCard(request, result) + (result.feasible ? gaugesHtml(result) : "");
  }

  ns.renderHome = { homeHtml, previewHtml, statusOf };
  if (typeof module !== "undefined") module.exports = ns.renderHome;
})(globalThis);
