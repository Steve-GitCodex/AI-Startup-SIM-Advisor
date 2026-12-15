(function (root) {
  const ns = (root.AISS = root.AISS || {});
  const aiLab = root.AISS.aiLab || require("./ai-lab.js");
  const formulas = root.AISS.formulas || require("./game-formulas.js");

  const TIERS = [["Bronze", "bronzeMb"], ["Silver", "silverMb"], ["Gold", "goldMb"]];
  const clampTo = (value, min, max) => Math.min(max, Math.max(min, value));

  function target(name, value, min, max, cap = max) {
    return { name, value: clampTo(value, min, Math.max(min, Math.min(max, cap))), min, max };
  }

  function ranges(type) {
    return new Map(aiLab.sliders(type).map((s) => [s.name, { min: s.min, max: s.max }]));
  }

  function sanitize(type, list) {
    const known = ranges(type);
    return (Array.isArray(list) ? list : [])
      .filter((t) => t && known.has(t.name) && typeof t.value === "number" && Number.isFinite(t.value))
      .map((t) => ({ ...target(t.name, t.value, known.get(t.name).min, known.get(t.name).max) }));
  }

  function targets(result, type) {
    if (!result || !result.feasible) return [];
    const maxima = (result.limits && result.limits.maxima) || {};
    const params = result.settings.parameters;
    return aiLab.sliders(type).map((s) => target(s.name, params[s.name], s.min, s.max, maxima[s.name] ?? s.max));
  }

  const MAX_INSET = 0.2;
  const ROUND_DOWN_MARGIN = 0.45;
  const GAME_STEP = { "Batch Size": 16 };
  const insetOf = (calibration) => (Number.isFinite(calibration.inset) ? calibration.inset : 0);
  const shareOf = (value, min, max) => (max > min ? (value - min) / (max - min) : 0);

  function pointFor(calibration, t) {
    if (![t.value, t.min, t.max, calibration.left, calibration.right, calibration.y].every(Number.isFinite)) return null;
    const inset = insetOf(calibration);
    const aim = t.value >= t.max ? t.max : t.value + ROUND_DOWN_MARGIN * (GAME_STEP[t.name] || 1);
    const share = inset + clampTo(shareOf(aim, t.min, t.max), 0, 1) * (1 - 2 * inset);
    return { x: Math.round(calibration.left + share * (calibration.right - calibration.left)), y: Math.round(calibration.y) };
  }

  function solveInset(calibration, range, target, shown) {
    if (shown <= range.min || shown >= range.max) return null;
    const old = insetOf(calibration);
    const clicked = old + clampTo(shareOf(target, range.min, range.max), 0, 1) * (1 - 2 * old);
    const landed = shareOf(shown, range.min, range.max);
    if (Math.abs(1 - 2 * landed) < 0.1) return null;
    const inset = (clicked - landed) / (1 - 2 * landed);
    return Math.abs(inset) < MAX_INSET ? inset : null;
  }

  function tune(type, sliders, readings) {
    const known = ranges(type);
    const usable = (Array.isArray(readings) ? readings : []).filter((r) => r && known.has(r.name) && sliders[r.name] && Number.isFinite(r.target) && Number.isFinite(r.shown) && r.target !== r.shown);
    const solved = new Map(usable.map((r) => [r.name, solveInset(sliders[r.name], known.get(r.name), r.target, r.shown)]).filter(([, v]) => v !== null));
    const average = solved.size ? [...solved.values()].reduce((a, b) => a + b, 0) / solved.size : null;
    const out = { ...sliders };
    for (const r of usable) {
      const inset = solved.has(r.name) ? solved.get(r.name) : average;
      if (inset !== null) out[r.name] = { ...sliders[r.name], inset: +inset.toFixed(5) };
    }
    return out;
  }


  ns.applyTargets = { targets, sanitize, pointFor, tune };
  if (typeof module !== "undefined") module.exports = ns.applyTargets;
})(globalThis);
