// فحص تشغيل ذاتي لنسخة سطح المكتب بدون Electron: PostgreSQL مضمّن + ترحيل + خادم Next + تسجيل دخول.
// الاستخدام بعد: node desktop/build.mjs --prepare-only
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const require = createRequire(import.meta.url);
const runtime = require("./runtime.cjs");
const { Client } = require("pg");

const root = path.resolve(import.meta.dirname, "..");
const serverDir = path.join(root, "desktop-build", "server");
const dataRoot = fs.mkdtempSync(path.join(os.tmpdir(), "cashyou-selftest-"));
const logDir = path.join(dataRoot, "logs");
const results = [];
const check = (name, ok, extra = "") => { results.push(!!ok); console.log(`${ok ? "PASS" : "FAIL"} ${name} ${extra}`); };

const password = runtime.loadOrCreateSecret(path.join(dataRoot, "db-secret.txt"));
const pg = await runtime.startPostgres({
  dataDir: path.join(dataRoot, "pgdata"),
  port: await runtime.freePort(),
  password,
  database: "cash_you",
  logFile: path.join(logDir, "postgres.log"),
});
check("embedded postgres started", pg.url.includes("/cash_you"));

const appPort = await runtime.freePort();
const server = runtime.startServer({ serverDir, port: appPort, databaseUrl: pg.url, logFile: path.join(logDir, "server.log") });
let exitCode = null;
server.on("exit", code => { exitCode = code ?? -1; });
const base = `http://127.0.0.1:${appPort}`;

try {
  await runtime.waitForHttp(`${base}/api/health`, { isAlive: () => exitCode === null, timeoutMs: 180000 });
  check("health after startup migrations", true);

  const client = new Client({ connectionString: pg.url });
  await client.connect();
  const tables = await client.query("select count(*)::int as n from information_schema.tables where table_schema='public'");
  const applied = await client.query("select count(*)::int as n from drizzle.__drizzle_migrations");
  await client.end();
  check("all tables created (22 + import runs)", tables.rows[0].n === 23, `tables=${tables.rows[0].n}`);
  check("both migrations recorded", applied.rows[0].n === 2, `applied=${applied.rows[0].n}`);

  const login = await fetch(`${base}/api/erp`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "login", username: "admin", password: "1234" }),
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
} finally {
  if (exitCode === null) {
    server.kill();
    await new Promise(resolve => setTimeout(resolve, 1500));
  }
  await pg.stop();
  console.log(`\nlogs: ${logDir}`);
}

const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
