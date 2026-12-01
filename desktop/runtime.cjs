"use strict";
// منطق التشغيل المشترك بين Electron (main.cjs) وفحص الاختبار (selftest.mjs).
// لا يعتمد على Electron، فيمكن تشغيله بـ node مباشرة للتحقق منه.
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");
const crypto = require("node:crypto");
const { spawn, execFile } = require("node:child_process");

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

// تشغيل كمسؤول: PostgreSQL يرفض العمل بصلاحيات المسؤول (Administrator).
// مستوى السلامة "High" (S-1-16-12288) يظهر في `whoami /groups` فقط عندما تكون العملية مرفوعة الصلاحيات، ومعرّف SID لا يتغير بلغة النظام.
function isElevatedOutput(text) {
  return String(text).includes("S-1-16-12288");
}

function isElevated() {
  if (process.platform !== "win32") return Promise.resolve(false);
  return new Promise(resolve => {
    execFile("whoami", ["/groups"], { windowsHide: true, timeout: 10000 }, (error, stdout) => {
      if (error) return resolve(false);
      resolve(isElevatedOutput(stdout));
    });
  });
}

// آخر أسطر ملف السجل، تُضاف إلى رسائل الخطأ لتشخيص الفشل على الجهاز الفعلي.
function tailFile(file, lines = 40) {
  try {
    return fs.readFileSync(file, "utf8").split(/\r?\n/).filter(Boolean).slice(-lines).join("\n");
  } catch {
    return "(لا يوجد سجل)";
  }
}

// كلمة سر PostgreSQL المحلية: تُنشأ مرة واحدة وتُحفظ في مجلد بيانات المستخدم.
function loadOrCreateSecret(file) {
  if (fs.existsSync(file)) return fs.readFileSync(file, "utf8").trim();
  const secret = crypto.randomBytes(24).toString("hex");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, secret, { mode: 0o600 });
  return secret;
}

// يشغّل PostgreSQL المضمّن على 127.0.0.1 فقط، ويهيّئ المجلد عند أول تشغيل، وينشئ قاعدة البيانات إن لم تكن موجودة.
async function startPostgres({ dataDir, port, password, database, logFile }) {
  const { default: EmbeddedPostgres } = await import("embedded-postgres");
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  const logs = fs.createWriteStream(logFile, { flags: "a" });
  const recent = [];
  const remember = message => { recent.push(String(message).trim()); if (recent.length > 40) recent.shift(); logs.write(`${message}\n`); };
  // مجلد بيانات ناقص (توقف أثناء التهيئة) لا يصلح للتشغيل؛ نعيد تهيئته
  if (fs.existsSync(dataDir) && !fs.existsSync(path.join(dataDir, "PG_VERSION"))) fs.rmSync(dataDir, { recursive: true, force: true });
  const pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    port,
    user: "postgres",
    password,
    authMethod: "password",
    persistent: true,
    onLog: message => remember(`[pg] ${message}`),
    onError: message => remember(`[pg:error] ${message}`),
  });
  try {
    if (!fs.existsSync(path.join(dataDir, "PG_VERSION"))) await pg.initialise();
    await pg.start();
  } catch (error) {
    const reason = error instanceof Error ? error.message : "انتهت العملية مبكراً";
    throw new Error(`تعذّر تشغيل PostgreSQL: ${reason}\n${recent.join("\n")}`);
  }
  const client = pg.getPgClient("postgres", "127.0.0.1");
  await client.connect();
  try {
    const { rows } = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [database]);
    // template1 يرث ترميز Windows (WIN1252) فلا يُخزَّن العربي، لذلك ننشئ من template0 بترميز UTF8.
    // الترتيب C: مستقر على كل الأنظمة ولا يعتمد على حزم لغة مثبّتة في الجهاز.
    if (!rows.length) await client.query(`CREATE DATABASE "${database}" ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C' TEMPLATE template0`);
  } finally {
    await client.end();
  }
  return {
    url: `postgres://postgres:${encodeURIComponent(password)}@127.0.0.1:${port}/${database}`,
    stop: () => pg.stop(),
  };
}

// يشغّل خادم Next.js المجمّع. في Electron نستخدم وضع Node المدمج عبر ELECTRON_RUN_AS_NODE.
function startServer({ serverDir, port, databaseUrl, logFile, execPath = process.execPath }) {
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  const logs = fs.createWriteStream(logFile, { flags: "a" });
  const child = spawn(execPath, [path.join(serverDir, "server.js")], {
    cwd: serverDir,
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      NODE_ENV: "production",
      NEXT_TELEMETRY_DISABLED: "1",
      PORT: String(port),
      HOSTNAME: "127.0.0.1",
      DATABASE_URL: databaseUrl,
      CASHYOU_AUTO_MIGRATE: "1",
      MIGRATIONS_DIR: path.join(serverDir, "drizzle"),
    },
  });
  child.stdout.pipe(logs);
  child.stderr.pipe(logs);
  return child;
}

// ينتظر حتى يستجيب الخادم، ويتوقف إن مات الخادم أثناء الانتظار.
async function waitForHttp(url, { timeoutMs = 120000, isAlive = () => true } = {}) {
  const deadline = Date.now() + timeoutMs;
  let last = "لا استجابة";
  while (Date.now() < deadline) {
    if (!isAlive()) throw new Error("توقّف خادم التطبيق أثناء التشغيل");
    try {
      const response = await fetch(url);
      if (response.ok) return;
      last = `HTTP ${response.status}`;
    } catch (error) {
      last = error instanceof Error ? error.message : String(error);
    }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  throw new Error(`انتهت مهلة تشغيل الخادم (${last})`);
}

module.exports = { freePort, loadOrCreateSecret, startPostgres, startServer, waitForHttp, tailFile, isElevated, isElevatedOutput };
