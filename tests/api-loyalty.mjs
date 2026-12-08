// اختبار تكامل: نقاط الولاء، العناوين، مفتاح جهاز الفيزا، صفحة الرصيد العامة، والسداد المبكر.
// التشغيل على قاعدة بيانات نظيفة: خادم على TEST_BASE_URL (افتراضي http://127.0.0.1:3000): node tests/api-loyalty.mjs
const BASE = process.env.TEST_BASE_URL || "http://127.0.0.1:3000";
const results = [];
function check(name, cond, extra = "") { results.push(!!cond); console.log(`${cond ? "PASS" : "FAIL"} ${name} ${extra}`); }

function session() {
  let cookie = "";
  async function call(method, path, body, headers = {}) {
    const res = await fetch(BASE + path, { method, headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
    const sc = res.headers.get("set-cookie");
    if (sc && sc.includes("cashyou_session=")) cookie = sc.split(";")[0];
    const text = await res.text();
    let json = {}; try { json = JSON.parse(text); } catch { json = { raw: text }; }
    return { status: res.status, data: json, text };
  }
  return { call, act: (action, payload = {}) => call("POST", "/api/erp", { action, ...payload }), get: path => call("GET", path) };
}

const admin = session();
await admin.act("setupFirstUser", { name: "م. وائل الجمال", username: "admin", password: "ProSales2026" }); // أول تشغيل فقط؛ يفشل بـ 409 إذا وُجد مستخدم
const login = await admin.act("login", { username: "admin", password: "ProSales2026" });
check("admin login", login.status === 200, `status=${login.status}`);

// 1) إعدادات جديدة (الرابط العام من الإعدادات الفنية، ومقفول على المدير العادي)
const s1 = await admin.act("saveSettings", { settings: { earlyDiscountPercent: 10, loyaltyEarnPer100: 10, loyaltyPointValue: 1, invoiceTerms: "شروط الاختبار" } });
check("saveSettings with loyalty fields", s1.status === 200, `status=${s1.status}`);
const full1 = (await admin.get("/api/erp")).data;
const cfg1 = full1.settings || {};
const lockedUrl = await admin.act("saveSettings", { settings: { publicBaseUrl: "https://shop.example.com/" } });
check("publicBaseUrl locked for admin without support code", lockedUrl.status === 403, `status=${lockedUrl.status}`);
check("earlyDiscountPercent saved", cfg1.earlyDiscountPercent === 10, `value=${cfg1.earlyDiscountPercent}`);
const bad = await admin.act("saveSettings", { settings: { publicBaseUrl: "ftp://bad" } });
check("invalid publicBaseUrl rejected", bad.status === 400, `status=${bad.status}`);
const keep = await admin.act("saveSettings", { settings: { terminalKey: "hacked" } });
const cfgKeep = (await admin.get("/api/erp")).data.settings || {};
check("saveSettings cannot set terminalKey", cfgKeep.terminalKey !== "hacked", `value=${cfgKeep.terminalKey}`);

// 2) مفتاح جهاز الفيزا
const noKey = await admin.call("POST", "/api/card-terminal", { amount: 50, reference: "X" }, {});
check("terminal rejects without key", noKey.status === 401, `status=${noKey.status}`);
const rot = await admin.act("rotateTerminalKey", {});
const key = rot.data.result?.terminalKey || "";
check("rotateTerminalKey returns key", rot.status === 200 && key.length === 32, `status=${rot.status}`);
const afterRot = (await admin.get("/api/erp")).data.settings || {};
check("GET settings hides terminal key", afterRot.terminalKey === "" && afterRot.terminalKeySet === true, `key=${afterRot.terminalKey} set=${afterRot.terminalKeySet}`);
const wrong = await admin.call("POST", "/api/card-terminal", { amount: 50, reference: "X" }, { "x-terminal-key": "0".repeat(32) });
check("terminal rejects wrong key", wrong.status === 401, `status=${wrong.status}`);
const miss = await admin.call("POST", "/api/card-terminal", { amount: 0, reference: "" }, { "x-terminal-key": key });
check("terminal rejects empty amount", miss.status === 400, `status=${miss.status}`);
const ok = await admin.call("POST", "/api/card-terminal", { amount: 150, reference: "REF-LOY-1" }, { "x-terminal-key": key });
check("terminal accepts valid transaction", ok.status === 200 && ok.data.ok, `status=${ok.status}`);
const take = await admin.act("takeCardTransaction", {});
check("takeCardTransaction returns amount", take.status === 200 && take.data.result?.amount === 150 && take.data.result?.reference === "REF-LOY-1", `status=${take.status} ${take.text.slice(0, 120)}`);
const take2 = await admin.act("takeCardTransaction", {});
check("transaction cannot be used twice", take2.status === 400, `status=${take2.status}`);

// 3) عميل بعناوين ورمز عام
const sku = "LOY-" + Date.now();
const prod = await admin.act("saveProduct", { sku, name: "صنف الولاء", category: "اختبار", unit: "قطعة", cost: 40, price: 100, wholesalePrice: 80, stock: 50, minStock: 1, expiry: null, warehouse: "رئيسي" });
check("product saved", prod.status === 200, `status=${prod.status}`);
const full2 = (await admin.get("/api/erp")).data;
const p1 = (full2.products || []).find(p => p.sku === sku);
const party = await admin.act("saveParty", { type: "customer", name: "عميل الولاء", phone: "01011111111", address: "", creditLimit: 50000, openingBalance: 0, notes: "", addresses: ["شارع 1", "", "شارع 2"] });
check("party saved", party.status === 200, `status=${party.status}`);
const partyId = party.data.result;
const full3 = (await admin.get("/api/erp")).data;
const pRow = (full3.parties || []).find(p => p.id === partyId);
check("addresses stored without empty lines", Array.isArray(pRow?.addresses) && pRow.addresses.length === 2, `value=${JSON.stringify(pRow?.addresses)}`);
check("public token generated (32 hex)", /^[a-f0-9]{32}$/.test(pRow?.publicToken || ""), `value=${pRow?.publicToken}`);
check("points start at 0", pRow?.points === 0, `points=${pRow?.points}`);

// 4) بيع يكسب نقاط: 2 × 100 = 200 → 10% = 20 نقطة
const sale1 = await admin.act("saveInvoice", { type: "sale", partyId, items: [{ productId: p1.id, quantity: 2, price: 100, cost: p1.cost, unit: p1.unit, unitFactor: 1 }], paid: 200, paymentMethod: "نقدي", paymentRef: "" });
check("sale earns points", sale1.status === 200, `status=${sale1.status} ${sale1.text.slice(0, 120)}`);
const inv1 = sale1.data.result;
check("earned 20 on 200", inv1?.loyaltyEarned === 20, `earned=${inv1?.loyaltyEarned}`);
let pts = ((await admin.get("/api/erp")).data.parties || []).find(p => p.id === partyId)?.points;
check("party points = 20", pts === 20, `points=${pts}`);

// 5) استبدال نقاط: 10 نقاط = خصم 10 على 100 → الإجمالي 90، يكسب 9، المتبقي 19
const sale2 = await admin.act("saveInvoice", { type: "sale", partyId, items: [{ productId: p1.id, quantity: 1, price: 100, cost: p1.cost, unit: p1.unit, unitFactor: 1 }], paid: 90, paymentMethod: "نقدي", paymentRef: "", redeemPoints: 10 });
check("redeem sale accepted", sale2.status === 200, `status=${sale2.status} ${sale2.text.slice(0, 120)}`);
const inv2 = sale2.data.result;
check("discount 10 applied", inv2?.discount === 10 && inv2?.total === 90, `discount=${inv2?.discount} total=${inv2?.total}`);
check("redeemed 10 recorded", inv2?.loyaltyRedeemed === 10, `redeemed=${inv2?.loyaltyRedeemed}`);
pts = ((await admin.get("/api/erp")).data.parties || []).find(p => p.id === partyId)?.points;
check("points after redeem = 19", pts === 19, `points=${pts}`);

// 6) استبدال أكثر من الرصيد مرفوض
const over = await admin.act("saveInvoice", { type: "sale", partyId, items: [{ productId: p1.id, quantity: 1, price: 100, cost: p1.cost, unit: p1.unit, unitFactor: 1 }], paid: 100, paymentMethod: "نقدي", paymentRef: "", redeemPoints: 999 });
check("redeem above balance rejected", over.status === 400, `status=${over.status}`);

// 7) صفحة الرصيد العامة
const token = pRow.publicToken;
const page = await admin.call("GET", "/balance/" + token);
check("public balance page shows name", page.status === 200 && page.text.includes("عميل الولاء"), `status=${page.status}`);
check("public balance page hides address", !page.text.includes("شارع 1"));
const badPage = await admin.call("GET", "/balance/" + "0".repeat(32));
check("unknown token page shows error", badPage.text.includes("غير صحيح"), `status=${badPage.status}`);

// 8) سداد مبكر لقسط بعد شهور
const credit = await admin.act("saveInvoice", { type: "sale", partyId, items: [{ productId: p1.id, quantity: 2, price: 100, cost: p1.cost, unit: p1.unit, unitFactor: 1 }], paid: 0, paymentMethod: "آجل / تقسيط", paymentRef: "" });
const cInv = credit.data.result?.id;
const plan = await admin.act("createPlan", { invoiceId: cInv, months: 3, startDate: "2027-06-01" });
check("installment plan created", plan.status === 200, `status=${plan.status}`);
const full4 = (await admin.get("/api/erp")).data;
const inst = (full4.installments || []).find(i => i.invoiceId === cInv);
const early = await admin.act("settleInstallmentEarly", { id: inst?.id });
check("early settlement gives discount", early.status === 200 && early.data.result?.discount > 0, `status=${early.status} ${early.text.slice(0, 160)}`);
const again = await admin.act("settleInstallmentEarly", { id: inst?.id });
check("settled installment cannot be settled again", again.status === 400, `status=${again.status}`);

const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
