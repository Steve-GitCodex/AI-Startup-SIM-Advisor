const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("calibrateApi", {
  onShow: (handler) => ipcRenderer.on("calibrate:show", (_e, view) => handler(view)),
});
