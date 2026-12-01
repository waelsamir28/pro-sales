"use strict";
// جسر آمن بين صفحة CASH ME وNode/Electron: تبديل ملء الشاشة فقط، دون وصول مباشر إلى النظام.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("cashMeDesktop", {
  toggleFullscreen: () => ipcRenderer.invoke("cash-me:toggle-fullscreen"),
  onFullscreenChange: callback => {
    const listener = (_event, value) => callback(!!value);
    ipcRenderer.on("cash-me:fullscreen", listener);
    return () => ipcRenderer.removeListener("cash-me:fullscreen", listener);
  },
});
