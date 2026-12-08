// اختبار قفل الإعدادات الفنية على الخادم، ومسح كل البيانات.
// التشغيل: خادم على TEST_BASE_URL، وقاعدة اختبار DATABASE_URL (تُفحص فيها الجداول بعد المسح). يُشغَّل آخر الاختبارات لأنه يمسح كل شيء.
//   node tests/api-support-wipe.mjs
import pg from "pg";
const BASE = process.env.TEST_BASE_URL || "http://127.0.0.1:3000";
const DB_URL = process.env.DATABASE_URL || "postgresql://postgres:postgres@127.0.0.1:5432/app_db";
let cookie = "";
const results = [];
function check(name, cond, extra = "") { results.push(!!cond); console.log(`${cond ? "PASS" : "FAIL"} ${name} ${extra}`); }
async function act(action, payload = {}) {
  const res = await fetch(BASE + "/api/erp", { method: "POST", headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify({ action, ...payload }) });
  const sc = res.headers.get("set-cookie"); if (sc && sc.includes("cashyou_session=")) cookie = sc.split(";")[0];
  return { status: res.status, data: await res.json().catch(() => ({})) };
}
async function get(path) { const res = await fetch(BASE + path, { headers: cookie ? { Cookie: cookie } : {} }); return { status: res.status, data: await res.json().catch(() => ({})) }; }

const db = new pg.Client({ connectionString: DB_URL }); await db.connect();
const tag = Date.now().toString(36);

await act("setupFirstUser", { name: "م. وائل الجمال", username: "admin", password: "ProSales2026" });
const login = await act("login", { username: "admin", password: "ProSales2026" });
check("admin login", login.status === 200, `status=${login.status}`);

// 1) الإعدادات الفنية مقفلة
const noCode = await act("saveSettings", { settings: { printAgentUrl: "http://evil.example:9100" } });
check("technical setting rejected without support code", noCode.status === 403, `status=${noCode.status}`);
const badCode = await act("saveSettings", { settings: { whatsappEnabled: true, publicBaseUrl: "https://shop.example.com" }, supportCode: "abc.def", installation: "DEVICE1" });
check("technical setting rejected with bad support code", badCode.status === 403, `status=${badCode.status}`);
const check1 = await act("supportCheck", { supportCode: "abc.def", installation: "DEVICE1" });
check("supportCheck rejects bad code", check1.status === 403, `status=${check1.status}`);
const same = await act("saveSettings", { settings: { printAgentUrl: "http://127.0.0.1:9100" } });
check("unchanged technical value saved without code", same.status === 200, `status=${same.status}`);
const normal = await act("saveSettings", { settings: { storeName: `متجر ${tag}` } });
check("business settings still saved without code", normal.status === 200, `status=${normal.status}`);
const cfg = (await get("/api/erp")).data.settings || {};
check("technical setting stored unchanged", cfg.printAgentUrl === "http://127.0.0.1:9100" && !cfg.whatsappEnabled, JSON.stringify({ p: cfg.printAgentUrl, w: cfg.whatsappEnabled }));

// 2) بيانات للمسح
const prod = await act("saveProduct", { sku: `W-${tag}`, name: "صنف للمسح", category: "اختبار", unit: "قطعة", cost: 5, price: 9, wholesalePrice: 7, stock: 10, minStock: 1, expiry: null, warehouse: "رئيسي" });
check("product created before wipe", prod.status === 200, `status=${prod.status}`);
await act("saveParty", { type: "customer", name: `عميل مسح ${tag}`, openingBalance: 0, creditLimit: 0 });

// 3) المسح: كلمة المرور والعبارة لازمان
const wrongPass = await act("wipeData", { password: "WrongPass123", confirm: "حذف كل البيانات" });
check("wipe rejects wrong password", wrongPass.status === 403, `status=${wrongPass.status}`);
const wrongPhrase = await act("wipeData", { password: "ProSales2026", confirm: "حذف" });
check("wipe rejects wrong confirmation phrase", wrongPhrase.status === 400, `status=${wrongPhrase.status}`);
const wiped = await act("wipeData", { password: "ProSales2026", confirm: "حذف كل البيانات" });
check("wipe succeeds with password and phrase", wiped.status === 200 && wiped.data.result?.wiped === true, `status=${wiped.status}`);

const counts = await db.query(`select (select count(*) from cy_products)::int p, (select count(*) from cy_parties)::int a, (select count(*) from cy_invoices)::int i, (select count(*) from cy_users)::int u, (select count(*) from cy_sessions)::int s`);
const c = counts.rows[0];
check("products, parties, invoices, users, sessions are empty", c.p === 0 && c.a === 0 && c.i === 0 && c.u === 0 && c.s === 0, JSON.stringify(c));
const after = await db.query("select data from cy_settings where id = 1");
const sd = after.rows[0]?.data || {};
check("store name reset to default", sd.storeName === "متجر الخير", `storeName=${sd.storeName}`);
check("technical settings kept after wipe", sd.printAgentUrl === "http://127.0.0.1:9100", `printAgentUrl=${sd.printAgentUrl}`);
const boot = await get("/api/erp");
check("app asks for first-time setup after wipe", boot.status === 401 && boot.data.setupRequired === true, `status=${boot.status}`);

// 4) إعادة الإنشاء: المدير الجديد يعمل، والكتالوج لا يعود تلقائياً
cookie = "";
await act("setupFirstUser", { name: "مدير جديد", username: "admin", password: "ProSales2026" });
const relogin = await act("login", { username: "admin", password: "ProSales2026" });
check("new admin can log in after wipe", relogin.status === 200, `status=${relogin.status}`);
const productCount = await db.query("select count(*)::int n from cy_products");
check("sample catalog not restored after wipe", productCount.rows[0].n === 0, `products=${productCount.rows[0].n}`);

await db.end();
const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
