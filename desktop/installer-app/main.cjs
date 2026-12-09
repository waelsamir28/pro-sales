"use strict";
// مثبّت PRO SALES بواجهة Windows 11 (Electron). يُحزَم كملف exe واحد، وملفات البرنامج داخله في resources/payload.
// الوضع الافتراضي: تثبيت. الوضع --uninstall: إزالة. متغيرات CI: تشغيل آلي يلتقط لقطات شاشة للتحقق.
const { app, BrowserWindow, ipcMain, dialog } = require("electron");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

// سجل تشخيص يُكتب في مجلد Temp (pro-sales-setup.log) لمعرفة سبب عدم ظهور النافذة
const LOG_FILE = path.join(os.tmpdir(), "pro-sales-setup.log");
function log(message) {
  try { fs.appendFileSync(LOG_FILE, `${new Date().toISOString()} ${message}\n`); } catch { /* السجل اختياري */ }
}
process.on("uncaughtException", error => log(`uncaught: ${error?.stack || error}`));
process.on("unhandledRejection", error => log(`rejection: ${error?.stack || error}`));
log(`start pid=${process.pid} mode=${process.argv.includes("--uninstall") ? "uninstall" : "install"} ci=${process.env.PRO_SALES_INSTALLER_CI || ""}`);
// واجهة بسيطة لا تحتاج تسريع الرسوم؛ يمنع اختفاء النافذة على بعض تعريفات الشاشة
app.disableHardwareAcceleration();
const { spawn, spawnSync, execFileSync } = require("node:child_process");

const APP_NAME = "PRO SALES";
const APP_EXE = "PRO SALES.exe";
const APP_ID = "com.cashyou.pos";
const PUBLISHER = "تنفيذ م / وائل الجمال";
const UNINSTALL_KEY = `HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${APP_ID}`;
const CI = process.env.PRO_SALES_INSTALLER_CI === "1";
const MODE = process.argv.includes("--uninstall") ? "uninstall" : "install";
const PAYLOAD = process.env.PRO_SALES_PAYLOAD || path.join(process.resourcesPath, "payload");
// مسار الـ exe الأصلي للمثبّت (electron-builder portable يضبطه)؛ يُنسخ منه أداة الإزالة
const SELF = process.env.PORTABLE_EXECUTABLE_FILE || "";
const ICON = path.join(__dirname, "assets", "icon.ico");

let win = null;
let lastDir = null;
let busy = false;
const gotLock = CI || app.requestSingleInstanceLock();

function cleanEnv() {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(PORTABLE_EXECUTABLE|ELECTRON_|PRO_SALES_INSTALLER)/.test(key)) continue;
    env[key] = value;
  }
  return env;
}

const localAppData = () => process.env.LOCALAPPDATA || path.join(app.getPath("home"), "AppData", "Local");
const defaultParent = () => path.join(localAppData(), "Programs");
const installDirFor = parent => path.join(parent, APP_NAME);
const startMenuLink = () => path.join(app.getPath("appData"), "Microsoft", "Windows", "Start Menu", "Programs", `${APP_NAME}.lnk`);
const desktopLink = () => path.join(app.getPath("desktop"), `${APP_NAME}.lnk`);

function listFiles(root) {
  const out = [];
  const stack = [""];
  while (stack.length) {
    const rel = stack.pop();
    for (const entry of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
      const next = path.join(rel, entry.name);
      if (entry.isDirectory()) stack.push(next);
      else if (entry.isFile()) out.push(next);
    }
  }
  return out;
}

function validParent(parent) {
  if (typeof parent !== "string" || !path.isAbsolute(parent)) throw new Error("مسار التثبيت غير صالح");
  if (path.parse(parent).root === parent) throw new Error("لا يمكن التثبيت في جذر القرص مباشرة");
  return parent;
}

function friendlyError(error) {
  if (["EBUSY", "EPERM", "EACCES"].includes(error?.code)) {
    return "تعذّر الكتابة في مجلد التثبيت. أغلق PRO SALES إذا كان مفتوحاً، ثم حاول مرة أخرى.";
  }
  if (error?.code === "ENOSPC") return "لا توجد مساحة كافية على القرص لإكمال التثبيت.";
  return `حدث خطأ أثناء التثبيت: ${error?.message || error}`;
}

// ينشئ المجلدات أولاً ثم ينسخ الملفات بالتوازي (8 في نفس الوقت) لتقليل زمن التثبيت
async function copyFiles(files, dir, emit) {
  const total = files.length;
  for (const folder of new Set(files.map(rel => path.dirname(rel)))) {
    await fs.promises.mkdir(path.join(dir, folder), { recursive: true });
  }
  let next = 0;
  let done = 0;
  let lastEmit = 0;
  const worker = async () => {
    while (next < total) {
      const rel = files[next];
      next += 1;
      await fs.promises.copyFile(path.join(PAYLOAD, rel), path.join(dir, rel));
      done += 1;
      if (done - lastEmit >= 20 || done === total) {
        lastEmit = done;
        emit({ phase: "copy", done, total, pct: Math.round((done / total) * 78) });
      }
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
}

function createShortcut(lnk, dir) {
  const script = "$s=(New-Object -ComObject WScript.Shell).CreateShortcut($env:PS_LNK);$s.TargetPath=$env:PS_TARGET;$s.WorkingDirectory=$env:PS_WD;$s.IconLocation=$env:PS_TARGET+',0';$s.Description='PRO SALES';$s.Save()";
  const result = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script], {
    env: { ...cleanEnv(), PS_LNK: lnk, PS_TARGET: path.join(dir, APP_EXE), PS_WD: dir },
    windowsHide: true,
    timeout: 60000,
  });
  if (result.status !== 0) throw new Error("تعذّر إنشاء الاختصار");
}

function reg(args) {
  const result = spawnSync("reg.exe", args, { windowsHide: true, timeout: 30000, env: cleanEnv() });
  if (result.status !== 0) throw new Error("تعذّر تسجيل البرنامج في Windows");
}

function registerUninstall(dir, uninstaller) {
  const values = [
    ["DisplayName", APP_NAME],
    ["DisplayVersion", app.getVersion()],
    ["Publisher", PUBLISHER],
    ["InstallLocation", dir],
    ["DisplayIcon", path.join(dir, APP_EXE)],
    ["UninstallString", `"${uninstaller}" --uninstall`],
  ];
  for (const [name, value] of values) reg(["add", UNINSTALL_KEY, "/v", name, "/t", "REG_SZ", "/d", value, "/f"]);
  reg(["add", UNINSTALL_KEY, "/v", "NoModify", "/t", "REG_DWORD", "/d", "1", "/f"]);
  reg(["add", UNINSTALL_KEY, "/v", "NoRepair", "/t", "REG_DWORD", "/d", "1", "/f"]);
}

// إغلاق أي نسخة مفتوحة من PRO SALES في مجلد التثبيت، وقاعدة بياناتها المدمجة، قبل النسخ.
// يُوقف قاعدة البيانات أولاً بطريقة آمنة (pg_ctl)، ثم يغلق العمليات التي مسارها داخل المجلد فقط.
// لا يلمس أي برنامج آخر حتى لو كان اسمه postgres، ولا يغلق المثبّت نفسه.
function stopRunningCopy(dir) {
  if (process.platform !== "win32" || !dir) return;
  const script = [
    "$ErrorActionPreference = 'SilentlyContinue'",
    "$dir = $env:PS_TARGET_DIR",
    "$self = [int]$env:PS_SELF_PID",
    "$pgCtl = Join-Path $dir 'resources\\app\\node_modules\\@embedded-postgres\\windows-x64\\native\\bin\\pg_ctl.exe'",
    "$pgData = $env:PS_PG_DATA",
    "if ((Test-Path $pgCtl) -and (Test-Path $pgData)) { & $pgCtl stop -D $pgData -m fast -w -t 20 | Out-Null }",
    "Get-Process | Where-Object { $_.Id -ne $self -and $_.Path -and $_.Path.StartsWith($dir, [System.StringComparison]::OrdinalIgnoreCase) } | Stop-Process -Force",
    "Start-Sleep -Milliseconds 800",
  ].join("; ");
  try {
    execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script], {
      windowsHide: true,
      timeout: 60000,
      stdio: "ignore",
      env: { ...cleanEnv(), PS_TARGET_DIR: dir.endsWith(path.sep) ? dir : dir + path.sep, PS_PG_DATA: path.join(process.env.APPDATA || "", "pro-sales", "pgdata"), PS_SELF_PID: String(process.pid) },
    });
    log("stopRunningCopy: done");
  } catch (error) {
    log(`stopRunningCopy failed: ${error?.message || error}`);
  }
}

async function install(opts, emit) {
  if (busy) throw new Error("التثبيت قيد التنفيذ بالفعل");
  busy = true;
  try {
    if (!fs.existsSync(PAYLOAD)) throw new Error("ملفات البرنامج غير موجودة داخل المثبّت");
    const dir = installDirFor(validParent(opts.parent));
    const files = listFiles(PAYLOAD);
    emit({ phase: "copy", done: 0, total: files.length, pct: 0 });
    // ملفات البرنامج فقط؛ بيانات المتجر في %APPDATA%\pro-sales ولا تُمس
    stopRunningCopy(dir);
    fs.rmSync(dir, { recursive: true, force: true });
    await fs.promises.mkdir(dir, { recursive: true });
    const copyStart = Date.now();
    await copyFiles(files, dir, emit);
    const copyMs = Date.now() - copyStart;

    let uninstaller = "";
    if (opts.register && SELF && fs.existsSync(SELF)) {
      uninstaller = path.join(dir, `Uninstall ${APP_NAME}.exe`);
      await fs.promises.copyFile(SELF, uninstaller);
    }
    emit({ phase: "shortcuts", pct: 80 });
    if (opts.startMenu) createShortcut(startMenuLink(), dir);
    if (opts.desktop) createShortcut(desktopLink(), dir);
    emit({ phase: "register", pct: 90 });
    if (opts.register && uninstaller) registerUninstall(dir, uninstaller);

    lastDir = dir;
    emit({ phase: "done", pct: 100 });
    return { dir, files: files.length, copyMs };
  } finally {
    busy = false;
  }
}

function launchApp(dir) {
  const exe = path.join(dir, APP_EXE);
  if (!fs.existsSync(exe)) return;
  spawn(exe, [], { cwd: dir, detached: true, stdio: "ignore", env: cleanEnv() }).unref();
}

function removeInstall() {
  for (const lnk of [startMenuLink(), desktopLink()]) fs.rmSync(lnk, { force: true });
  spawnSync("reg.exe", ["delete", UNINSTALL_KEY, "/f"], { windowsHide: true, env: cleanEnv() });
  // أداة الإزالة موجودة داخل مجلد التثبيت، فتُحذف بعد خروجها
  const dir = SELF ? path.dirname(SELF) : "";
  if (dir && path.basename(dir) === APP_NAME) {
    stopRunningCopy(dir);
    spawn("cmd.exe", ["/c", `ping -n 4 127.0.0.1 >nul & rmdir /s /q "${dir}"`], {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
      env: cleanEnv(),
    }).unref();
  }
}

function emit(payload) {
  if (win && !win.isDestroyed()) win.webContents.send("progress", payload);
}

function registerIpc() {
  ipcMain.handle("info", () => ({
    version: app.getVersion(),
    mode: MODE,
    ci: CI,
    payloadOk: fs.existsSync(PAYLOAD),
    parent: defaultParent(),
    existing: fs.existsSync(path.join(installDirFor(defaultParent()), APP_EXE)),
  }));
  ipcMain.handle("pick-folder", async () => {
    const result = await dialog.showOpenDialog(win, {
      title: "اختر مجلد التثبيت",
      properties: ["openDirectory", "createDirectory"],
      defaultPath: defaultParent(),
    });
    return result.canceled || !result.filePaths[0] ? null : result.filePaths[0];
  });
  ipcMain.handle("install", async (_event, opts = {}) => {
    try {
      const res = await install({
        parent: opts.parent,
        desktop: !!opts.desktop,
        startMenu: !!opts.startMenu,
        register: opts.register !== false,
      }, emit);
      return { ok: true, dir: res.dir };
    } catch (error) {
      return { ok: false, error: friendlyError(error) };
    }
  });
  ipcMain.handle("finish", (_event, opts = {}) => {
    if (opts.launch && lastDir) launchApp(lastDir);
    setTimeout(() => app.quit(), 200);
    return { ok: true };
  });
  ipcMain.handle("uninstall", () => {
    try {
      removeInstall();
      setTimeout(() => app.quit(), 2200);
      return { ok: true };
    } catch (error) {
      return { ok: false, error: friendlyError(error) };
    }
  });
  ipcMain.on("win-min", () => win?.minimize());
  ipcMain.on("win-close", () => app.quit());
}

function createWindow() {
  win = new BrowserWindow({
    width: 680,
    height: 560,
    useContentSize: true,
    center: true,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: "#00000000",
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    title: "PRO SALES Setup",
    icon: ICON,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  win.setMenuBarVisibility(false);
  win.webContents.on("did-fail-load", (_e, code, desc) => log(`did-fail-load ${code} ${desc}`));
  win.webContents.on("render-process-gone", (_e, details) => log(`render-process-gone ${details.reason}`));
  win.once("ready-to-show", () => {
    log("ready-to-show");
    win.show();
    win.focus();
  });
  // لا تُترك نافذة مخفية أبداً
  setTimeout(() => {
    if (win && !win.isDestroyed() && !win.isVisible()) win.show();
  }, 4000);
  win.on("closed", () => {
    win = null;
  });
  log(`window created payload=${fs.existsSync(PAYLOAD)}`);
  win.loadFile(path.join(__dirname, "index.html"));
}

// وضع CI: يشغّل التثبيت إلى مجلد اختبار، ويلتقط لقطات لكل شاشة، ثم يكتب تقريراً.
async function runCi() {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const shots = process.env.PRO_SALES_INSTALLER_SHOTS || path.join(app.getPath("temp"), "pro-sales-installer-shots");
  const parent = process.env.PRO_SALES_INSTALLER_CI_DEST || path.join(app.getPath("temp"), "pro-sales-installer-test");
  fs.mkdirSync(shots, { recursive: true });
  const report = { ok: false, steps: [], error: "" };
  const shot = async name => {
    await wait(300);
    const image = await win.webContents.capturePage();
    fs.writeFileSync(path.join(shots, `${name}.png`), image.toPNG());
    report.steps.push(name);
  };
  const goPage = page => win.webContents.executeJavaScript(`window.__goto(${JSON.stringify(page)})`);
  const watchdog = setTimeout(() => app.exit(3), 15 * 60 * 1000);
  try {
    await wait(1000);
    await shot("01-splash");
    await goPage("welcome");
    await wait(900);
    await shot("02-welcome");
    await wait(4300);
    await shot("03-welcome-slide2");
    await goPage("options");
    await wait(700);
    await shot("04-options");
    await goPage("progress");
    const running = install({ parent, desktop: false, startMenu: false, register: false }, emit);
    await wait(1800);
    await shot("05-progress");
    const res = await running;
    report.dir = res.dir;
    report.copyMs = res.copyMs;
    report.expected = listFiles(PAYLOAD).length;
    report.actual = listFiles(res.dir).length;
    report.exeBytes = fs.statSync(path.join(res.dir, APP_EXE)).size;
    report.reduceMotion = await win.webContents.executeJavaScript("matchMedia('(prefers-reduced-motion: reduce)').matches");
    await goPage("splash2");
    await wait(900);
    await shot("06-done");
    report.ok = report.actual === report.expected && report.exeBytes > 1000000;
  } catch (error) {
    report.error = String(error?.stack || error);
  } finally {
    clearTimeout(watchdog);
    fs.writeFileSync(path.join(shots, "report.json"), JSON.stringify(report, null, 2));
    app.exit(report.ok ? 0 : 1);
  }
}

app.setAppUserModelId("com.cashyou.pos.setup");
app.on("window-all-closed", () => app.quit());
app.whenReady().then(() => {
  if (!gotLock) return;
  registerIpc();
  createWindow();
  if (CI) win.webContents.once("did-finish-load", () => runCi());
});
if (!gotLock) app.quit();
