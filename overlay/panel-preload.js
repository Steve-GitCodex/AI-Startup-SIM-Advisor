const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("overlayApi", {
  apply: (type, targets) => ipcRenderer.invoke("apply:run", type, targets),
  calibrate: (type, targets) => ipcRenderer.invoke("calibrate:start", type, targets),
  tune: (type, readings) => ipcRenderer.invoke("calibrate:tune", type, readings),
  calibrationState: (type) => ipcRenderer.invoke("calibrate:state", type),
  status: (update) => ipcRenderer.send("status:update", update),
  onHint: (handler) => ipcRenderer.on("overlay:hint", (_e, hint) => handler(hint)),
});
