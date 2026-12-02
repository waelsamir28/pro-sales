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
  // التحديث: إصدار أحدث متاح، وتقدم التنزيل، وتشغيل المثبّت
  currentUpdate: () => ipcRenderer.invoke("pro-sales:update-state"),
  installUpdate: () => ipcRenderer.invoke("pro-sales:update-install"),
  onUpdateAvailable: callback => {
    const listener = (_event, info) => callback(info);
    ipcRenderer.on("pro-sales:update-available", listener);
    return () => ipcRenderer.removeListener("pro-sales:update-available", listener);
  },
  onUpdateProgress: callback => {
    const listener = (_event, progress) => callback(progress);
    ipcRenderer.on("pro-sales:update-progress", listener);
    return () => ipcRenderer.removeListener("pro-sales:update-progress", listener);
  },
});
