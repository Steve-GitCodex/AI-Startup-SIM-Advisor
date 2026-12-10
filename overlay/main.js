const { app, BrowserWindow, Menu, globalShortcut, screen } = require("electron");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");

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
  await win.loadURL(ADVISOR_URL);
  registerShortcuts();
}

app.whenReady().then(createWindow);
app.on("will-quit", () => globalShortcut.unregisterAll());
app.on("window-all-closed", () => app.quit());
