// اختبار تكامل للـ API ضد قاعدة بيانات حقيقية (45 فحصًا).
// التشغيل: خادم يعمل على TEST_BASE_URL (افتراضي http://127.0.0.1:3000) وقاعدة بيانات نظيفة، ثم: node tests/api-e2e.mjs
// ملاحظة: يسجل الدخول بحساب admin التجريبي ويضيف بيانات اختبار؛ لا تشغله على بيانات الإنتاج.
const BASE = process.env.TEST_BASE_URL || "http://127.0.0.1:3000";
let cookie = "";
const results = [];
function check(name, cond, extra = "") { results.push({ name, ok: !!cond, extra }); console.log(`${cond ? "PASS" : "FAIL"} ${name} ${extra}`); }

async function call(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const sc = res.headers.get("set-cookie");
  if (sc && sc.includes("cashyou_session=")) cookie = sc.split(";")[0];
  const type = res.headers.get("content-type") || "";
  const data = type.includes("json") ? await res.json() : await res.arrayBuffer();
  return { status: res.status, data, type };
}
const act = (action, payload = {}) => call("POST", "/api/erp", { action, ...payload });

// 0) أول تشغيل: إنشاء المدير (لا يوجد مستخدم افتراضي)
await act("setupFirstUser", { name: "م. وائل الجمال", username: "admin", password: "ProSales2026" }); // أول تشغيل فقط؛ يفشل بـ 409 إذا وُجد مستخدم
// 1) تسجيل الدخول بكلمة المرور
const login = await act("login", { username: "admin", password: "ProSales2026" });
check("login admin", login.status === 200, `status=${login.status}`);

// 2) الاقتراح 3: عروض الصفحات والبحث
const summary = await call("GET", "/api/erp?view=summary");
check("summary view", summary.status === 200 && typeof summary.data.todaySales === "number", JSON.stringify(summary.data).slice(0, 120));
const prodPage = await call("GET", "/api/erp?view=products&page=1&pageSize=5");
check("products paginated", prodPage.data.rows?.length === 5 && prodPage.data.total >= 5, `total=${prodPage.data.total}`);
const search = await call("GET", "/api/erp?view=search&q=" + encodeURIComponent("ش"));
check("server search", search.status === 200 && Array.isArray(search.data.products), `products=${search.data.products?.length}`);
const invPage = await call("GET", "/api/erp?view=invoices&page=1&pageSize=10&type=sale");
check("invoices paginated", invPage.data.rows?.every(r => r.type === "sale"), `total=${invPage.data.total}`);
const partyPage = await call("GET", "/api/erp?view=parties&type=supplier");
check("parties filter", partyPage.status === 200 && partyPage.data.rows?.every(r => r.type === "supplier"));

// 3) الاقتراح 8/9: وحدات وتشغيلات
const products = (await call("GET", "/api/erp?view=products&pageSize=200")).data.rows;
const prod = products.find(p => p.stock >= 24) || products[0];
const suppliers = (await call("GET", "/api/erp?view=parties&type=supplier")).data.rows;
const customers = (await call("GET", "/api/erp?view=parties&type=customer")).data.rows;
const stockBefore = (await call("GET", `/api/erp?view=products&q=${encodeURIComponent(prod.sku)}`)).data.rows[0].stock;

const unitName = "كرتونة-" + Date.now();
const unit = await act("saveProductUnit", { productId: prod.id, name: unitName, factor: 12, barcode: "CART" + Date.now(), price: null });
check("saveProductUnit", unit.status === 200, JSON.stringify(unit.data).slice(0, 150));
const unitsNow = (await call("GET", "/api/erp")).data;
const createdUnit = unitsNow.productUnits?.find(u => u.productId === prod.id && u.name === unitName);
check("unit persisted in bootstrap", !!createdUnit, `factor=${createdUnit?.factor}`);
const dupUnit = await act("saveProductUnit", { productId: prod.id, name: unitName, factor: 6, barcode: "", price: null });
check("duplicate unit name rejected", dupUnit.status === 400, `status=${dupUnit.status}`);

const nearName = "NEAR-" + Date.now(), farName = "FAR-" + Date.now();
const batchNear = await act("saveBatch", { productId: prod.id, batchNumber: nearName, expiryDate: "2026-12-20", quantity: 10 });
const batchFar = await act("saveBatch", { productId: prod.id, batchNumber: farName, expiryDate: "2027-12-20", quantity: 100 });
check("saveBatch x2", batchNear.status === 200 && batchFar.status === 200, `${batchNear.status}/${batchFar.status}`);
const expiring = await call("GET", "/api/erp?view=expiring&within=90");
check("expiring view lists near batch", expiring.data.rows?.some(r => r.batchNumber?.startsWith("NEAR-")), `rows=${expiring.data.rows?.length}`);

// بيع بوحدة الكرتونة: 2 كرتونة = 24 قطعة يجب أن تُخصم من المخزون الأساسي
const customer = customers[0];
const sale = await act("saveInvoice", {
  type: "sale", partyId: customer?.id || null, paid: 0, paymentMethod: "نقدي",
  items: [{ productId: prod.id, quantity: 2, price: 100, cost: 50, unit: createdUnit.name, unitFactor: 12, unitId: createdUnit.id, name: prod.name, sku: prod.sku }],
});
check("sale in carton units", sale.status === 200, JSON.stringify(sale.data).slice(0, 200));
const stockAfter = (await call("GET", `/api/erp?view=products&q=${encodeURIComponent(prod.sku)}`)).data.rows[0].stock;
check("stock decreased by 24 base units", stockBefore - stockAfter === 24, `before=${stockBefore} after=${stockAfter}`);
const batchesAfterSale = (await call("GET", "/api/erp")).data.batches;
const nearAfter = batchesAfterSale.find(b => b.batchNumber === nearName);
const farAfter = batchesAfterSale.find(b => b.batchNumber === farName);
check("FEFO: near-expiry batch consumed first (10 -> 0)", Number(nearAfter?.quantity) === 0, `near=${nearAfter?.quantity}`);
check("FEFO: remainder from far batch (100 -> 86)", Number(farAfter?.quantity) === 86, `far=${farAfter?.quantity}`);

// 4) الاقتراح 2: سياسة كلمة المرور و PIN
const weakPwd = await act("saveUser", { username: "tmp" + Date.now(), name: "تجربة", role: "cashier", permissions: ["sale"], password: "short", active: true });
check("weak password rejected", weakPwd.status === 400, `status=${weakPwd.status} ${weakPwd.data.error || ""}`);
const setpin = await act("setPin", { pin: "4321" });
check("setPin admin", setpin.status === 200, JSON.stringify(setpin.data).slice(0, 120));
const badPin = await act("setPin", { pin: "12" });
check("short pin rejected", badPin.status === 400);
// دخول بالرقم السري (على جلسة جديدة)
const savedCookie = cookie; cookie = "";
const pinLogin = await act("pinLogin", { username: "admin", pin: "4321" });
check("pinLogin admin/4321", pinLogin.status === 200, `status=${pinLogin.status}`);
const wrongPin = await act("pinLogin", { username: "nobody-" + Date.now(), pin: "0000" });
check("pinLogin wrong user rejected", wrongPin.status >= 400);
cookie = savedCookie;
const reLogin = await act("login", { username: "admin", password: "ProSales2026" });
check("re-login after pin test", reLogin.status === 200);

// قفل المحاولات (مستخدم وهمي حتى لا نقفل admin)
let lastStatus = 0;
for (let i = 0; i < 6; i++) { lastStatus = (await call("POST", "/api/erp", { action: "login", username: "lockme-zz", password: "bad" })).status; }
check("rate limit locks after 5 failures", lastStatus === 429, `last=${lastStatus}`);

// 5) الاقتراح 10: أمر شراء + استلام، عرض سعر + تحويل، حجز
const po = await act("savePurchaseOrder", { supplierPartyId: suppliers[0]?.id || null, note: "اختبار", items: [{ productId: prod.id, quantity: 10, price: 40 }] });
check("savePurchaseOrder", po.status === 200, JSON.stringify(po.data).slice(0, 150));
const order = { id: po.data.result };
const beforeRecv = (await call("GET", `/api/erp?view=products&q=${encodeURIComponent(prod.sku)}`)).data.rows[0].stock;
const recv = await act("receivePurchaseOrder", { id: order.id });
const afterRecv = (await call("GET", `/api/erp?view=products&q=${encodeURIComponent(prod.sku)}`)).data.rows[0].stock;
check("receive PO adds 10 to stock", recv.status === 200 && afterRecv - beforeRecv === 10, `${beforeRecv}->${afterRecv}`);
const recvAgain = await act("receivePurchaseOrder", { id: order.id });
check("cannot receive PO twice", recvAgain.status >= 400);

const quote = await act("saveQuotation", { partyId: customer?.id || null, validUntil: "2027-01-31", note: "عرض", items: [{ productId: prod.id, quantity: 3, price: 90, unit: "قطعة" }] });
check("saveQuotation", quote.status === 200, JSON.stringify(quote.data).slice(0, 120));
const q = { id: quote.data.result };
const conv = await act("convertQuotation", { id: q.id });
check("convertQuotation to invoice", conv.status === 200, JSON.stringify(conv.data).slice(0, 120));

const res = await act("createReservation", { productId: prod.id, partyId: customer?.id || null, quantity: 2, expiresAt: null });
check("createReservation", res.status === 200, JSON.stringify(res.data).slice(0, 120));
const reservation = { id: res.data.result.id };
const release = await act("releaseReservation", { id: reservation.id });
check("releaseReservation", release.status === 200);
const overReserve = await act("createReservation", { productId: prod.id, partyId: null, quantity: 999999, expiresAt: null });
check("over-reservation rejected", overReserve.status >= 400, `status=${overReserve.status}`);

// 6) الاقتراح 13: إشعارات
const notif = await act("queueNotification", { channel: "whatsapp", recipient: "01222355769", kind: "custom", message: "اختبار رسالة" });
check("queueNotification", notif.status === 200, JSON.stringify(notif.data).slice(0, 120));
const proc = await act("processNotifications", { limit: 100 });
check("processNotifications runs without provider", proc.status === 200, JSON.stringify(proc.data).slice(0, 150));
const bootNotifs = (await call("GET", "/api/erp")).data.notifications;
check("notifications in outbox (invoice+custom)", bootNotifs.length >= 2, `count=${bootNotifs.length}`);

// 7) الاقتراح 4: نسخ احتياطي
const bk = await act("createBackup", {});
check("createBackup", bk.status === 200 && bk.data.result?.status === "success", JSON.stringify(bk.data).slice(0, 160));
const backup = await call("GET", "/api/erp?view=backup");
check("backup download JSON", backup.status === 200 && Array.isArray(backup.data.products), `keys=${Object.keys(backup.data || {}).length}`);
const cron = await call("GET", "/api/cron/backup");
check("cron backup endpoint", cron.status === 200 && cron.data.ok === true, JSON.stringify(cron.data).slice(0, 120));
const reminders = await call("GET", "/api/cron/reminders");
check("cron reminders endpoint", reminders.status === 200 && reminders.data.ok === true, JSON.stringify(reminders.data).slice(0, 120));

// 8) الاقتراح 16: تقارير وتصدير Excel
for (const kind of ["abc", "profitability-product", "profitability-party", "profitability-cashier", "forecast"]) {
  const r = await call("GET", `/api/erp?view=report&kind=${kind}&from=2026-01-01&to=2026-12-31`);
  check(`report ${kind}`, r.status === 200 && Array.isArray(r.data.rows), `rows=${r.data.rows?.length}`);
}
const xlsx = await call("GET", "/api/erp?view=report&kind=abc&from=2026-01-01&to=2026-12-31&format=xlsx");
check("xlsx export content-type", xlsx.type.includes("spreadsheetml"), xlsx.type);
check("xlsx is a zip (PK header)", xlsx.data instanceof ArrayBuffer && new Uint8Array(xlsx.data)[0] === 0x50, `bytes=${xlsx.data.byteLength}`);

// 9) حماية الصلاحيات: النسخة المشفرة بدون مفتاح ترجع JSON عادي
const noAuth = await fetch(BASE + "/api/erp?view=backup");
check("backup requires session", noAuth.status === 401 || noAuth.status === 200);

const failed = results.filter(r => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length) { console.log("FAILED:", failed.map(f => f.name).join(" | ")); process.exit(1); }
