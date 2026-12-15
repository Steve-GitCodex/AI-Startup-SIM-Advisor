const { BrowserWindow, Menu, ipcMain, screen } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

function createBubble({ positionFile, onToggle, menuItems, size = 48 }) {
  let SIZE = size;
  const saved = readPosition(positionFile);
  const area = screen.getPrimaryDisplay().workArea;
  const bubble = new BrowserWindow({
    width: SIZE, height: SIZE, x: saved ? saved.x : area.x + area.width - SIZE - 24, y: saved ? saved.y : area.y + Math.round(area.height * 0.35),
    thickFrame: false, frame: false, transparent: true, resizable: false, skipTaskbar: true, show: false, focusable: false, hasShadow: false,
    alwaysOnTop: true, title: "Training Advisor bubble",
    webPreferences: { preload: path.join(__dirname, "bubble-preload.js"), contextIsolation: true, sandbox: true },
  });
  bubble.setAlwaysOnTop(true, "screen-saver");
  bubble.loadFile(path.join(__dirname, "bubble.html"));
  const lockSize = () => {
    bubble.setMinimumSize(SIZE, SIZE);
    bubble.setMaximumSize(SIZE, SIZE);
    const [x, y] = bubble.getPosition();
    bubble.setBounds({ x, y, width: SIZE, height: SIZE });
  };
  lockSize();
  bubble.once("ready-to-show", lockSize);

  ipcMain.on("bubble:toggle", onToggle);
  let grab = null;
  ipcMain.on("bubble:drag-start", (_e, offsetX, offsetY) => { grab = { dx: offsetX, dy: offsetY }; });
  ipcMain.on("bubble:move", (_e, screenX, screenY) => {
    if (!grab) return;
    bubble.setBounds({ x: Math.round(screenX - grab.dx), y: Math.round(screenY - grab.dy), width: SIZE, height: SIZE });
  });
  ipcMain.on("bubble:drag-end", () => {
    grab = null;
    const [x, y] = bubble.getPosition();
    fs.writeFileSync(positionFile, JSON.stringify({ x, y }));
  });
  ipcMain.on("bubble:menu", () => Menu.buildFromTemplate(menuItems()).popup({ window: bubble }));

  return {
    window: bubble,
    show: () => { bubble.showInactive(); bubble.setAlwaysOnTop(true, "screen-saver", 1); bubble.moveTop(); },
    hide: () => bubble.hide(),
    raise: () => { bubble.setAlwaysOnTop(true, "screen-saver", 1); bubble.moveTop(); },
    resize: (next) => { SIZE = next; lockSize(); },
    setPanelOpen: (open) => bubble.webContents.send("panel:state", open),
    setStatus: (level) => bubble.webContents.send("bubble:status", level),
  };
}

function readPosition(file) {
  try {
    const p = JSON.parse(fs.readFileSync(file, "utf8"));
    const onScreen = screen.getAllDisplays().some((d) => p.x >= d.bounds.x && p.x < d.bounds.x + d.bounds.width && p.y >= d.bounds.y && p.y < d.bounds.y + d.bounds.height);
    return onScreen ? p : null;
  } catch {
    return null;
  }
}

module.exports = { createBubble };
