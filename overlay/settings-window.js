const { BrowserWindow, ipcMain } = require("electron");
const path = require("node:path");

function registerSettingsWindow({ icon, getValues, applyPatch }) {
  let win = null;
  ipcMain.handle("settings:get", () => getValues());
  ipcMain.handle("settings:set", (_e, patch) => applyPatch(patch));

  return function openSettings() {
    if (win && !win.isDestroyed()) { win.show(); win.focus(); return; }
    win = new BrowserWindow({
      width: 440, height: 620, useContentSize: true, resizable: false, minimizable: false, maximizable: false,
      title: "Advisor settings", backgroundColor: "#0f1115", alwaysOnTop: true, icon, autoHideMenuBar: true,
      webPreferences: { preload: path.join(__dirname, "settings-preload.js"), contextIsolation: true, sandbox: true },
    });
    win.setMenu(null);
    win.setAlwaysOnTop(true, "screen-saver", 2);
    win.webContents.on("before-input-event", (e, input) => {
      if (input.type === "keyDown" && input.key === "Escape") { e.preventDefault(); win.close(); }
    });
    win.loadFile(path.join(__dirname, "settings.html"));
  };
}

module.exports = { registerSettingsWindow };
