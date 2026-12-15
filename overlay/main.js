const { app, BrowserWindow, Menu, globalShortcut, ipcMain, screen } = require("electron");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { watchGame } = require("./game-watch.js");
const { createBubble } = require("./bubble.js");
const { createSettings, CHOICES } = require("./settings-store.js");
const { registerSettingsWindow } = require("./settings-window.js");
const { createStrip } = require("./strip-window.js");
const { registerApplyBridge } = require("./apply-bridge.js");

const ADVISOR_URL = "http://localhost:47615/?overlay=1";
const SERVER_SCRIPT = path.join(__dirname, "..", "advisor-server.ps1");
const BACKGROUND_FLAG = "--background";
const ICON = path.join(__dirname, "icon.ico");
const SHORTCUTS = { toggle: "Control+Shift+A", opacity: "Control+Shift+O", clickThrough: "Control+Shift+C", strip: "Control+Shift+S" };
const dataFile = (name) => path.join(app.getPath("userData"), name);
const startedInBackground = process.argv.includes(BACKGROUND_FLAG);

let panel = null;
let bubble = null;
let strip = null;
let settings = null;
let openSettings = null;
let clickThrough = false;
let gameRunning = false;
let quitting = false;
let hiddenForApply = null;

function serverUp() {
  return new Promise((resolve) => {
    const req = http.get("http://localhost:47615/api/slots", { timeout: 1500 }, (res) => { res.resume(); resolve(res.statusCode === 200); });
    req.on("error", () => resolve(false));
    req.on("timeout", () => { req.destroy(); resolve(false); });
  });
}

async function ensureServer() {
  if (await serverUp()) return;
  spawn("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-File", SERVER_SCRIPT], { stdio: "ignore", windowsHide: true }).unref();
  for (let i = 0; i < 60 && !(await serverUp()); i++) await new Promise((r) => setTimeout(r, 250));
}

let healing = false;
let pageFailed = false;

async function healPanel() {
  if (healing || !panel || panel.isDestroyed()) return;
  healing = true;
  try {
    const wasUp = await serverUp();
    if (!wasUp) await ensureServer();
    if ((!wasUp || pageFailed) && (await serverUp())) panel.loadURL(ADVISOR_URL).catch(() => {});
  } finally {
    healing = false;
  }
}

function savedBounds() {
  try {
    const b = JSON.parse(fs.readFileSync(dataFile("window.json"), "utf8"));
    const visible = screen.getAllDisplays().some((d) => b.x < d.bounds.x + d.bounds.width && b.x + b.width > d.bounds.x && b.y >= d.bounds.y && b.y < d.bounds.y + d.bounds.height);
    return visible ? b : null;
  } catch {
    return null;
  }
}

function defaultBounds() {
  const area = screen.getPrimaryDisplay().workArea;
  const width = 430;
  const height = Math.min(680, area.height - 40);
  return { width, height, x: area.x + area.width - width - 100, y: area.y + 20 };
}

function showPanel() {
  if (hiddenForApply) return;
  healPanel();
  panel.showInactive();
  panel.setAlwaysOnTop(true, "screen-saver");
  bubble.raise();
  bubble.setPanelOpen(true);
  if (!globalShortcut.isRegistered("Escape")) globalShortcut.register("Escape", hidePanel);
}

function hidePanel() {
  panel.hide();
  bubble.setPanelOpen(false);
  globalShortcut.unregister("Escape");
}

const togglePanel = () => (panel.isVisible() ? hidePanel() : showPanel());

function setClickThrough(on) {
  clickThrough = on;
  panel.setIgnoreMouseEvents(on, { forward: true });
  panel.setTitle(on ? "Training Advisor (click-through — Ctrl+Shift+C to interact)" : "Training Advisor");
}

const ACTIONS = {
  toggle: togglePanel,
  opacity: () => {
    const steps = CHOICES.opacity;
    applySettings({ opacity: steps[(steps.indexOf(settings.get().opacity) + 1) % steps.length] });
  },
  clickThrough: () => setClickThrough(!clickThrough),
  strip: () => applySettings({ showStrip: !settings.get().showStrip }),
};

function setStartWithWindows(on) {
  app.setLoginItemSettings({ openAtLogin: on, name: "AI Startup Advisor", path: process.execPath, args: [app.getAppPath(), BACKGROUND_FLAG] });
}

function bubbleMenu() {
  return [
    { label: panel.isVisible() ? "Hide advisor" : "Open advisor", click: togglePanel },
    { label: "Show strip", type: "checkbox", checked: settings.get().showStrip, click: (item) => applySettings({ showStrip: item.checked }) },
    { label: "Start with Windows (waits for the game)", type: "checkbox", checked: settings.get().startWithWindows, click: (item) => applySettings({ startWithWindows: item.checked }) },
    { label: "Settings…", click: () => openSettings() },
    { type: "separator" },
    { label: "Quit", click: () => app.quit() },
  ];
}

function panelMenu() {
  const item = (label, name) => ({ label, accelerator: SHORTCUTS[name], registerAccelerator: false, click: ACTIONS[name] });
  return Menu.buildFromTemplate([{
    label: "Overlay",
    submenu: [
      item("Hide / show (works in game)", "toggle"),
      item("See-through: solid → 95% → 85%", "opacity"),
      item("Click-through on/off", "clickThrough"),
      item("Show / hide strip", "strip"),
      { label: "Settings…", click: () => openSettings() },
      { type: "separator" },
      { label: "Reload", role: "reload" },
      { label: "Quit", click: () => app.quit() },
    ],
  }]);
}

const HINT_CSS = `#overlay-hint { position: fixed; left: 0; right: 0; bottom: 0; z-index: 50; padding: 4px 10px; font: 12px system-ui, "Segoe UI", sans-serif;
  color: #9aa3b2; background: rgba(15,17,21,0.96); border-top: 1px solid #2a2f3a; display: flex; justify-content: space-between; gap: 8px; }
  #overlay-hint b { color: #e6e9ef; font-weight: 600; } body { padding-bottom: 28px; }`;

function showHint() {
  if (!settings.get().showHint) {
    panel.webContents.executeJavaScript(`document.getElementById("overlay-hint")?.remove(); document.body.style.paddingBottom = "0"`).catch(() => {});
    return;
  }
  const game = gameRunning ? "<span style=\"color:#4ade80\">● game running</span>" : "<span>○ game not running</span>";
  const html = `<span><b>Esc</b>, bubble or <b>Ctrl+Shift+A</b> hide · <b>Ctrl+Shift+C</b> click-through</span>${game}`;
  panel.webContents.executeJavaScript(`(() => { let el = document.getElementById("overlay-hint");
    if (!el) { el = document.createElement("div"); el.id = "overlay-hint"; document.body.appendChild(el); }
    el.innerHTML = ${JSON.stringify(html)}; document.body.style.paddingBottom = ""; })()`).catch(() => {});
}

function onGameChange(running, first) {
  gameRunning = running;
  showHint();
  const { onGameStart, onGameExit } = settings.get();
  if (running) {
    if (onGameStart !== "nothing" && !hiddenForApply) bubble.show();
    if (onGameStart === "advisor" && !first) showPanel();
  } else if (onGameExit === "hide" && (!first || startedInBackground)) { hidePanel(); bubble.hide(); }
}

function createPanel() {
  panel = new BrowserWindow({
    ...(savedBounds() || defaultBounds()),
    minWidth: 340, minHeight: 260, title: "Training Advisor", backgroundColor: "#0f1115",
    alwaysOnTop: true, show: false, opacity: settings.get().opacity, icon: ICON,
    webPreferences: { preload: path.join(__dirname, "panel-preload.js"), contextIsolation: true, sandbox: true },
  });
  panel.setMenu(panelMenu());
  panel.webContents.on("before-input-event", (e, input) => {
    if (input.type === "keyDown" && input.key === "Escape") { e.preventDefault(); hidePanel(); }
  });
  panel.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  panel.webContents.on("will-navigate", (e, url) => { if (!url.startsWith("http://localhost:47615/")) e.preventDefault(); });
  panel.webContents.on("did-finish-load", () => { pageFailed = false; panel.webContents.insertCSS(HINT_CSS); showHint(); });
  panel.webContents.on("did-fail-load", (e, code, desc, url, isMainFrame) => {
    if (!isMainFrame) return;
    pageFailed = true;
    setTimeout(healPanel, 2000);
  });
  panel.on("close", (e) => {
    fs.writeFileSync(dataFile("window.json"), JSON.stringify(panel.getBounds()));
    if (quitting) return;
    e.preventDefault();
    hidePanel();
  });
  return panel.loadURL(ADVISOR_URL).catch(() => {});
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; }
}

async function hideAllForApply() {
  hiddenForApply = { panel: panel.isVisible(), strip: strip.isVisible(), bubble: bubble.window.isVisible() };
  panel.hide(); strip.hide(); bubble.hide();
}

async function restoreAfterApply() {
  const was = hiddenForApply;
  if (!was) return;
  hiddenForApply = null;
  if (was.bubble) bubble.show();
  if (was.strip) strip.show();
  if (was.panel) showPanel();
}

function enableAutostartOnce() {
  const marker = dataFile("autostart-set");
  if (fs.existsSync(marker)) return;
  setStartWithWindows(true);
  fs.writeFileSync(marker, new Date().toISOString());
}

function applySettings(patch) {
  const next = settings.update(patch);
  if (typeof patch.startWithWindows === "boolean") setStartWithWindows(next.startWithWindows);
  panel.setOpacity(next.opacity);
  bubble.resize(next.bubbleSize);
  if (next.showStrip && !hiddenForApply) strip.show(); else strip.hide();
  showHint();
  return next;
}

async function start() {
  settings = createSettings(dataFile("settings.json"));
  openSettings = registerSettingsWindow({ icon: ICON, getValues: () => settings.get(), applyPatch: applySettings });
  enableAutostartOnce();
  await ensureServer();
  bubble = createBubble({ positionFile: dataFile("bubble.json"), onToggle: togglePanel, menuItems: bubbleMenu, size: settings.get().bubbleSize });
  await createPanel();
  strip = createStrip({ getPosition: () => readJson(dataFile("strip.json")), savePosition: (p) => fs.writeFileSync(dataFile("strip.json"), JSON.stringify(p)), onToggle: togglePanel });
  ipcMain.on("status:update", (e, status) => {
    if (!e.senderFrame || !e.senderFrame.url.startsWith("http://localhost:47615/") || !status || typeof status !== "object") return;
    strip.update(status);
    bubble.setStatus(status.level);
  });
  registerApplyBridge({ file: dataFile("calibration.json"), hideOverlay: hideAllForApply, showOverlay: restoreAfterApply, getMode: () => settings.get().applyMode });
  for (const [name, key] of Object.entries(SHORTCUTS)) globalShortcut.register(key, ACTIONS[name]);
  if (!startedInBackground) { bubble.show(); showPanel(); if (settings.get().showStrip) strip.show(); }
  watchGame(onGameChange);
  setInterval(healPanel, 30000);
}

app.setAppUserModelId("AISS.TrainingAdvisor");
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => { if (bubble && !hiddenForApply) { bubble.show(); showPanel(); } });
  app.whenReady().then(start);
}
app.on("before-quit", () => { quitting = true; });
app.on("will-quit", () => globalShortcut.unregisterAll());
app.on("window-all-closed", () => app.quit());
