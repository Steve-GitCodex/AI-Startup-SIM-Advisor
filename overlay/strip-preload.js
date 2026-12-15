const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("stripApi", {
  onStatus: (handler) => ipcRenderer.on("strip:status", (_e, status) => handler(status)),
  dragStart: (dx, dy) => ipcRenderer.send("strip:drag-start", dx, dy),
  move: (x, y) => ipcRenderer.send("strip:move", x, y),
  dragEnd: () => ipcRenderer.send("strip:drag-end"),
  open: () => ipcRenderer.send("strip:open"),
});
