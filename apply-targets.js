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

  const ROUND_DOWN_MARGIN = 0.5;
  const MAX_SHIFT_SHARE = 0.15;
  const TIGHT_PX = 3;
  const shiftOf = (calibration) => (Number.isFinite(calibration.shift) ? calibration.shift : 0);
  const shareOf = (value, min, max) => (max > min ? (value - min) / (max - min) : 0);

  function pointFor(calibration, t) {
    if (![t.value, t.min, t.max, calibration.left, calibration.right, calibration.y].every(Number.isFinite)) return null;
    const aim = t.value >= t.max ? t.max : t.value + ROUND_DOWN_MARGIN;
    const share = clampTo(shareOf(aim, t.min, t.max), 0, 1);
    return { x: Math.round(calibration.left + shiftOf(calibration) + share * (calibration.right - calibration.left)), y: Math.round(calibration.y) };
  }

  function shiftBounds(calibration, range, target, shown) {
    const clicked = pointFor(calibration, { value: target, min: range.min, max: range.max }).x;
    const width = calibration.right - calibration.left;
    const shiftAt = (value) => clicked - calibration.left - shareOf(value, range.min, range.max) * width;
    const limit = MAX_SHIFT_SHARE * width;
    const lo = shown >= range.max ? -limit : shiftAt(shown + 1);
    const hi = shown <= range.min ? limit : shiftAt(shown);
    return { lo: Math.max(-limit, lo), hi: Math.min(limit, hi), exact: shown > range.min && shown < range.max };
  }

  function narrowed(calibration, bounds) {
    const lo = Math.max(bounds.lo, calibration.shiftLo ?? -Infinity);
    const hi = Math.min(bounds.hi, calibration.shiftHi ?? Infinity);
    return lo <= hi ? { lo, hi } : { lo: bounds.lo, hi: bounds.hi };
  }

  function tune(type, sliders, readings) {
    const known = ranges(type);
    const usable = (Array.isArray(readings) ? readings : []).filter((r) => r && known.has(r.name) && sliders[r.name] && Number.isFinite(r.target) && Number.isFinite(r.shown));
    const out = { ...sliders };
    const loose = [];
    const middles = [];
    for (const r of usable) {
      const bounds = shiftBounds(sliders[r.name], known.get(r.name), r.target, r.shown);
      if (bounds.lo > bounds.hi) continue;
      const { lo, hi } = narrowed(sliders[r.name], bounds);
      const { inset, ...rest } = sliders[r.name];
      out[r.name] = { ...rest, shiftLo: +lo.toFixed(2), shiftHi: +hi.toFixed(2), shift: +((lo + hi) / 2).toFixed(2) };
      if (bounds.exact || Number.isFinite(sliders[r.name].shiftLo)) middles.push(out[r.name].shift); else loose.push(r.name);
    }
    const tight = usable.map((r) => out[r.name]).filter((c) => c.shiftHi - c.shiftLo <= TIGHT_PX).map((c) => c.shift);
    const pool = tight.length ? tight : middles;
    if (pool.length) {
      const average = pool.reduce((a, b) => a + b, 0) / pool.length;
      for (const r of usable) {
        const c = out[r.name];
        if (c.shiftHi - c.shiftLo > TIGHT_PX || loose.includes(r.name)) out[r.name] = { ...c, shift: +clampTo(average, c.shiftLo, c.shiftHi).toFixed(2) };
      }
    }
    return out;
  }

  ns.applyTargets = { targets, sanitize, pointFor, tune };
  if (typeof module !== "undefined") module.exports = ns.applyTargets;
})(globalThis);
