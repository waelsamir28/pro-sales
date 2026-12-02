// اختبار تكامل للمزايا الإضافية ضد قاعدة بيانات حقيقية.
// التشغيل: خادم يعمل على TEST_BASE_URL (افتراضي http://127.0.0.1:3000) وحساب admin موجود (كلمة المرور ProSales2026): node tests/api-extras.mjs
const BASE = process.env.TEST_BASE_URL || "http://127.0.0.1:3000";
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
  return { call, act: (action, payload = {}) => call("POST", "/api/erp", { action, ...payload }), get: path => call("GET", path) };
}

const admin = session();
const login = await admin.act("login", { username: "admin", password: "ProSales2026" });
check("admin login", login.status === 200, `status=${login.status}`);

// اعدادات: تأكيد ضبط الحدود والتطبيع
const s1 = await admin.act("saveSettings", { settings: { lockMinutes: 500, statementDay: 40, lateFeePercent: 99, salesGoalDaily: 1500, expenseBudgets: { كهرباء: 800 } } });
check("saveSettings accepted", s1.status === 200, `status=${s1.status}`);
const settings = (await admin.get("/api/erp?view=summary")).data;
const cfg = settings.settings || (await admin.act("bootstrap")).data?.settings || {};
check("lockMinutes clamped to 120", cfg.lockMinutes === 120, `lockMinutes=${cfg.lockMinutes}`);
check("statementDay clamped to 28", cfg.statementDay === 28, `statementDay=${cfg.statementDay}`);
check("lateFeePercent clamped to 20", cfg.lateFeePercent === 20, `lateFeePercent=${cfg.lateFeePercent}`);
check("sales goal saved", cfg.salesGoalDaily === 1500, `goal=${cfg.salesGoalDaily}`);
check("budgets saved", cfg.expenseBudgets && cfg.expenseBudgets["كهرباء"] === 800);

// الحالة الأولى للعرض
const extras0 = await admin.get("/api/erp?view=extras");
check("GET extras shape", extras0.status === 200 && Array.isArray(extras0.data.held) && Array.isArray(extras0.data.attendance) && Array.isArray(extras0.data.promotions), `status=${extras0.status}`);

// المنتجات
const sku = "XT-" + Date.now().toString(36);
const created1 = await admin.act("saveProduct", { sku, name: "صنف اختبار المزايا", category: "اختبار", unit: "قطعة", cost: 40, price: 60, wholesalePrice: 50, stock: 50, minStock: 5, expiry: null, warehouse: "رئيسي" });
const p1 = { id: created1.data.result?.id, name: "صنف اختبار المزايا", sku, unit: "قطعة", price: 60, cost: 40 };
check("have a product", !!p1.id, `status=${created1.status}`);

// الفاتورة المعلقة
const held = await admin.act("saveHeldInvoice", { items: [{ productId: p1.id, name: p1.name, sku: p1.sku, quantity: 1, price: p1.price, cost: p1.cost, unit: p1.unit, unitFactor: 1, unitId: null }], paymentMethod: "نقدي", paid: 0 });
check("hold invoice", held.status === 200 && held.data.ok, `status=${held.status}`);
const heldId = held.data.result?.id;
const emptyHold = await admin.act("saveHeldInvoice", { items: [] });
check("empty hold rejected", emptyHold.status === 400, `status=${emptyHold.status}`);
const afterHold = await admin.get("/api/erp?view=extras");
check("held visible to creator", afterHold.data.held.some(h => h.id === heldId));
const delHeld = await admin.act("deleteHeldInvoice", { id: heldId });
check("delete held invoice", delHeld.status === 200);

// الحضور والانصراف
const inRes = await admin.act("checkIn");
check("check in", inRes.status === 200, `status=${inRes.status}`);
const inAgain = await admin.act("checkIn");
check("double check in rejected", inAgain.status === 400, `status=${inAgain.status}`);
const outRes = await admin.act("checkOut");
check("check out", outRes.status === 200, `status=${outRes.status}`);
const outAgain = await admin.act("checkOut");
check("check out twice rejected", outAgain.status === 400, `status=${outAgain.status}`);

// المصروفات المتكررة
const rec = await admin.act("saveRecurringExpense", { description: "إيجار اختبار", category: "إيجار", amount: 1000, dayOfMonth: 5, active: true });
check("recurring expense saved", rec.status === 200 && rec.data.ok, `status=${rec.status}`);
const recBad = await admin.act("saveRecurringExpense", { description: "x", category: "y", amount: 10, dayOfMonth: 29 });
check("recurring day 29 rejected", recBad.status === 400, `status=${recBad.status}`);
const recId = rec.data.result?.id;
const ext2 = await admin.get("/api/erp?view=extras");
check("recurring listed", ext2.data.recurring.some(r => r.id === recId));
await admin.act("deleteRecurringExpense", { id: recId });

// العروض
const promo = await admin.act("savePromotion", { productId: p1.id, name: "اشترِ 2 واحصل على 1", kind: "buy_free", buyQty: 2, freeQty: 1 });
check("promotion saved", promo.status === 200 && promo.data.ok, `status=${promo.status}`);
const promoId = promo.data.result?.id;
const badPromo = await admin.act("savePromotion", { productId: p1.id, name: "x", kind: "bundle", buyQty: 1, bundlePrice: 5 });
check("bundle with 1 item rejected", badPromo.status === 400, `status=${badPromo.status}`);
await admin.act("deletePromotion", { id: promoId });

// العميل والفاتورة الآجلة ثم التوصيل والغرامة
const party = await admin.act("saveParty", { type: "customer", name: "عميل اختبار المزايا", phone: "01000000000", address: "المنصورة", creditLimit: 50000, openingBalance: 0, notes: "ملاحظة اختبار" });
check("party with notes saved", party.status === 200, `status=${party.status}`);
const partyId = party.data.result;
const sale = await admin.act("saveInvoice", { type: "sale", partyId, items: [{ productId: p1.id, quantity: 2, price: 100, cost: p1.cost, unit: p1.unit, unitFactor: 1 }], paid: 0, paymentMethod: "آجل / تقسيط", paymentRef: "" });
check("credit sale saved", sale.status === 200, `status=${sale.status}`);
const invId = sale.data.result?.id;
const delivery = await admin.act("setDelivery", { invoiceId: invId, status: "new", address: "شارع اختبار", driverName: "سائق" });
check("delivery set", delivery.status === 200, `status=${delivery.status}`);
const badDelivery = await admin.act("setDelivery", { invoiceId: invId, status: "bogus" });
check("unknown delivery status falls back to new", badDelivery.status === 200 && badDelivery.data.result?.status === "new");
const ext3 = await admin.get("/api/erp?view=extras");
check("delivery listed", ext3.data.deliveries.some(d => d.invoiceId === invId));

const plan = await admin.act("createPlan", { invoiceId: invId, months: 2, startDate: "2026-01-01" });
check("installment plan created", plan.status === 200, `status=${plan.status}`);
const fullState = (await admin.get("/api/erp")).data;
const inst = (fullState.installments || fullState.result?.installments || []).find(i => i.invoiceId === invId);
check("installment found", !!inst, `found=${!!inst}`);
if (inst) {
  const fee = await admin.act("applyLateFee", { installmentId: inst.id });
  check("late fee applied", fee.status === 200, `status=${fee.status}`);
  const feeAgain = await admin.act("applyLateFee", { installmentId: inst.id });
  check("late fee not applied twice", feeAgain.status !== 200, `status=${feeAgain.status}`);
}

// التقارير الجديدة
const dead = await admin.get("/api/erp?view=deadStock&days=60");
check("dead stock view", dead.status === 200 && Array.isArray(dead.data), `status=${dead.status}`);
const sup = await admin.get(`/api/erp?view=supplierPrices&productId=${p1.id}`);
check("supplier prices view", sup.status === 200 && Array.isArray(sup.data), `status=${sup.status}`);
const archive = await admin.get("/api/erp?view=archive&year=2026");
check("annual archive for admin", archive.status === 200 && archive.data.year === 2026 && Array.isArray(archive.data.invoices), `status=${archive.status}`);

// المستخدم العادي: لا يرى الأرشيف، ويسجل حضوره، وفاتورته المعلقة تخصه فقط
const uname = "extras" + Date.now().toString(36);
const created = await admin.act("saveUser", { username: uname, name: "كاشير اختبار", role: "cashier", permissions: ["sale"], password: "CashierPass2026", active: true });
check("cashier created", created.status === 200, `status=${created.status}`);
const cashier = session();
const cl = await cashier.act("login", { username: uname, password: "CashierPass2026" });
check("cashier login", cl.status === 200, `status=${cl.status}`);
const cArchive = await cashier.get("/api/erp?view=archive&year=2026");
check("cashier cannot read archive", cArchive.status === 403, `status=${cArchive.status}`);
const cIn = await cashier.act("checkIn");
check("cashier check in", cIn.status === 200, `status=${cIn.status}`);
const cExtras = await cashier.get("/api/erp?view=extras");
check("cashier sees only own attendance", cExtras.status === 200 && cExtras.data.attendance.every(r => r.userName === "كاشير اختبار"), `status=${cExtras.status}`);
await cashier.act("checkOut");
const cSaveRec = await cashier.act("saveRecurringExpense", { description: "x", category: "y", amount: 5, dayOfMonth: 1 });
check("cashier cannot save recurring expense", cSaveRec.status === 403, `status=${cSaveRec.status}`);

// العروض تُطبَّق على الخادم: اشترِ 2 واحصل على 1 (سعر 60)
const promoSrv = await admin.act("savePromotion", { productId: p1.id, name: "عرض الخادم", kind: "buy_free", buyQty: 2, freeQty: 1 });
const srvPromoId = promoSrv.data.result?.id;
const promoSale3 = await admin.act("saveInvoice", { type: "sale", partyId: null, items: [{ productId: p1.id, quantity: 3, price: 60, cost: p1.cost, unit: p1.unit, unitFactor: 1 }], paid: 120, paymentMethod: "نقدي" });
check("promo 3 units charges 2", promoSale3.status === 200 && promoSale3.data.result?.total === 120, `status=${promoSale3.status} total=${promoSale3.data.result?.total}`);
const promoSale6 = await admin.act("saveInvoice", { type: "sale", partyId: null, items: [{ productId: p1.id, quantity: 6, price: 60, cost: p1.cost, unit: p1.unit, unitFactor: 1 }], paid: 240, paymentMethod: "نقدي" });
check("promo 6 units charges 4", promoSale6.status === 200 && promoSale6.data.result?.total === 240, `status=${promoSale6.status} total=${promoSale6.data.result?.total}`);
const promoSale2 = await admin.act("saveInvoice", { type: "sale", partyId: null, items: [{ productId: p1.id, quantity: 2, price: 60, cost: p1.cost, unit: p1.unit, unitFactor: 1 }], paid: 120, paymentMethod: "نقدي" });
check("promo not applied below threshold", promoSale2.status === 200 && promoSale2.data.result?.total === 120, `total=${promoSale2.data.result?.total}`);
await admin.act("deletePromotion", { id: srvPromoId });
const noPromo = await admin.act("saveInvoice", { type: "sale", partyId: null, items: [{ productId: p1.id, quantity: 3, price: 60, cost: p1.cost, unit: p1.unit, unitFactor: 1 }], paid: 180, paymentMethod: "نقدي" });
check("no promo after deleting rule", noPromo.status === 200 && noPromo.data.result?.total === 180, `total=${noPromo.data.result?.total}`);

// وضع التدريب: لا يُحفظ شيء
await admin.act("saveSettings", { settings: { trainingMode: true } });
const before = (await admin.get("/api/erp?view=invoices")).data;
const countBefore = (Array.isArray(before) ? before : before.invoices || []).length;
const trainSale = await admin.act("saveInvoice", { type: "sale", partyId: null, items: [{ productId: p1.id, quantity: 1, price: 5, cost: p1.cost, unit: p1.unit, unitFactor: 1 }], paid: 5, paymentMethod: "نقدي" });
check("training mode blocks invoice", trainSale.data?.result?.training === true, `body=${JSON.stringify(trainSale.data).slice(0, 80)}`);
const after = (await admin.get("/api/erp?view=invoices")).data;
const countAfter = (Array.isArray(after) ? after : after.invoices || []).length;
check("training mode saved nothing", countAfter === countBefore, `before=${countBefore} after=${countAfter}`);
await admin.act("saveSettings", { settings: { trainingMode: false } });

const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
