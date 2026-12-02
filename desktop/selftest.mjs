// فحص تشغيل ذاتي لنسخة سطح المكتب بدون Electron: PostgreSQL مضمّن + ترحيل + خادم Next + تسجيل دخول.
// الاستخدام بعد: node desktop/build.mjs --prepare-only
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);
const { Client } = require("pg");

const root = path.resolve(import.meta.dirname, "..");
// الوسائط: [مجلد السجلات] [مجلد resources للنسخة المحزومة (اختياري)] [ملف exe المحزوم (اختياري)]
// بدونها نختبر desktop-build؛ ومع الوسائط نختبر النسخة المحزومة نفسها بالظرف الذي يعمل فيه المستخدم
// (خادم Next يُشغَّل بملف exe عبر ELECTRON_RUN_AS_NODE، لا بـ node النظام).
const packagedRoot = process.argv[3] || "";
const execPath = process.argv[4] || process.execPath;
const runtime = require(packagedRoot ? path.join(packagedRoot, "app", "runtime.cjs") : path.join(root, "desktop-build", "app", "runtime.cjs"));
const serverDir = packagedRoot ? path.join(packagedRoot, "server") : path.join(root, "desktop-build", "server");
// المسار يُمرَّر وسيطاً (أو CASHYOU_SELFTEST_DIR) ليُكتب فيه السجل ويُرفع كـ artifact
const dataRoot = process.argv[2] || process.env.CASHYOU_SELFTEST_DIR || fs.mkdtempSync(path.join(os.tmpdir(), "cashyou-selftest-"));
fs.mkdirSync(dataRoot, { recursive: true });
const logDir = path.join(dataRoot, "logs");
const results = [];
const EXPECTED_TABLES = 30;
const EXPECTED_MIGRATIONS = fs.readdirSync(path.join(root, "drizzle")).filter(file => file.endsWith(".sql")).length;
const check = (name, ok, extra = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${name} ${extra}`); };

// رسالة الخطأ تُعرض كـ annotation في GitHub Actions (قابلة للقراءة عبر API) مع آخر أسطر السجلات
const annotate = text => String(text).replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A").slice(0, 8000);
let pg = null;
let server = null;
let exitCode = null;
let base = "";
try {
  const password = runtime.loadOrCreateSecret(path.join(dataRoot, "db-secret.txt"));
  pg = await runtime.startPostgres({
    dataDir: path.join(dataRoot, "pgdata"),
    port: await runtime.freePort(),
    password,
    database: "cash_you",
    logFile: path.join(logDir, "postgres.log"),
  });
  check("embedded postgres started", pg.url.includes("/cash_you"));
  check("process is not elevated (PostgreSQL requires it)", !(await runtime.isElevated()));

  const appPort = await runtime.freePort();
  server = runtime.startServer({ serverDir, port: appPort, databaseUrl: pg.url, logFile: path.join(logDir, "server.log"), execPath });
  server.on("exit", code => { exitCode = code ?? -1; });
  base = `http://127.0.0.1:${appPort}`;
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.log(`FAIL startup ${message}`);
  console.log(`::error title=Self-test startup failed::${annotate(message)}`);
  process.exit(1);
}

try {
  await runtime.waitForHttp(`${base}/api/health`, { isAlive: () => exitCode === null, timeoutMs: 180000 }).catch(error => {
    throw new Error(`${error.message}\n--- server.log ---\n${runtime.tailFile(path.join(logDir, "server.log"))}`);
  });
  check("health after startup migrations", true);

  const client = new Client({ connectionString: pg.url });
  await client.connect();
  const tables = await client.query("select count(*)::int as n from information_schema.tables where table_schema='public'");
  const applied = await client.query("select count(*)::int as n from drizzle.__drizzle_migrations");
  const enc = await client.query("select pg_encoding_to_char(encoding) as enc from pg_database where datname = 'cash_you'");
  const arabic = await client.query("select 'كاش يو' as t");
  check("database encoding is UTF8", enc.rows[0].enc === "UTF8", `enc=${enc.rows[0].enc}`);
  check("arabic text round-trips", arabic.rows[0].t === "كاش يو");
  await client.end();
  // عدد الجداول يتغيّر مع كل ترحيل جديد: حدّثه مع الجداول الجديدة (30 بعد الترحيل 0004)
  check("all tables created (30)", tables.rows[0].n === EXPECTED_TABLES, `tables=${tables.rows[0].n}`);
  // عدد الترحيلات المسجّلة = عدد ملفات drizzle/*.sql في المستودع (لا قيمة ثابتة حتى لا تنكسر مع كل ترحيل)
  check("all migrations recorded", applied.rows[0].n === EXPECTED_MIGRATIONS, `applied=${applied.rows[0].n} expected=${EXPECTED_MIGRATIONS}`);

  // أول تشغيل: إنشاء المدير قبل الدخول (لا مستخدمون افتراضيون)
  await fetch(`${base}/api/erp`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "setupFirstUser", name: "م. وائل الجمال", username: "admin", password: "ProSales2026" }),
  });
  const login = await fetch(`${base}/api/erp`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "login", username: "admin", password: "ProSales2026" }),
  });
  const cookie = (login.headers.get("set-cookie") || "").split(";")[0];
  check("login admin", login.status === 200 && cookie.startsWith("cashyou_session="), `status=${login.status}`);

  const summary = await fetch(`${base}/api/erp?view=summary`, { headers: { cookie } });
  const body = summary.ok ? await summary.json() : {};
  check("summary after login", summary.status === 200 && typeof body.todaySales === "number", `status=${summary.status}`);

  const page = await fetch(`${base}/`);
  check("home page renders", page.status === 200 && (await page.text()).includes("<html"));
  const display = await fetch(`${base}/display`);
  check("customer display route", display.status === 200);
  const staticAsset = await fetch(`${base}/icon.svg`);
  check("public assets served", staticAsset.status === 200);
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  results.push(false);
  console.log(`FAIL ${message.split("\n")[0]}`);
  console.log(`::error title=Self-test failed::${annotate(message + "\n--- postgres.log ---\n" + runtime.tailFile(path.join(logDir, "postgres.log"), 25))}`);
} finally {
  if (exitCode === null && server) {
    server.kill();
    await new Promise(resolve => setTimeout(resolve, 1500));
  }
  if (pg) await pg.stop().catch(() => undefined);
  console.log(`\nlogs: ${logDir}`);
}

const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length && results.length > 0 ? 0 : 1);
