const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("bubbleApi", {
  toggle: () => ipcRenderer.send("bubble:toggle"),
  dragStart: (offsetX, offsetY) => ipcRenderer.send("bubble:drag-start", offsetX, offsetY),
  dragMove: (screenX, screenY) => ipcRenderer.send("bubble:move", screenX, screenY),
  dragEnded: () => ipcRenderer.send("bubble:drag-end"),
  menu: () => ipcRenderer.send("bubble:menu"),
  onPanelState: (fn) => ipcRenderer.on("panel:state", (_e, open) => fn(open)),
  onStatus: (fn) => ipcRenderer.on("bubble:status", (_e, level) => fn(level)),
});
