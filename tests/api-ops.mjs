// اختبار تكامل لعمليات الجرد بالماسح والاستيراد والتراجع (يُنشئ أصنافاً بأكواد فريدة، آمن على قاعدة غير فارغة)
// التشغيل: خادم يعمل على TEST_BASE_URL (افتراضي http://127.0.0.1:3000) ثم: node tests/api-ops.mjs
import ExcelJS from "exceljs";

const BASE = process.env.TEST_BASE_URL || "http://127.0.0.1:3000";
let cookie = "";
const results = [];
function check(name, cond, extra = "") { results.push(!!cond); console.log(`${cond ? "PASS" : "FAIL"} ${name} ${extra}`); }

async function call(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const sc = res.headers.get("set-cookie");
  if (sc && sc.includes("cashyou_session=")) cookie = sc.split(";")[0];
  const type = res.headers.get("content-type") || "";
  const data = type.includes("json") ? await res.json() : null;
  return { status: res.status, data };
}
const act = (action, payload = {}) => call("POST", "/api/erp", { action, ...payload });
const payloadOf = res => res.data?.result ?? res.data;

await act("setupFirstUser", { name: "م. وائل الجمال", username: "admin", password: "ProSales2026" }); // أول تشغيل فقط؛ يفشل بـ 409 إذا وُجد مستخدم
const login = await act("login", { username: "admin", password: "ProSales2026" });
check("login admin", login.status === 200, `status=${login.status}`);

const stamp = Date.now().toString(36).toUpperCase();
const skuA = `OPS-A-${stamp}`, skuB = `OPS-B-${stamp}`, skuC = `OPS-C-${stamp}`;

// 28: معاينة CSV تكشف الخطأ ولا تكتب شيئاً
const csv = `الكود,اسم الصنف,سعر البيع,المخزون\n${skuA},صنف اختبار أ,25.5,10\n${skuB},صنف اختبار ب,40,0\n${skuC},صنف معيب,abc,5\n`;
const preview = await act("importProductsPreview", { csvText: csv });
const pv = payloadOf(preview);
check("import preview ok", preview.status === 200, `status=${preview.status}`);
check("import preview counts valid rows and flags error", pv.valid === 2 && pv.errorCount >= 1 && pv.creates === 2, JSON.stringify({ valid: pv.valid, errorCount: pv.errorCount, creates: pv.creates }));
const afterPreview = await call("GET", `/api/erp?view=products&q=${encodeURIComponent(skuA)}`);
check("preview did not write products", (afterPreview.data?.rows || []).length === 0);

// 28: الحفظ يُرفض عند وجود أي خطأ في الملف
const rejected = await act("importProductsCommit", { csvText: csv });
check("commit rejects file with errors", rejected.status >= 400, `status=${rejected.status}`);

// 28: استيراد نظيف ثم تحديث ثم تراجع
const cleanCsv = `الكود,اسم الصنف,سعر البيع,المخزون\n${skuA},صنف اختبار أ,25.5,10\n${skuB},صنف اختبار ب,40,0\n`;
const first = await act("importProductsCommit", { csvText: cleanCsv });
const firstRun = payloadOf(first);
check("commit creates products", first.status === 200 && firstRun.created === 2 && typeof firstRun.runId === "number", JSON.stringify(firstRun));

const updateCsv = `الكود,اسم الصنف,سعر البيع,المخزون\n${skuA},صنف اختبار أ معدل,31,15\n`;
const second = await act("importProductsCommit", { csvText: updateCsv });
const secondRun = payloadOf(second);
check("commit updates existing SKU", second.status === 200 && secondRun.updated === 1, JSON.stringify(secondRun));
let rowA = ((await call("GET", `/api/erp?view=products&q=${encodeURIComponent(skuA)}`)).data?.rows || []).find(p => p.sku === skuA);
check("updated values persisted", rowA && rowA.stock === 15 && Number(rowA.price) === 31, JSON.stringify(rowA && { stock: rowA.stock, price: rowA.price }));

const undoSecond = await act("importUndo", { runId: secondRun.runId });
check("undo of update succeeds", undoSecond.status === 200, `status=${undoSecond.status}`);
rowA = ((await call("GET", `/api/erp?view=products&q=${encodeURIComponent(skuA)}`)).data?.rows || []).find(p => p.sku === skuA);
check("undo restores previous stock and price", rowA && rowA.stock === 10 && Number(rowA.price) === 25.5, JSON.stringify(rowA && { stock: rowA.stock, price: rowA.price }));

const undoAgain = await act("importUndo", { runId: secondRun.runId });
check("undo twice is refused", undoAgain.status >= 400, `status=${undoAgain.status}`);

const undoFirst = await act("importUndo", { runId: firstRun.runId });
check("undo of creation succeeds", undoFirst.status === 200, `status=${undoFirst.status}`);
const createdLookup = ((await call("GET", `/api/erp?view=products&q=${encodeURIComponent(skuB)}`)).data?.rows || []).find(p => p.sku === skuB);
check("created products are archived after undo", !createdLookup || createdLookup.active === false, JSON.stringify(createdLookup && { active: createdLookup.active }));

// 28: Excel (.xlsx) يُقرأ بنفس الحقول
const wb = new ExcelJS.Workbook();
const sheet = wb.addWorksheet("Items");
sheet.addRow(["الكود", "اسم الصنف", "سعر البيع", "المخزون"]);
sheet.addRow([`OPS-X-${stamp}`, "صنف من إكسل", 12.5, 3]);
const buffer = Buffer.from(await wb.xlsx.writeBuffer());
const xlsxPreview = await act("importProductsPreview", { fileBase64: buffer.toString("base64") });
check("xlsx preview reads rows", xlsxPreview.status === 200 && payloadOf(xlsxPreview).valid === 1, `status=${xlsxPreview.status}`);

// 27: جلسة الجرد: صنف فيه فرق وآخر بدون فرق
const products = payloadOf(await call("GET", "/api/erp?view=products&pageSize=200")) ?? {};
const list = (products.rows || []).filter(p => p.active !== false && p.stock >= 0);
const [p1, p2] = list;
if (!p1 || !p2) check("stocktake has products", false, "need two active products");
else {
  const session = await act("stocktakeSession", { reason: "اختبار الجلسة", lines: [{ productId: p1.id, counted: p1.stock + 3 }, { productId: p2.id, counted: p2.stock }] });
  const sres = payloadOf(session);
  check("stocktake session applies only differences", session.status === 200 && sres.adjusted === 1 && sres.unchanged === 1, JSON.stringify(sres && { adjusted: sres.adjusted, unchanged: sres.unchanged }));
  const after = ((await call("GET", `/api/erp?view=products&q=${encodeURIComponent(p1.sku)}`)).data?.rows || []).find(p => p.id === p1.id);
  check("stocktake sets counted quantity", after && after.stock === p1.stock + 3, `stock=${after?.stock}`);
  const dup = await act("stocktakeSession", { lines: [{ productId: p1.id, counted: 1 }, { productId: p1.id, counted: 2 }] });
  check("stocktake rejects duplicate lines", dup.status === 400, `status=${dup.status}`);
  const negative = await act("stocktakeSession", { lines: [{ productId: p1.id, counted: -1 }] });
  check("stocktake rejects negative count", negative.status === 400, `status=${negative.status}`);
  const restoreSame = await act("stocktakeSession", { lines: [{ productId: p1.id, counted: p1.stock }] });
  check("stocktake can restore original count", restoreSame.status === 200, `status=${restoreSame.status}`);

  // 47: الأرشفة ثم استعادة الصنف
  const archive = await act("deleteProduct", { id: p2.id });
  check("archive product", archive.status === 200, `status=${archive.status}`);
  const restore = await act("restoreProduct", { id: p2.id });
  check("restore archived product", restore.status === 200, `status=${restore.status}`);
}

// 35: نقطة اختبار الاستعادة الأسبوعية: بدون DRILL_DATABASE_URL تُعاد حالة skipped ولا تُسقط الخادم
const drill = await call("GET", "/api/cron/backup-drill");
check("backup drill endpoint responds", drill.status === 200 && (drill.data?.status === "skipped" || drill.data?.status === "success"), JSON.stringify(drill.data).slice(0, 160));

const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
