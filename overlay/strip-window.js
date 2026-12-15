const { BrowserWindow, ipcMain, screen } = require("electron");
const path = require("node:path");

const WIDTH = 400;
const HEIGHT = 36;

function createStrip({ getPosition, savePosition, onToggle }) {
  const area = screen.getPrimaryDisplay().workArea;
  const saved = getPosition();
  const onScreen = saved && screen.getAllDisplays().some((d) => saved.x >= d.bounds.x && saved.x < d.bounds.x + d.bounds.width && saved.y >= d.bounds.y && saved.y < d.bounds.y + d.bounds.height);
  const strip = new BrowserWindow({
    width: WIDTH, height: HEIGHT,
    x: onScreen ? saved.x : area.x + Math.round((area.width - WIDTH) / 2), y: onScreen ? saved.y : area.y + 8,
    frame: false, transparent: true, resizable: false, skipTaskbar: true, show: false, focusable: false, hasShadow: false,
    alwaysOnTop: true, title: "Training Advisor strip",
    webPreferences: { preload: path.join(__dirname, "strip-preload.js"), contextIsolation: true, sandbox: true },
  });
  strip.setAlwaysOnTop(true, "screen-saver", 1);
  strip.loadFile(path.join(__dirname, "strip.html"));

  let grab = null;
  ipcMain.on("strip:drag-start", (_e, dx, dy) => { grab = { dx, dy }; });
  ipcMain.on("strip:move", (_e, x, y) => {
    if (grab) strip.setBounds({ x: Math.round(x - grab.dx), y: Math.round(y - grab.dy), width: WIDTH, height: HEIGHT });
  });
  ipcMain.on("strip:drag-end", () => {
    grab = null;
    const [x, y] = strip.getPosition();
    savePosition({ x, y });
  });
  ipcMain.on("strip:open", onToggle);

  return {
    window: strip,
    show: () => { strip.showInactive(); strip.setAlwaysOnTop(true, "screen-saver", 1); },
    hide: () => strip.hide(),
    isVisible: () => strip.isVisible(),
    update: (status) => strip.webContents.send("strip:status", status),
  };
}

module.exports = { createStrip };
