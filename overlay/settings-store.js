const fs = require("node:fs");

const DEFAULTS = {
  startWithWindows: true,
  onGameStart: "bubble",
  onGameExit: "hide",
  bubbleSize: 48,
  opacity: 1,
  showHint: true,
  showStrip: false,
  applyMode: "click",
};

const CHOICES = {
  startWithWindows: [true, false],
  onGameStart: ["bubble", "advisor", "nothing"],
  onGameExit: ["hide", "keep"],
  bubbleSize: [40, 48, 60],
  opacity: [1, 0.95, 0.85],
  showHint: [true, false],
  showStrip: [false, true],
  applyMode: ["click", "drag"],
};

function sanitize(raw) {
  const out = { ...DEFAULTS };
  for (const [key, allowed] of Object.entries(CHOICES)) {
    if (raw && allowed.includes(raw[key])) out[key] = raw[key];
  }
  return out;
}

function createSettings(file) {
  let current;
  try {
    current = sanitize(JSON.parse(fs.readFileSync(file, "utf8")));
  } catch {
    current = { ...DEFAULTS };
  }
  return {
    get: () => ({ ...current }),
    update(patch) {
      current = sanitize({ ...current, ...patch });
      fs.writeFileSync(file, JSON.stringify(current, null, 2));
      return { ...current };
    },
  };
}

module.exports = { createSettings, sanitize, DEFAULTS, CHOICES };
