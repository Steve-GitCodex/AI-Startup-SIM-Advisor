const { app, BrowserWindow, Menu, globalShortcut, screen } = require("electron");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { watchGame } = require("./game-watch.js");

const ADVISOR_URL = "http://localhost:47615/?overlay=1";
const SERVER_SCRIPT = path.join(__dirname, "..", "advisor-server.ps1");
const OPACITY_STEPS = [1, 0.95, 0.85];
const SHORTCUTS = { toggle: "Control+Shift+A", opacity: "Control+Shift+O", clickThrough: "Control+Shift+C" };
const boundsFile = () => path.join(app.getPath("userData"), "window.json");

let win = null;
let opacityIndex = 0;
let clickThrough = false;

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
    const b = JSON.parse(fs.readFileSync(boundsFile(), "utf8"));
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
  return { width, height, x: area.x + area.width - width - 20, y: area.y + 20 };
}

function setClickThrough(on) {
  clickThrough = on;
  win.setIgnoreMouseEvents(on, { forward: true });
  win.setTitle(on ? "Training Advisor (click-through — Ctrl+Shift+C to interact)" : "Training Advisor");
}

const ACTIONS = {
  toggle: () => {
    if (win.isVisible()) win.hide();
    else { win.showInactive(); win.setAlwaysOnTop(true, "screen-saver"); }
  },
  opacity: () => {
    opacityIndex = (opacityIndex + 1) % OPACITY_STEPS.length;
    win.setOpacity(OPACITY_STEPS[opacityIndex]);
  },
  clickThrough: () => setClickThrough(!clickThrough),
};

function registerShortcuts() {
  for (const [name, key] of Object.entries(SHORTCUTS)) globalShortcut.register(key, ACTIONS[name]);
}

function buildMenu() {
  const item = (label, name) => ({ label, accelerator: SHORTCUTS[name], registerAccelerator: false, click: ACTIONS[name] });
  return Menu.buildFromTemplate([{
    label: "Overlay",
    submenu: [
      item("Hide / show (works in game)", "toggle"),
      item("See-through: solid → 95% → 85%", "opacity"),
      item("Click-through on/off", "clickThrough"),
      { type: "separator" },
      { label: "Reload", role: "reload" },
      { label: "Quit", role: "quit" },
    ],
  }]);
}
const HINT_CSS = `#overlay-hint { position: fixed; left: 0; right: 0; bottom: 0; z-index: 50; padding: 4px 10px; font: 12px system-ui, "Segoe UI", sans-serif;
  color: #9aa3b2; background: rgba(15,17,21,0.96); border-top: 1px solid #2a2f3a; display: flex; justify-content: space-between; gap: 8px; }
  #overlay-hint b { color: #e6e9ef; font-weight: 600; } body { padding-bottom: 28px; }`;

function showHint(gameRunning) {
  const game = gameRunning ? "<span style=\"color:#4ade80\">● game running</span>" : "<span>○ game not running</span>";
  const html = `<span><b>Ctrl+Shift+A</b> hide · <b>Ctrl+Shift+C</b> click-through</span>${game}`;
  win.webContents.executeJavaScript(`(() => { let el = document.getElementById("overlay-hint");
    if (!el) { el = document.createElement("div"); el.id = "overlay-hint"; document.body.appendChild(el); }
    el.innerHTML = ${JSON.stringify(html)}; })()`).catch(() => {});
}

let gameRunning = false;

function onGameChange(running, first) {
  gameRunning = running;
  showHint(running);
  if (first) return;
  if (running) { win.showInactive(); win.setAlwaysOnTop(true, "screen-saver"); }
  else win.hide();
}

async function createWindow() {
  await ensureServer();
  win = new BrowserWindow({
    ...(savedBounds() || defaultBounds()),
    minWidth: 340, minHeight: 260, title: "Training Advisor", backgroundColor: "#0f1115",
    alwaysOnTop: true, opacity: OPACITY_STEPS[opacityIndex],
    webPreferences: { contextIsolation: true, sandbox: true },
  });
  win.setMenu(buildMenu());
  win.setAlwaysOnTop(true, "screen-saver");
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e, url) => { if (!url.startsWith("http://localhost:47615/")) e.preventDefault(); });
  win.on("close", () => fs.writeFileSync(boundsFile(), JSON.stringify(win.getBounds())));
  win.webContents.on("did-finish-load", () => { win.webContents.insertCSS(HINT_CSS); showHint(gameRunning); });
  await win.loadURL(ADVISOR_URL);
  registerShortcuts();
  watchGame(onGameChange);
}

app.whenReady().then(createWindow);
app.on("will-quit", () => globalShortcut.unregisterAll());
app.on("window-all-closed", () => app.quit());
