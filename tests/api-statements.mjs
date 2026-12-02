// اختبار سباق كشوف الحساب: طلبات متزامنة يجب ألا ترسل الكشف إلا مرة واحدة في الشهر.
// التشغيل: خادم يعمل على TEST_BASE_URL، وقاعدة بيانات TEST_DATABASE_URL (افتراضي app_db المحلية): node tests/api-statements.mjs
import pg from "pg";
const BASE = process.env.TEST_BASE_URL || "http://127.0.0.1:3000";
const DB = process.env.TEST_DATABASE_URL || "postgresql://postgres:postgres@127.0.0.1:5432/app_db";
let cookie = "";
async function act(action, payload = {}) {
  const res = await fetch(BASE + "/api/erp", { method: "POST", headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify({ action, ...payload }) });
  const sc = res.headers.get("set-cookie"); if (sc && sc.includes("cashyou_session=")) cookie = sc.split(";")[0];
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
const client = new pg.Client({ connectionString: DB }); await client.connect();
let failed = 0; const check = (name, ok, extra = "") => { if (!ok) failed++; console.log(`${ok ? "PASS" : "FAIL"} ${name} ${extra}`); };

const login = await act("login", { username: "admin", password: "ProSales2026" });
check("admin login", login.status === 200);

// عميلان برصيد وهاتف، وعميل بدون رصيد
const tag = Date.now().toString(36);
await act("saveParty", { type: "customer", name: "كشف " + tag + "-1", phone: "01011111111", address: "a", creditLimit: 0, openingBalance: 150 });
await act("saveParty", { type: "customer", name: "كشف " + tag + "-2", phone: "01022222222", address: "b", creditLimit: 0, openingBalance: 80 });
await act("saveParty", { type: "customer", name: "كشف " + tag + "-3", phone: "01033333333", address: "c", creditLimit: 0, openingBalance: 0 });

// اضبط يوم الكشف ليكون اليوم، وامسح علامة الشهر
await act("saveSettings", { settings: { statementDay: 1 } });
const before = await client.query("select count(*)::int as n from cy_notifications where related_type = 'statement'");
await client.query("update cy_settings set data = data - 'lastStatementMonth' where id = 1");
const due = await client.query("select count(*)::int as n from cy_parties where type = 'customer' and active = true and balance <> 0 and phone <> ''");

// عشرة طلبات متزامنة لقراءة الشاشات الجديدة
await Promise.all(Array.from({ length: 10 }, () => fetch(BASE + "/api/erp?view=extras", { headers: { Cookie: cookie } }).then(r => r.status)));
await new Promise(r => setTimeout(r, 300));

const after = await client.query("select count(*)::int as n from cy_notifications where related_type = 'statement'");
const sent = after.rows[0].n - before.rows[0].n;
check("statements queued exactly once for all due customers", sent === due.rows[0].n, `queued=${sent} due=${due.rows[0].n}`);
const again = await fetch(BASE + "/api/erp?view=extras", { headers: { Cookie: cookie } }).then(r => r.status);
const afterAgain = await client.query("select count(*)::int as n from cy_notifications where related_type = 'statement'");
check("second read in same month adds nothing", afterAgain.rows[0].n === after.rows[0].n && again === 200, `status=${again}`);
await act("saveSettings", { settings: { statementDay: 0 } });
await client.end();
console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
