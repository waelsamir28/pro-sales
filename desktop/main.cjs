"use strict";
// نقطة دخول Electron: تشغّل PostgreSQL المضمّن ثم خادم Next.js، ثم تفتح نافذة التطبيق على 127.0.0.1.
const { app, BrowserWindow, dialog, shell, ipcMain } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const runtime = require("./runtime.cjs");
const crypto = require("node:crypto");
const { pipeline } = require("node:stream/promises");
const { Readable, Transform } = require("node:stream");
const updateCore = require("./update-core.cjs");
// اسم المنتج صار PRO SALES، لكن بيانات العملاء الحالية في مجلد "pro-sales": نُبقي المسار كما هو حتى لا تختفي البيانات بعد التحديث
app.setPath("userData", path.join(app.getPath("appData"), "pro-sales"));

const DB_NAME = "cash_you";
const state = { pg: null, server: null, url: "", stopping: false, failed: false };

const logDir = () => path.join(app.getPath("userData"), "logs");

// الخروج بعد تأكيد المستخدم (نافذة "هل تريد الخروج؟"): هذه العلامة تسمح بإغلاق النافذة دون سؤال مرة أخرى
let quitApproved = false;
function quitNow() { quitApproved = true; app.quit(); }

function fail(error) {
  if (state.failed) return;
  state.failed = true;
  state.stopping = true;
  const message = error instanceof Error ? error.message : String(error);
  dialog.showErrorBox("PRO SALES", `تعذّر تشغيل البرنامج.\n\n${message}\n\nملفات السجل:\n${logDir()}`);
  quitNow();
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
  startUpdateChecks();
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
  // إغلاق النافذة: نطلب من الواجهة أن تسأل المستخدم أولاً (خروج؟ ونسخة احتياطية؟)
  win.on("close", event => {
    if (quitApproved || win.webContents.isDestroyed()) return;
    event.preventDefault();
    win.webContents.send("pro-sales:close-request");
  });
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

// ---- التحديث التلقائي: فحص GitHub كل 6 ساعات، وإشعار الواجهة، وتنزيل مُتحقَّق منه ثم تشغيل المثبّت ----
const updates = { available: null, busy: false, timer: null };

function updateLog(message) {
  try { fs.appendFileSync(path.join(logDir(), "update.log"), `${new Date().toISOString()} ${message}\n`); } catch { /* السجل اختياري */ }
}

function broadcast(channel, payload) {
  for (const win of BrowserWindow.getAllWindows()) win.webContents.send(channel, payload);
}

async function checkForUpdate() {
  if (!app.isPackaged || updates.busy) return;
  try {
    const response = await fetch(updateCore.RELEASES_URL, { headers: { Accept: "application/vnd.github+json", "User-Agent": "PRO-SALES-desktop" }, signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error(`GitHub ${response.status}`);
    const release = updateCore.pickRelease(await response.json());
    if (!release || !updateCore.isNewer(release.version, app.getVersion())) { updates.available = null; return; }
    updates.available = release;
    broadcast("pro-sales:update-available", { version: release.version, size: release.size });
  } catch (error) {
    updateLog(`check failed: ${error instanceof Error ? error.message : error}`);
  }
}

function startUpdateChecks() {
  if (!app.isPackaged) return;
  setTimeout(checkForUpdate, 20000);
  updates.timer = setInterval(checkForUpdate, 6 * 60 * 60 * 1000);
}

async function installUpdate(event) {
  const release = updates.available;
  if (!release) return { ok: false, message: "لا يوجد تحديث جاهز الآن" };
  if (updates.busy) return { ok: false, message: "التحديث قيد التنزيل بالفعل" };
  if (!updateCore.isTrustedDownload(release.url)) return { ok: false, message: "رابط التحديث غير موثوق" };
  updates.busy = true;
  const sender = event.sender;
  const target = path.join(app.getPath("temp"), `PRO-SALES-setup-${release.version}.exe`);
  try {
    const response = await fetch(release.url, { redirect: "follow", headers: { "User-Agent": "PRO-SALES-desktop" } });
    if (!response.ok || !response.body) throw new Error(`تعذّر التنزيل (${response.status})`);
    const total = Number(response.headers.get("content-length")) || release.size || 0;
    const hash = crypto.createHash("sha256");
    let received = 0;
    let lastSent = 0;
    const meter = new Transform({
      transform(chunk, _encoding, done) {
        received += chunk.length;
        hash.update(chunk);
        const now = Date.now();
        if (now - lastSent > 250 && !sender.isDestroyed()) {
          lastSent = now;
          sender.send("pro-sales:update-progress", { percent: total ? Math.min(99, Math.round((received * 100) / total)) : 0, stage: "download" });
        }
        done(null, chunk);
      },
    });
    await pipeline(Readable.fromWeb(response.body), meter, fs.createWriteStream(target));
    if (total && received !== total) throw new Error("الملف المنزّل غير مكتمل");
    if (release.sha256 && hash.digest("hex") !== release.sha256) throw new Error("توقيع الملف غير مطابق، أُلغي التحديث");
    if (!sender.isDestroyed()) sender.send("pro-sales:update-progress", { percent: 100, stage: "launch" });
    const problem = await shell.openPath(target);
    if (problem) throw new Error(problem);
    updateLog(`installer started for ${release.version}`);
    setTimeout(quitNow, 800);
    return { ok: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    updateLog(`install failed: ${message}`);
    fs.rm(target, { force: true }, () => undefined);
    return { ok: false, message };
  } finally {
    updates.busy = false;
  }
}

ipcMain.handle("pro-sales:update-state", () => (updates.available ? { version: updates.available.version, size: updates.available.size } : null));
ipcMain.handle("pro-sales:update-install", event => installUpdate(event));
// الواجهة أكدت الخروج (بعد النسخة الاحتياطية إن طُلبت)
ipcMain.handle("pro-sales:quit-confirmed", () => quitNow());

let quitting = false;
app.on("before-quit", event => {
  if (quitting) return;
  quitting = true;
  event.preventDefault();
  shutdown().finally(() => app.exit(0));
});

app.on("window-all-closed", () => app.quit());

if (!app.requestSingleInstanceLock()) {
  quitNow();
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
