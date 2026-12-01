"use strict";
// جسر آمن بين صفحة PRO SALES وNode/Electron: تبديل ملء الشاشة فقط، دون وصول مباشر إلى النظام.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("proSalesDesktop", {
  toggleFullscreen: () => ipcRenderer.invoke("pro-sales:toggle-fullscreen"),
  onFullscreenChange: callback => {
    const listener = (_event, value) => callback(!!value);
    ipcRenderer.on("pro-sales:fullscreen", listener);
    return () => ipcRenderer.removeListener("pro-sales:fullscreen", listener);
  },
});
