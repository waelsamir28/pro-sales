"use strict";
// نقطة دخول Electron: تشغّل PostgreSQL المضمّن ثم خادم Next.js، ثم تفتح نافذة التطبيق على 127.0.0.1.
const { app, BrowserWindow, dialog, shell, ipcMain } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const runtime = require("./runtime.cjs");
// اسم المنتج صار PRO SALES، لكن بيانات العملاء الحالية في مجلد "pro-sales": نُبقي المسار كما هو حتى لا تختفي البيانات بعد التحديث
app.setPath("userData", path.join(app.getPath("appData"), "pro-sales"));

const DB_NAME = "cash_you";
const state = { pg: null, server: null, url: "", stopping: false, failed: false };

const logDir = () => path.join(app.getPath("userData"), "logs");

function fail(error) {
  if (state.failed) return;
  state.failed = true;
  state.stopping = true;
  const message = error instanceof Error ? error.message : String(error);
  dialog.showErrorBox("PRO SALES", `تعذّر تشغيل البرنامج.\n\n${message}\n\nملفات السجل:\n${logDir()}`);
  app.quit();
}

const ELEVATED_MESSAGE = [
  "البرنامج يعمل بصلاحيات المسؤول (Administrator)، وقاعدة البيانات المضمّنة لا تعمل بهذه الصلاحيات.",
  "",
  "أغلق البرنامج ثم شغّله بالنقر العادي دون «تشغيل كمسؤول».",
  "وإذا كان الاختصار يُشغَّل كمسؤول: انقر بزر الفأرة الأيمن على الاختصار ← خصائص ← التوافق، ثم ألغِ تحديد «تشغيل هذا البرنامج كمسؤول».",
].join("\n");

async function start() {
  fs.mkdirSync(logDir(), { recursive: true });
  // نتحقق قبل تشغيل PostgreSQL، حتى تظهر رسالة واضحة بدل خطأ PostgreSQL الإنجليزي
  if (await runtime.isElevated()) throw new Error(ELEVATED_MESSAGE);
  const dataRoot = app.getPath("userData");
  const password = runtime.loadOrCreateSecret(path.join(dataRoot, "db-secret.txt"));
  const pgPort = await runtime.freePort();
  state.pg = await runtime.startPostgres({
    dataDir: path.join(dataRoot, "pgdata"),
    port: pgPort,
    password,
    database: DB_NAME,
    logFile: path.join(logDir(), "postgres.log"),
  });

  const appPort = await runtime.freePort();
  const serverDir = app.isPackaged ? path.join(process.resourcesPath, "server") : path.join(__dirname, "..", "server");
  state.server = runtime.startServer({
    serverDir,
    port: appPort,
    databaseUrl: state.pg.url,
    logFile: path.join(logDir(), "server.log"),
  });
  let exitCode = null;
  state.server.on("exit", code => {
    exitCode = code ?? -1;
    if (!state.stopping) fail(new Error(`خادم التطبيق توقّف برمز ${exitCode}\n\nآخر سطور سجل الخادم:\n${runtime.tailFile(path.join(logDir(), "server.log"), 12)}`));
  });

  state.url = `http://127.0.0.1:${appPort}`;
  await runtime.waitForHttp(`${state.url}/api/health`, { isAlive: () => exitCode === null });
  createWindow(state.url);
}

ipcMain.handle("pro-sales:toggle-fullscreen", event => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win) return false;
  win.setFullScreen(!win.isFullScreen());
  return win.isFullScreen();
});

function createWindow(url) {
  const win = new BrowserWindow({
    width: 1366,
    height: 820,
    minWidth: 1024,
    minHeight: 640,
    title: "PRO SALES",
    fullscreen: true,
    icon: path.join(__dirname, "assets", "icon.png"),
    backgroundColor: "#f5f7f6",
    autoHideMenuBar: true,
    show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, preload: path.join(__dirname, "preload.cjs") },
  });
  win.once("ready-to-show", () => win.show());
  // ملء الشاشة: إشعار الواجهة بالتغيير، وخروج بمفتاح Esc
  win.on("enter-full-screen", () => win.webContents.send("pro-sales:fullscreen", true));
  win.on("leave-full-screen", () => win.webContents.send("pro-sales:fullscreen", false));
  win.webContents.on("before-input-event", (event, input) => { if (input.type === "keyDown" && input.key === "Escape" && win.isFullScreen()) win.setFullScreen(false); });
  // روابط التطبيق تبقى داخل النافذة (مثل شاشة العميل /display)، وأي رابط خارجي يفتح في المتصفح
  win.webContents.setWindowOpenHandler(({ url: target }) => {
    if (target.startsWith(url)) return { action: "allow" };
    shell.openExternal(target);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, target) => {
    if (!target.startsWith(url)) {
      event.preventDefault();
      shell.openExternal(target);
    }
  });
  win.loadURL(url).catch(error => fail(error));
}

async function shutdown() {
  state.stopping = true;
  const server = state.server;
  if (server && server.exitCode === null && server.signalCode === null) {
    await new Promise(resolve => {
      const timer = setTimeout(() => { server.kill("SIGKILL"); resolve(); }, 5000);
      server.once("exit", () => { clearTimeout(timer); resolve(); });
      server.kill();
    });
  }
  if (state.pg) await state.pg.stop().catch(() => undefined);
}

let quitting = false;
app.on("before-quit", event => {
  if (quitting) return;
  quitting = true;
  event.preventDefault();
  shutdown().finally(() => app.exit(0));
});

app.on("window-all-closed", () => app.quit());

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    const win = BrowserWindow.getAllWindows()[0];
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
  app.whenReady().then(start).catch(fail);
}
