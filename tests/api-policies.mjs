// اختبار تكامل: مدة المرتجع وموافقة المدير، فحص الفاتورة الأصلية، تصنيف العملاء، واستحقاقات الموردين.
// التشغيل: خادم يعمل على TEST_BASE_URL (افتراضي http://127.0.0.1:3000) وقاعدة بيانات DATABASE_URL (لتعديل تاريخ الفواتير للاختبار)
//   node tests/api-policies.mjs
import pg from "pg";
const BASE = process.env.TEST_BASE_URL || "http://127.0.0.1:3000";
const DB_URL = process.env.DATABASE_URL || "postgresql://postgres:postgres@127.0.0.1:5432/app_db";
const results = [];
function check(name, cond, extra = "") { results.push(!!cond); console.log(`${cond ? "PASS" : "FAIL"} ${name} ${extra}`); }

function session() {
  let cookie = "";
  async function call(method, path, body) {
    const res = await fetch(BASE + path, { method, headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const sc = res.headers.get("set-cookie");
    if (sc && sc.includes("cashyou_session=")) cookie = sc.split(";")[0];
    const json = await res.json().catch(() => ({}));
    return { status: res.status, data: json };
  }
  return { act: (action, payload = {}) => call("POST", "/api/erp", { action, ...payload }), get: path => call("GET", path) };
}

const tag = Date.now().toString(36);
const db = new pg.Client({ connectionString: DB_URL });
await db.connect();
const cairoToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit" });
const dayKey = offset => cairoToday.format(new Date(Date.now() + offset * 86400000));
async function backdate(invoiceId, days) { await db.query("update cy_invoices set created_at = now() - ($2::int * interval '1 day') where id = $1", [invoiceId, days]); }

const admin = session();
await admin.act("setupFirstUser", { name: "م. وائل الجمال", username: "admin", password: "ProSales2026" });
const login = await admin.act("login", { username: "admin", password: "ProSales2026" });
check("admin login", login.status === 200, `status=${login.status}`);
const s0 = await admin.act("saveSettings", { settings: { returnDays: 14, vipThreshold: 100, customerInactiveDays: 90 } });
check("saveSettings stores return/VIP/inactive settings", s0.status === 200, `status=${s0.status}`);
const cfg = (await admin.get("/api/erp")).data.settings;
check("settings read back", cfg.returnDays === 14 && cfg.vipThreshold === 100 && cfg.customerInactiveDays === 90, JSON.stringify({ r: cfg.returnDays, v: cfg.vipThreshold, i: cfg.customerInactiveDays }));

// أصناف وعملاء
const sku = `POL-${tag}`;
const prod = await admin.act("saveProduct", { sku, name: "صنف سياسات", category: "اختبار", unit: "قطعة", cost: 40, price: 60, wholesalePrice: 50, stock: 100, minStock: 1, expiry: null, warehouse: "رئيسي" });
const productId = prod.data.result?.id;
check("product created", prod.status === 200 && productId, `status=${prod.status}`);
const item = (quantity, price = 60) => [{ productId, quantity, price, cost: 40, unit: "قطعة", unitFactor: 1 }];
async function customer(name) { const r = await admin.act("saveParty", { type: "customer", name: `${name} ${tag}`, openingBalance: 0, creditLimit: 100000 }); return r.data.result; }
const cust = await customer("عميل سياسة");
const vipCust = await customer("عميل VIP");
const oldCust = await customer("عميل متوقف");
const smallCust = await customer("عميل عادي");

// بيع حديث للعميل الأساسي
const sale = await admin.act("saveInvoice", { type: "sale", partyId: cust, items: item(2), paid: 120, paymentMethod: "نقدي" });
const saleNo = sale.data.result?.number;
check("sale created", sale.status === 200 && saleNo, `status=${sale.status} ${JSON.stringify(sale.data).slice(0, 120)}`);

// فحص الفاتورة الأصلية
const found = await admin.get(`/api/erp?view=returnCheck&number=${saleNo}`);
check("returnCheck finds recent sale inside window", found.data.found === true && found.data.withinPolicy === true && found.data.returnDays === 14, JSON.stringify(found.data));
const missing = await admin.get("/api/erp?view=returnCheck&number=999999999");
check("returnCheck unknown number not found", missing.data.found === false);

// مرتجع بدون فاتورة أصلية مرفوض
const noOriginal = await admin.act("saveInvoice", { type: "sale-return", partyId: cust, items: item(1), paid: 60, paymentMethod: "نقدي" });
check("return without original invoice rejected", noOriginal.status === 400, `status=${noOriginal.status}`);
const wrongParty = await admin.act("saveInvoice", { type: "sale-return", partyId: smallCust, originalInvoiceNumber: saleNo, items: item(1), paid: 60, paymentMethod: "نقدي" });
check("return on another customer rejected", wrongParty.status === 400, `status=${wrongParty.status}`);

// مرتجع داخل المدة يُقبل، ويحفظ رابط الفاتورة الأصلية
const goodReturn = await admin.act("saveInvoice", { type: "sale-return", partyId: cust, originalInvoiceNumber: saleNo, items: item(1), paid: 60, paymentMethod: "نقدي" });
check("return inside window accepted", goodReturn.status === 200 && goodReturn.data.result?.type === "sale-return", `status=${goodReturn.status}`);
const linked = await db.query("select original_invoice_id from cy_invoices where id = $1", [goodReturn.data.result?.id]);
check("return stores original invoice link", linked.rows[0]?.original_invoice_id === sound(found.data.id), JSON.stringify(linked.rows[0]));

// فاتورة قديمة (أكثر من 14 يوم): الكاشير يحتاج موافقة مدير
const oldSale = await admin.act("saveInvoice", { type: "sale", partyId: oldCust, items: item(1), paid: 60, paymentMethod: "نقدي" });
const oldNo = oldSale.data.result?.number;
await backdate(oldSale.data.result?.id, 30);
const oldCheck = await admin.get(`/api/erp?view=returnCheck&number=${oldNo}`);
check("returnCheck marks old sale outside window", oldCheck.data.withinPolicy === false && oldCheck.data.ageDays >= 29, JSON.stringify(oldCheck.data));

const cashierName = `cashier_${tag}`;
const cu = await admin.act("saveUser", { username: cashierName, name: "كاشير اختبار", password: "Cashier2026", role: "cashier", permissions: ["sale", "sale-return", "customers"] });
check("cashier user created", cu.status === 200, `status=${cu.status}`);
const cashier = session();
const cl = await cashier.act("login", { username: cashierName, password: "Cashier2026" });
check("cashier login", cl.status === 200, `status=${cl.status}`);
const lateNoMgr = await cashier.act("saveInvoice", { type: "sale-return", partyId: oldCust, originalInvoiceNumber: oldNo, items: item(1), paid: 60, paymentMethod: "نقدي" });
check("late return by cashier needs manager approval", lateNoMgr.status === 403, `status=${lateNoMgr.status}`);
const badMgr = await cashier.act("saveInvoice", { type: "sale-return", partyId: oldCust, originalInvoiceNumber: oldNo, items: item(1), paid: 60, paymentMethod: "نقدي", managerUsername: "admin", managerPassword: "wrong-pass" });
check("wrong manager password rejected", badMgr.status === 403, `status=${badMgr.status}`);
const cashierMgr = await admin.act("saveUser", { username: `notmgr_${tag}`, name: "ليس مديراً", password: "Cashier2026", role: "cashier", permissions: ["sale"] });
const notAdminApprover = await cashier.act("saveInvoice", { type: "sale-return", partyId: oldCust, originalInvoiceNumber: oldNo, items: item(1), paid: 60, paymentMethod: "نقدي", managerUsername: `notmgr_${tag}`, managerPassword: "Cashier2026" });
check("non-admin cannot approve late return", notAdminApprover.status === 403 && cashierMgr.status === 200, `status=${notAdminApprover.status}`);
const lateOk = await cashier.act("saveInvoice", { type: "sale-return", partyId: oldCust, originalInvoiceNumber: oldNo, items: item(1), paid: 60, paymentMethod: "نقدي", managerUsername: "admin", managerPassword: "ProSales2026" });
check("late return accepted with admin approval", lateOk.status === 200, `status=${lateOk.status} ${JSON.stringify(lateOk.data).slice(0, 120)}`);

// تصنيف العملاء
const vipSale = await admin.act("saveInvoice", { type: "sale", partyId: vipCust, items: item(3), paid: 180, paymentMethod: "نقدي" });
check("vip sale created", vipSale.status === 200);
const smallSale = await admin.act("saveInvoice", { type: "sale", partyId: smallCust, items: item(1), paid: 60, paymentMethod: "نقدي" });
check("regular sale created", smallSale.status === 200);
const goneCust = await customer("عميل غائب");
const stale = await admin.act("saveInvoice", { type: "sale", partyId: goneCust, items: item(1), paid: 60, paymentMethod: "نقدي" });
await backdate(stale.data.result?.id, 200);
const extras = (await admin.get("/api/erp?view=extras")).data;
const seg = extras.segments || {};
check("VIP above threshold", seg[vipCust] === "vip", `seg=${seg[vipCust]}`);
check("regular below threshold", seg[smallCust] === "regular", `seg=${seg[smallCust]}`);
check("inactive after 90 days without purchase", seg[goneCust] === "inactive", `seg=${seg[goneCust]}`);

// استحقاقات الموردين
const dueSoon = await admin.act("saveParty", { type: "supplier", name: `مورد مستحق ${tag}`, openingBalance: 500, creditLimit: 0, nextDueDate: dayKey(3), nextDueAmount: 500 });
const dueLater = await admin.act("saveParty", { type: "supplier", name: `مورد لاحق ${tag}`, openingBalance: 300, creditLimit: 0, nextDueDate: dayKey(30), nextDueAmount: 300 });
const overdue = await admin.act("saveParty", { type: "supplier", name: `مورد متأخر ${tag}`, openingBalance: 200, creditLimit: 0, nextDueDate: dayKey(-2), nextDueAmount: 200 });
const badDate = await admin.act("saveParty", { type: "supplier", name: `مورد تاريخ خاطئ ${tag}`, openingBalance: 100, creditLimit: 0, nextDueDate: "3/12/2026", nextDueAmount: 100 });
check("supplier dates saved", dueSoon.status === 200 && dueLater.status === 200 && overdue.status === 200 && badDate.status === 200);
const dues = ((await admin.get("/api/erp?view=extras")).data.supplierDues || []).map(d => d.id);
check("due within 7 days listed", dues.includes(dueSoon.data.result));
check("overdue listed", dues.includes(overdue.data.result));
check("due after 7 days not listed", !dues.includes(dueLater.data.result));
check("invalid date not stored", (await db.query("select next_due_date from cy_parties where id=$1", [badDate.data.result])).rows[0]?.next_due_date === "");

await db.end();
const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);

function sound(value) { return Number(value); }
