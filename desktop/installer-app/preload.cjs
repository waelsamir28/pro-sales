"use strict";
// جسر آمن بين واجهة المثبّت والعملية الرئيسية (بدون وصول مباشر إلى Node).
const { contextBridge, ipcRenderer } = require("electron");

const listen = channel => callback => {
  const handler = (_event, data) => callback(data);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
};

contextBridge.exposeInMainWorld("installer", {
  info: () => ipcRenderer.invoke("info"),
  pickFolder: () => ipcRenderer.invoke("pick-folder"),
  install: options => ipcRenderer.invoke("install", options),
  finish: options => ipcRenderer.invoke("finish", options),
  uninstall: () => ipcRenderer.invoke("uninstall"),
  minimize: () => ipcRenderer.send("win-min"),
  close: () => ipcRenderer.send("win-close"),
  onProgress: listen("progress"),
});
