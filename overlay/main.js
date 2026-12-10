const { app, BrowserWindow, Menu, globalShortcut, screen } = require("electron");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { watchGame } = require("./game-watch.js");
const { createBubble } = require("./bubble.js");

const ADVISOR_URL = "http://localhost:47615/?overlay=1";
const SERVER_SCRIPT = path.join(__dirname, "..", "advisor-server.ps1");
const BACKGROUND_FLAG = "--background";
const ICON = path.join(__dirname, "icon.ico");
const OPACITY_STEPS = [1, 0.95, 0.85];
const SHORTCUTS = { toggle: "Control+Shift+A", opacity: "Control+Shift+O", clickThrough: "Control+Shift+C" };
const dataFile = (name) => path.join(app.getPath("userData"), name);
const startedInBackground = process.argv.includes(BACKGROUND_FLAG);

let panel = null;
let bubble = null;
let opacityIndex = 0;
let clickThrough = false;
let gameRunning = false;
let quitting = false;

function serverUp() {
  return new Promise((resolve) => {
    const req = http.get("http://localhost:47615/api/slots", { timeout: 1500 }, (res) => { res.resume(); resolve(res.statusCode === 200); });
    req.on("error", () => resolve(false));
    req.on("timeout", () => { req.destroy(); resolve(false); });
  });
}

async function ensureServer() {
  if (await serverUp()) return;
  spawn("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-File", SERVER_SCRIPT], { detached: true, stdio: "ignore", windowsHide: true }).unref();
  for (let i = 0; i < 20 && !(await serverUp()); i++) await new Promise((r) => setTimeout(r, 250));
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
  panel.showInactive();
  panel.setAlwaysOnTop(true, "screen-saver");
  bubble.raise();
  bubble.setPanelOpen(true);
}

function hidePanel() {
  panel.hide();
  bubble.setPanelOpen(false);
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
    opacityIndex = (opacityIndex + 1) % OPACITY_STEPS.length;
    panel.setOpacity(OPACITY_STEPS[opacityIndex]);
  },
  clickThrough: () => setClickThrough(!clickThrough),
};

const startsWithWindows = () => app.getLoginItemSettings({ name: "AI Startup Advisor", path: process.execPath, args: [app.getAppPath(), BACKGROUND_FLAG] }).openAtLogin;

function setStartWithWindows(on) {
  app.setLoginItemSettings({ openAtLogin: on, name: "AI Startup Advisor", path: process.execPath, args: [app.getAppPath(), BACKGROUND_FLAG] });
}

function bubbleMenu() {
  return [
    { label: panel.isVisible() ? "Hide advisor" : "Open advisor", click: togglePanel },
    { label: "Start with Windows (waits for the game)", type: "checkbox", checked: startsWithWindows(), click: (item) => setStartWithWindows(item.checked) },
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
  const game = gameRunning ? "<span style=\"color:#4ade80\">● game running</span>" : "<span>○ game not running</span>";
  const html = `<span>Bubble or <b>Ctrl+Shift+A</b> hide · <b>Ctrl+Shift+C</b> click-through</span>${game}`;
  panel.webContents.executeJavaScript(`(() => { let el = document.getElementById("overlay-hint");
    if (!el) { el = document.createElement("div"); el.id = "overlay-hint"; document.body.appendChild(el); }
    el.innerHTML = ${JSON.stringify(html)}; })()`).catch(() => {});
}

function onGameChange(running, first) {
  gameRunning = running;
  showHint();
  if (running) bubble.show();
  else if (!first || startedInBackground) { hidePanel(); bubble.hide(); }
}

function createPanel() {
  panel = new BrowserWindow({
    ...(savedBounds() || defaultBounds()),
    minWidth: 340, minHeight: 260, title: "Training Advisor", backgroundColor: "#0f1115",
    alwaysOnTop: true, show: false, opacity: OPACITY_STEPS[opacityIndex], icon: ICON,
    webPreferences: { contextIsolation: true, sandbox: true },
  });
  panel.setMenu(panelMenu());
  panel.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  panel.webContents.on("will-navigate", (e, url) => { if (!url.startsWith("http://localhost:47615/")) e.preventDefault(); });
  panel.webContents.on("did-finish-load", () => { panel.webContents.insertCSS(HINT_CSS); showHint(); });
  panel.on("close", (e) => {
    fs.writeFileSync(dataFile("window.json"), JSON.stringify(panel.getBounds()));
    if (quitting) return;
    e.preventDefault();
    hidePanel();
  });
  return panel.loadURL(ADVISOR_URL);
}

function enableAutostartOnce() {
  const marker = dataFile("autostart-set");
  if (fs.existsSync(marker)) return;
  setStartWithWindows(true);
  fs.writeFileSync(marker, new Date().toISOString());
}

async function start() {
  enableAutostartOnce();
  await ensureServer();
  bubble = createBubble({ positionFile: dataFile("bubble.json"), onToggle: togglePanel, menuItems: bubbleMenu });
  await createPanel();
  for (const [name, key] of Object.entries(SHORTCUTS)) globalShortcut.register(key, ACTIONS[name]);
  if (!startedInBackground) { bubble.show(); showPanel(); }
  watchGame(onGameChange);
}

app.setAppUserModelId("AISS.TrainingAdvisor");
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => { if (bubble) { bubble.show(); showPanel(); } });
  app.whenReady().then(start);
}
app.on("before-quit", () => { quitting = true; });
app.on("will-quit", () => globalShortcut.unregisterAll());
app.on("window-all-closed", () => app.quit());
