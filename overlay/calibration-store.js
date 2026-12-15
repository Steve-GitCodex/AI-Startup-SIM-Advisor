const fs = require("node:fs");
const path = require("node:path");

const { sliders: slidersOf } = require("../ai-lab.js");

const RECT_TOLERANCE_PX = 2;
const METHOD = "buttons";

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

function record(store, rect, rows) {
  return { layout: { method: METHOD, rect: [...rect], rows } };
}

const sameRect = (a, b) => Array.isArray(a) && a.length === 4 && a.every((v, i) => Math.abs(v - b[i]) <= RECT_TOLERANCE_PX);

function isStale(store, type, rect) {
  const entry = store && store.layout;
  return !entry || entry.method !== METHOD || !Array.isArray(entry.rows) || !sameRect(entry.rect, rect);
}

function lookup(store, type, rect) {
  if (isStale(store, type, rect)) return null;
  const names = slidersOf(type).map((s) => s.name);
  if (names.length > store.layout.rows.length) return null;
  return Object.fromEntries(names.map((name, i) => [name, store.layout.rows[i]]));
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

const MIN_ROW_GAP_PX = 20;

function validateLast(minusFirst, minusLast, rect) {
  const inside = (p) => p && Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= rect[0] && p.x <= rect[2] && p.y >= rect[1] && p.y <= rect[3];
  if (!inside(minusLast)) return "outside-game";
  if (minusLast.y - minusFirst.y < MIN_ROW_GAP_PX) return "not-below";
  if (Math.abs(minusLast.x - minusFirst.x) > MAX_SLANT_PX) return "not-aligned";
  return null;
}

module.exports = { load, save, record, lookup, isStale, validateEnds, validateLast };
