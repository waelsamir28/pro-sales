// اختبار التحميل السريع: البيانات الأولية تحمل آخر 60 يوماً فقط، والبيانات الأقدم تُطلب بعروض مستقلة.
// كما يتحقق من أن الإعدادات لا تمدّد الترخيص يدوياً.
// التشغيل: خادم على TEST_BASE_URL (افتراضي http://127.0.0.1:3000) وقاعدة نظيفة DATABASE_URL (تُعدَّل فيها تواريخ الفواتير للاختبار)
//   node tests/api-views.mjs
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

// 1) لا يمكن تمديد الترخيص من الإعدادات
await act("saveSettings", { settings: { storeName: "متجر اختبار", licenseExpires: "2099-01-01", licenseDevice: "hack", licensePlan: "lifetime", licenseActivatedAt: "2099-01-01" } });
const boot0 = await get("/api/erp");
const cfg = boot0.data.settings || {};
check("saveSettings cannot set licenseExpires", cfg.licenseExpires !== "2099-01-01", `expires=${cfg.licenseExpires}`);
check("saveSettings cannot set licenseDevice/licensePlan", cfg.licenseDevice !== "hack" && cfg.licensePlan !== "lifetime", JSON.stringify({ d: cfg.licenseDevice, p: cfg.licensePlan }));

// 2) بيانات تجريبية: فاتورة حديثة، وفاتورة قديمة مسددة بالكامل (قبل 120 يوماً)
const prod = await act("saveProduct", { sku: `V-${tag}`, name: "صنف عروض", category: "اختبار", unit: "قطعة", cost: 10, price: 20, wholesalePrice: 15, stock: 500, minStock: 1, expiry: null, warehouse: "رئيسي" });
const productId = prod.data.result?.id;
const party = await act("saveParty", { type: "customer", name: `عميل عروض ${tag}`, openingBalance: 0, creditLimit: 100000 });
const partyId = party.data.result;
const recent = await act("saveInvoice", { type: "sale", partyId, items: [{ productId, quantity: 3, price: 20, cost: 10, unit: "قطعة", unitFactor: 1 }], paid: 60, paymentMethod: "نقدي", paymentRef: "" });
const recentNo = recent.data.result?.number;
check("recent sale created", recent.status === 200 && recentNo, `status=${recent.status}`);
const old = await act("saveInvoice", { type: "sale", partyId, items: [{ productId, quantity: 2, price: 20, cost: 10, unit: "قطعة", unitFactor: 1 }], paid: 40, paymentMethod: "نقدي", paymentRef: "" });
const oldId = old.data.result?.id, oldNo = old.data.result?.number;
await db.query("update cy_invoices set created_at = now() - interval '120 days' where id = $1", [oldId]);
await db.query("update cy_ledger set created_at = now() - interval '120 days' where invoice_id = $1", [oldId]);

// 3) التحميل الأولي: الحديثة موجودة، والمسددة القديمة غير موجودة
const boot = await get("/api/erp");
const bi = boot.data.invoices || [];
check("bootstrap has recent invoice", bi.some(i => i.number === recentNo));
check("bootstrap omits old fully-paid invoice", !bi.some(i => i.number === oldNo));
check("bootstrap ledger is empty (loaded on demand)", Array.isArray(boot.data.ledger) && boot.data.ledger.length === 0);
check("bootstrap sends historyFrom and lastInvoiceNumber", typeof boot.data.historyFrom === "string" && Number(boot.data.lastInvoiceNumber) >= oldNo, JSON.stringify({ h: boot.data.historyFrom, l: boot.data.lastInvoiceNumber }));

// 4) العروض المستقلة
const day = new Date(Date.now() - 130 * 86400000).toISOString().slice(0, 10);
const todayKey = new Date().toISOString().slice(0, 10);
const hist = await get(`/api/erp?view=history&from=${day}&to=${todayKey}`);
check("history view returns old invoice for its range", (hist.data.invoices || []).some(i => i.number === oldNo), `status=${hist.status}`);
check("history view returns its items", (hist.data.invoiceItems || []).some(i => i.invoiceId === oldId));
const bad = await get("/api/erp?view=history&from=2026-13-40&to=2026-01-01");
check("history view rejects bad dates", bad.status === 400, `status=${bad.status}`);
const items = await get(`/api/erp?view=invoiceItems&invoiceId=${oldId}`);
check("invoiceItems view returns items of old invoice", Array.isArray(items.data) && items.data.length === 1 && items.data[0].quantity === 2, `status=${items.status}`);
const ledger = await get(`/api/erp?view=ledger&partyId=${partyId}`);
check("ledger view returns full party ledger", Array.isArray(ledger.data) && ledger.data.length >= 4, `rows=${ledger.data?.length}`);
const search = await get(`/api/erp?view=invoiceSearch&q=${oldNo}`);
check("invoiceSearch finds old invoice by number", Array.isArray(search.data) && search.data.some(i => i.number === oldNo));
const byName = await get(`/api/erp?view=invoiceSearch&q=${encodeURIComponent(`عميل عروض ${tag}`)}`);
check("invoiceSearch finds invoices by party name", Array.isArray(byName.data) && byName.data.length >= 2);
const inject = await get(`/api/erp?view=invoiceSearch&q=${encodeURIComponent("%")}`);
check("invoiceSearch escapes wildcard characters", Array.isArray(inject.data) && inject.data.length === 0, `rows=${inject.data?.length}`);

await db.end();
const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
