const fs = require("node:fs");
const path = require("node:path");

const RECT_TOLERANCE_PX = 2;
const METHOD = "value-ends";

function load(file) {
  try {
    const raw = JSON.parse(fs.readFileSync(file, "utf8"));
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

function save(file, store) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(store, null, 2));
}

function record(store, type, rect, sliders) {
  return { ...store, [type]: { method: METHOD, rect: [...rect], sliders } };
}

const sameRect = (a, b) => Array.isArray(a) && a.length === 4 && a.every((v, i) => Math.abs(v - b[i]) <= RECT_TOLERANCE_PX);

function isStale(store, type, rect) {
  const entry = store && store[type];
  return !entry || entry.method !== METHOD || !sameRect(entry.rect, rect);
}

function lookup(store, type, rect) {
  return isStale(store, type, rect) ? null : store[type].sliders;
}

const MIN_TRACK_PX = 40;
const MAX_SLANT_PX = 12;

function validateEnds(left, right, rect) {
  const inside = (p) => p && Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= rect[0] && p.x <= rect[2] && p.y >= rect[1] && p.y <= rect[3];
  if (!inside(left) || !inside(right)) return "outside-game";
  if (right.x <= left.x) return "reversed";
  if (right.x - left.x < MIN_TRACK_PX) return "too-short";
  if (Math.abs(right.y - left.y) > MAX_SLANT_PX) return "not-level";
  return null;
}

module.exports = { load, save, record, lookup, isStale, validateEnds };
