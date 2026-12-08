import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { and, asc, count, desc, eq, gte, ilike, inArray, lte, or, sql } from "drizzle-orm";
import { db } from "@/db";
import * as s from "@/db/schema";
import { ensureSeed } from "@/lib/seed";
import { createSession, getCurrentUser, hashPassword, hashPin, hashToken, publicUser, verifyPassword, verifyPin } from "@/lib/auth";
import { defaultSettings, round, SUPPORT_SETTING_KEYS, themeIds } from "@/lib/types";
import { validatePasswordStrength, validatePin } from "@/lib/password";
import { attemptKey, clearAttempts, isLocked, recordFailure } from "@/lib/rate-limit";
import { licenseLocked, verifyActivationCode, verifySupportCode } from "@/lib/license";
import { wipeAllData } from "@/lib/wipe";
import { toBaseQuantity, validateUnit } from "@/lib/units";
import { allocateFEFO, daysUntilExpiry } from "@/lib/batches";
import { generateSchedule } from "@/lib/installments";
import { parsePageParams } from "@/lib/pagination";
import { abcAnalysis, profitabilityByCashier, profitabilityByParty, profitabilityByProduct, stockForecast } from "@/lib/reports";
import { buildMessage, sendSms, sendWhatsApp, type NotificationKind } from "@/lib/notifications";
import { buildBackupData, createBackupRun } from "@/lib/backup-data";
import { encryptBackup } from "@/lib/backup-crypto";
import { buildDiffs, normalizeCountLines } from "@/lib/stocktake";
import { mapRows, parseCsv, validateImportRows } from "@/lib/product-import";
import { runBackupDrill } from "@/lib/backup-drill";
import { fontIds } from "@/lib/appearance";
import { EXTRA_ACTIONS, EXTRA_PERMISSIONS, TRAINING_BLOCKED, canSeeCosts, extrasGet, historyStartDate, managerApproves, parseAddresses, returnCheck, runExtraAction, trainingOn } from "@/lib/erp-extras";
import { returnWithinPolicy } from "@/lib/policies";

export const dynamic = "force-dynamic";
import { InputError } from "@/lib/input-error";

// التحقق من كود الدعم الفني المرسل مع الطلب (الكود مربوط بمعرّف الجهاز المرسل)
function verifySupportAccess(body: Record<string, unknown>, message: string) {
  try { verifySupportCode(String(body.supportCode || body.code || ""), String(body.installation || ""), new Date()); } catch { throw new InputError(message, 403); }
}
import { activeRule, promoLineTotal } from "@/lib/promotions";
function text(value: unknown, label: string, required = true) { const result = typeof value === "string" ? value.trim().slice(0, 500) : ""; if (required && !result) throw new InputError(`يرجى إدخال ${label}`); return result; }
function num(value: unknown, label = "قيمة صحيحة", min = 0) { const result = Number(value); if (!Number.isFinite(result) || result < min || result > 1e11) throw new InputError(`يرجى إدخال ${label} (الحد الأدنى ${min})`); return round(result); }
function id(value: unknown) { const result = num(value, "معرّف صحيح", 1); if (!Number.isInteger(result)) throw new InputError("المعرّف غير صحيح"); return result; }
function fail(error: unknown) { console.error("PRO SALES API:", error instanceof Error ? error.message : error); return NextResponse.json({ error: error instanceof InputError ? error.message : "تعذّر إتمام العملية. تحقق من البيانات أو اتصال قاعدة البيانات." }, { status: error instanceof InputError ? error.status : 500 }); }
function clientIp(request: NextRequest) { return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local"; }

async function bootstrap(user: typeof s.users.$inferSelect) {
  // الفواتير الحديثة وغير المسددة فقط (بنودها معها)، والباقي يُطلب عند الحاجة (view=history)
  const recentInvoices = or(gte(s.invoices.createdAt, historyStartDate()), sql`${s.invoices.total} > ${s.invoices.paid}`);
  const [products, parties, invoices, invoiceItems, installments, cashEntries, users, shifts, config, productUnits, batches, purchaseOrders, purchaseOrderItems, quotations, quotationItems, reservations, notifications, backupRuns] = await Promise.all([
    db.select().from(s.products).where(eq(s.products.active, true)).orderBy(s.products.id),
    db.select().from(s.parties).where(eq(s.parties.active, true)).orderBy(s.parties.id),
    db.select().from(s.invoices).where(recentInvoices).orderBy(desc(s.invoices.createdAt)), db.select().from(s.invoiceItems).where(inArray(s.invoiceItems.invoiceId, db.select({ id: s.invoices.id }).from(s.invoices).where(recentInvoices))),
    db.select().from(s.installments).orderBy(s.installments.dueDate), db.select().from(s.cashEntries).orderBy(desc(s.cashEntries.createdAt)), db.select().from(s.users),
    db.select().from(s.shifts).orderBy(desc(s.shifts.openedAt)), db.select().from(s.settings).where(eq(s.settings.id, 1)),
    db.select().from(s.productUnits).orderBy(s.productUnits.id), db.select().from(s.batches).orderBy(s.batches.expiryDate),
    db.select().from(s.purchaseOrders).orderBy(desc(s.purchaseOrders.createdAt)), db.select().from(s.purchaseOrderItems),
    db.select().from(s.quotations).orderBy(desc(s.quotations.createdAt)), db.select().from(s.quotationItems),
    db.select().from(s.reservations).orderBy(desc(s.reservations.createdAt)),
    db.select().from(s.notifications).orderBy(desc(s.notifications.createdAt)).limit(30),
    db.select().from(s.backupRuns).orderBy(desc(s.backupRuns.createdAt)).limit(10),
  ]);
  const financial = user.role === "admin" || user.role === "accountant" || user.permissions.includes("reports");
  const visibleInvoices = financial ? invoices : invoices.filter(i => i.userName === user.name && user.permissions.includes(i.type));
  const visibleParties = financial ? parties : parties.filter(p => user.permissions.includes(p.type === "customer" ? "customers" : "suppliers"));
  const invoiceIds = new Set(visibleInvoices.map(i => i.id)); const partyIds = new Set(visibleParties.map(p => p.id));
  const costs = canSeeCosts(user);
  const [lastInvoice] = await db.select({ max: sql<number>`coalesce(max(${s.invoices.number}), 5000)` }).from(s.invoices);
  const canPurchase = financial || user.permissions.includes("purchase");
  const canSell = financial || user.permissions.includes("sale");
  return {
    products: costs ? products : products.map(p => ({ ...p, cost: 0, wholesalePrice: 0 })),
    parties: visibleParties, invoices: visibleInvoices,
    invoiceItems: financial ? invoiceItems : invoiceItems.filter(i => invoiceIds.has(i.invoiceId)).map(i => ({ ...i, cost: costs ? i.cost : 0 })),
    ledger: [],
    historyFrom: historyStartDate().toISOString().slice(0, 10),
    lastInvoiceNumber: Number(lastInvoice.max),
    installments: financial || user.permissions.includes("installments") ? installments : [],
    cashEntries: financial || user.permissions.includes("treasury") ? cashEntries : [],
    users: user.role === "admin" ? users.map(publicUser) : [publicUser(user)],
    shifts: financial || user.permissions.includes("treasury") ? shifts : [],
    settings: { ...defaultSettings, ...config[0]?.data, terminalKey: "", terminalKeySet: Boolean(config[0]?.data?.terminalKey) }, currentUser: publicUser(user),
    productUnits: productUnits.map(u => ({ ...u, price: costs ? u.price : null })),
    batches,
    purchaseOrders: canPurchase ? purchaseOrders : [], purchaseOrderItems: canPurchase ? purchaseOrderItems : [],
    quotations: canSell ? quotations : [], quotationItems: canSell ? quotationItems : [],
    reservations: canSell || financial ? reservations : [],
    notifications: financial || user.permissions.includes("treasury") || user.permissions.includes("installments") ? notifications : [],
    backupRuns: user.role === "admin" ? backupRuns : [],
  };
}

export async function GET(request: NextRequest) {
  try {
    await ensureSeed();
    const [anyUser] = await db.select({ id: s.users.id }).from(s.users).limit(1);
    if (!anyUser) { const [config] = await db.select().from(s.settings).where(eq(s.settings.id, 1)); return NextResponse.json({ setupRequired: true, loginRequired: true, storeName: config?.data.storeName || defaultSettings.storeName, logo: config?.data.logo || "" }, { status: 401 }); }
    const user = await getCurrentUser();
    if (!user) { const [config] = await db.select().from(s.settings).where(eq(s.settings.id, 1)); return NextResponse.json({ loginRequired: true, storeName: config?.data.storeName || defaultSettings.storeName, logo: config?.data.logo || "" }, { status: 401 }); }
    // انتهاء الاشتراك يقفل التطبيق: لا بيانات ولا نسخ احتياطي حتى يُفعَّل كود جديد
    const [licenseConfig] = await db.select().from(s.settings).where(eq(s.settings.id, 1));
    if (licenseLocked(licenseConfig?.data, new Date())) return NextResponse.json({ licenseLocked: true, licensePlan: licenseConfig?.data.licensePlan || "", licenseExpires: licenseConfig?.data.licenseExpires || "", storeName: licenseConfig?.data.storeName || defaultSettings.storeName, logo: licenseConfig?.data.logo || "", currentUser: publicUser(user) }, { status: 402 });
    const view = request.nextUrl.searchParams.get("view") || "";
    const params = request.nextUrl.searchParams;
    if (view === "returnCheck") return NextResponse.json(await returnCheck(params.get("number"), new Date()));
    if (["extras", "deadStock", "supplierPrices", "archive", "history", "invoiceItems", "ledger", "invoiceSearch"].includes(view)) return NextResponse.json(await extrasGet(view, user, params));
    // اقتراح 4: النسخة الاحتياطية (عادية أو مشفرة)
    if (view === "backup") {
      if (user.role !== "admin") throw new InputError("هذه العملية متاحة لمدير النظام فقط", 403);
      const data = await buildBackupData();
      const key = process.env.BACKUP_ENCRYPTION_KEY || "";
      if (params.get("encrypted") === "1" && key) {
        const plain = JSON.stringify(data);
        return NextResponse.json({ version: "CASHYOU-1", encrypted: true, exportedAt: data.exportedAt, ...encryptBackup(plain, key) }, { headers: { "Content-Disposition": `attachment; filename="cashyou-backup-${new Date().toISOString().slice(0, 10)}.enc.json"` } });
      }
      return NextResponse.json(data, { headers: { "Content-Disposition": `attachment; filename="cashyou-backup-${new Date().toISOString().slice(0, 10)}.json"` } });
    }
    // اقتراح 3: ملخص خفيف للوحة الرئيسية (بدون تحميل كل البيانات)
    if (view === "summary") {
      const today = new Date().toISOString().slice(0, 10);
      const [invCount] = await db.select({ value: count() }).from(s.invoices);
      const [todaySales] = await db.select({ total: sql<number>`coalesce(sum(${s.invoices.total}),0)`, profit: sql<number>`coalesce(sum(${s.invoices.total} - ${s.invoices.cost}),0)`, n: count() }).from(s.invoices).where(and(eq(s.invoices.type, "sale"), gte(s.invoices.createdAt, new Date(`${today}T00:00:00Z`))));
      const [lowCount] = await db.select({ value: count() }).from(s.products).where(and(eq(s.products.active, true), sql`${s.products.stock} <= ${s.products.minStock}`));
      const [overdue] = await db.select({ value: count() }).from(s.installments).where(and(lte(s.installments.dueDate, today), sql`${s.installments.paid} < ${s.installments.amount}`));
      const [config] = await db.select().from(s.settings).where(eq(s.settings.id, 1));
      const expiring = await db.select().from(s.batches).where(and(sql`${s.batches.quantity} > 0`, sql`${s.batches.expiryDate} is not null`));
      return NextResponse.json({ invoices: invCount.value, todaySales: Number(todaySales.total), todayProfit: Number(todaySales.profit), todayInvoices: todaySales.n, lowStock: lowCount.value, overdueInstallments: overdue.value, expiringBatches: expiring.filter(b => { const d = daysUntilExpiry(b.expiryDate); return d !== null && d >= 0 && d <= 90; }).length, settings: { ...defaultSettings, ...config?.data }, currentUser: publicUser(user) });
    }
    // اقتراح 3: قوائم مرقمة (Pagination) للمنتجات والفواتير والحسابات
    if (view === "products") {
      const { page, pageSize, offset } = parsePageParams(params);
      const q = (params.get("q") || "").trim(); const category = params.get("category") || ""; const warehouse = params.get("warehouse") || ""; const lowOnly = params.get("low") === "1";
      const conditions = [eq(s.products.active, true)];
      if (q) conditions.push(or(ilike(s.products.name, `%${q}%`), ilike(s.products.sku, `%${q}%`))!);
      if (category) conditions.push(eq(s.products.category, category));
      if (warehouse) conditions.push(eq(s.products.warehouse, warehouse));
      if (lowOnly) conditions.push(sql`${s.products.stock} <= ${s.products.minStock}`);
      const where = and(...conditions);
      const [totalRow] = await db.select({ value: count() }).from(s.products).where(where);
      const rows = await db.select().from(s.products).where(where).orderBy(s.products.id).limit(pageSize).offset(offset);
      return NextResponse.json({ rows, total: totalRow.value, page, pageSize });
    }
    if (view === "invoices") {
      const { page, pageSize, offset } = parsePageParams(params);
      const type = params.get("type") || ""; const partyId = params.get("partyId"); const from = params.get("from") || ""; const to = params.get("to") || "";
      const conditions = [];
      if (type) conditions.push(eq(s.invoices.type, type));
      if (partyId) conditions.push(eq(s.invoices.partyId, Number(partyId)));
      if (from) conditions.push(gte(s.invoices.createdAt, new Date(`${from}T00:00:00Z`)));
      if (to) conditions.push(lte(s.invoices.createdAt, new Date(`${to}T23:59:59Z`)));
      const where = conditions.length ? and(...conditions) : undefined;
      const [totalRow] = await db.select({ value: count() }).from(s.invoices).where(where);
      const rows = await db.select().from(s.invoices).where(where).orderBy(desc(s.invoices.createdAt)).limit(pageSize).offset(offset);
      return NextResponse.json({ rows, total: totalRow.value, page, pageSize });
    }
    if (view === "parties") {
      const { page, pageSize, offset } = parsePageParams(params);
      const type = params.get("type") || ""; const q = (params.get("q") || "").trim();
      const conditions = [eq(s.parties.active, true)];
      if (type) conditions.push(eq(s.parties.type, type));
      if (q) conditions.push(or(ilike(s.parties.name, `%${q}%`), ilike(s.parties.phone, `%${q}%`))!);
      const where = and(...conditions);
      const [totalRow] = await db.select({ value: count() }).from(s.parties).where(where);
      const rows = await db.select().from(s.parties).where(where).orderBy(s.parties.id).limit(pageSize).offset(offset);
      return NextResponse.json({ rows, total: totalRow.value, page, pageSize });
    }
    // اقتراح 3: بحث خادم سريع (يُستخدم في البحث العام)
    if (view === "search") {
      const q = (params.get("q") || "").trim();
      if (q.length < 1) return NextResponse.json({ products: [], parties: [], invoices: [] });
      const like = `%${q}%`;
      const [products, parties, invoices] = await Promise.all([
        db.select().from(s.products).where(and(eq(s.products.active, true), or(ilike(s.products.name, like), ilike(s.products.sku, like))!)).orderBy(s.products.id).limit(10),
        db.select().from(s.parties).where(and(eq(s.parties.active, true), or(ilike(s.parties.name, like), ilike(s.parties.phone, like))!)).orderBy(s.parties.id).limit(10),
        db.select().from(s.invoices).where(or(ilike(s.invoices.partyName, like), sql`${s.invoices.number}::text ilike ${like}`)!).orderBy(desc(s.invoices.createdAt)).limit(10),
      ]);
      return NextResponse.json({ products, parties, invoices });
    }
    // اقتراح 16: تقارير متقدمة محسوبة على الخادم
    if (view === "report") {
      const kind = params.get("kind") || "abc";
      const from = params.get("from") || new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
      const to = params.get("to") || new Date().toISOString().slice(0, 10);
      const fromDate = new Date(`${from}T00:00:00Z`); const toDate = new Date(`${to}T23:59:59Z`);
      const invoiceRows = await db.select().from(s.invoices).where(and(gte(s.invoices.createdAt, fromDate), lte(s.invoices.createdAt, toDate)));
      const invoices = invoiceRows.map(i => ({ ...i, createdAt: i.createdAt.toISOString() }));
      const items = await db.select().from(s.invoiceItems);
      const invoiceIds = new Set(invoices.map(i => i.id));
      const scopedItems = items.filter(i => invoiceIds.has(i.invoiceId));
      if (kind === "profitability-product") return reportOut(kind, from, to, profitabilityByProduct(invoices, scopedItems, scopedItems), params.get("format"));
      if (kind === "profitability-party") return reportOut(kind, from, to, profitabilityByParty(invoices), params.get("format"));
      if (kind === "profitability-cashier") return reportOut(kind, from, to, profitabilityByCashier(invoices), params.get("format"));
      if (kind === "forecast") {
        const products = await db.select().from(s.products).where(eq(s.products.active, true));
        return reportOut(kind, from, to, stockForecast(products, invoices, scopedItems, 30), params.get("format"));
      }
      const byProduct = profitabilityByProduct(invoices, scopedItems, scopedItems).map(r => ({ productId: r.productId, name: r.name, revenue: r.revenue }));
      return reportOut(kind, from, to, abcAnalysis(byProduct), params.get("format"));
    }
    // اقتراح 9: التشغيلات القريبة من انتهاء الصلاحية
    if (view === "expiring") {
      const within = Math.min(365, Math.max(1, Number(params.get("within")) || 90));
      const rows = await db.select().from(s.batches).where(sql`${s.batches.quantity} > 0 and ${s.batches.expiryDate} is not null`);
      const enriched = rows.map(b => ({ ...b, daysLeft: daysUntilExpiry(b.expiryDate) })).filter(b => b.daysLeft !== null && b.daysLeft >= 0 && b.daysLeft <= within).sort((a, b) => (a.daysLeft || 0) - (b.daysLeft || 0));
      return NextResponse.json({ rows: enriched });
    }
    return NextResponse.json(await bootstrap(user));
  } catch (error) { return fail(error); }
}

// اقتراح 16: تصدير التقارير بصيغة JSON أو Excel (xlsx)
async function reportOut(kind: string, from: string, to: string, rowList: object[], format: string | null) {
  const rows = rowList as Record<string, unknown>[];
  if (format !== "xlsx") return NextResponse.json({ kind, from, to, rows });
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(kind.slice(0, 31));
  const headers = rows.length ? Object.keys(rows[0]) : ["لا توجد بيانات"];
  sheet.addRow(headers);
  sheet.getRow(1).font = { bold: true };
  for (const row of rows) sheet.addRow(headers.map(h => row[h] as ExcelJS.CellValue));
  sheet.columns.forEach(column => { column.width = 18; });
  const buffer = await workbook.xlsx.writeBuffer();
  return new NextResponse(new Uint8Array(buffer as ArrayBuffer), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="report-${kind}-${from}.xlsx"` } });
}

// اقتراح 28: قراءة ملف الاستيراد (CSV نصي أو Excel بترميز base64)
async function readImportRows(b: Record<string, unknown>) {
  if (typeof b.csvText === "string") {
    if (b.csvText.length > 3_000_000) throw new InputError("حجم الملف كبير جدًا (الحد 3 ميجابايت)");
    return mapRows(parseCsv(b.csvText));
  }
  if (typeof b.fileBase64 === "string") {
    if (b.fileBase64.length > 4_000_000) throw new InputError("حجم الملف كبير جدًا (الحد 3 ميجابايت)");
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(Buffer.from(b.fileBase64, "base64") as never);
    const sheet = workbook.worksheets[0];
    if (!sheet) throw new InputError("الملف لا يحتوي على أوراق عمل");
    const table: string[][] = [];
    sheet.eachRow({ includeEmpty: false }, row => {
      const cells: string[] = [];
      for (let c = 1; c <= Math.max(row.cellCount, 1); c++) cells.push(String(row.getCell(c).text ?? ""));
      table.push(cells);
    });
    return mapRows(table);
  }
  throw new InputError("اختر ملف CSV أو Excel");
}
const IMPORT_LABELS: Record<string, string> = { sku: "الكود", name: "اسم الصنف", price: "سعر البيع" };

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
interface InvoiceInput { paymentRef?: string; redeemPoints?: number; originalInvoiceNumber?: number; managerUsername?: string; managerPassword?: string; type: string; partyId: number | null; items: { productId: number; quantity: number; price: number; unitFactor?: number; batchNumber?: string; expiryDate?: string }[]; paid: number; paymentMethod: string; note?: string; overpayment?: string }

// منطق إنشاء الفاتورة المشترك (بيع/شراء/مرتجع + استلام أمر شراء + تحويل عرض سعر + تنفيذ حجز)
async function runInvoice(tx: Tx, user: typeof s.users.$inferSelect, input: InvoiceInput) {
  const type = input.type;
  if (!["sale", "purchase", "sale-return", "purchase-return"].includes(type)) throw new InputError("نوع فاتورة غير صحيح");
  if (user.role !== "admin" && !user.permissions.includes(type)) throw new InputError("ليس لديك صلاحية لهذا النوع من الفواتير", 403);
  if (!Array.isArray(input.items) || !input.items.length || input.items.length > 300) throw new InputError("أضف صنفاً واحداً على الأقل إلى الفاتورة");
  await tx.execute(sql`select pg_advisory_xact_lock(73015942)`);
  const items: (typeof s.invoiceItems.$inferInsert)[] = []; let total = 0, cost = 0;
  const productIds = new Set<number>();
  for (const item of input.items) {
    const productId = id(item.productId); if (productIds.has(productId)) throw new InputError("الصنف مكرر في الفاتورة"); productIds.add(productId);
    const [p] = await tx.select().from(s.products).where(and(eq(s.products.id, productId), eq(s.products.active, true))).for("update"); if (!p) throw new InputError("أحد الأصناف غير متاح");
    const factor = item.unitFactor != null ? Number(item.unitFactor) : 1;
    if (!Number.isInteger(factor) || factor < 1) throw new InputError("معامل تحويل الوحدة غير صحيح");
    const unitQty = num(item.quantity, "كمية موجبة", 1);
    const baseQty = toBaseQuantity(unitQty, factor);
    const price = num(item.price, "سعر موجب", .01);
    const direction = type === "sale" || type === "purchase-return" ? -1 : 1;
    if (p.stock + direction * baseQty < 0) throw new InputError(`الكمية غير كافية للصنف: ${p.name} (المتاح ${p.stock})`);
    // اقتراح 10: خصم الحجوزات النشطة من المتاح عند البيع
    if (type === "sale") {
      const [reserved] = await tx.select({ value: sql<number>`coalesce(sum(${s.reservations.quantity}),0)` }).from(s.reservations).where(and(eq(s.reservations.productId, p.id), eq(s.reservations.status, "active")));
      const available = p.stock - Number(reserved.value);
      if (baseQty > available) throw new InputError(`الكمية المطلوبة من "${p.name}" تتجاوز المتاح بعد الحجوزات (${available} متاح، ${Number(reserved.value)} محجوز)`);
    }
    await tx.update(s.products).set({ stock: p.stock + direction * baseQty }).where(eq(s.products.id, p.id));
    await tx.insert(s.stockMoves).values({ productId: p.id, quantity: direction * baseQty, reason: type });
    // اقتراح 9: خصم FEFO من التشغيلات عند البيع/مرتجع المشتريات، وإنشاء تشغيلة عند الشراء
    if (direction === -1) {
      const productBatches = await tx.select().from(s.batches).where(and(eq(s.batches.productId, p.id), sql`${s.batches.quantity} > 0`)).for("update");
      if (productBatches.length) {
        // المخزون الإجمالي هو المرجع؛ التشغيلات قد تغطي جزءاً فقط (أصناف قديمة قبل تتبع التشغيلات)
        const trackedQty = productBatches.reduce((sum, b) => sum + b.quantity, 0);
        const allocations = allocateFEFO(productBatches, Math.min(baseQty, trackedQty));
        for (const alloc of allocations) {
          const batch = productBatches.find(b => b.id === alloc.batchId)!;
          await tx.update(s.batches).set({ quantity: batch.quantity - alloc.quantity }).where(eq(s.batches.id, batch.id));
        }
      }
    } else if (type === "purchase" && item.batchNumber) {
      await tx.insert(s.batches).values({ productId: p.id, batchNumber: text(item.batchNumber, "رقم التشغيلة"), expiryDate: item.expiryDate || null, quantity: baseQty });
    }
    // العروض: يطبّق الخادم العرض المفعّل للصنف (بيع بالقطعة فقط)، فلا يعتمد على سعر يرسله المتصفح
    const promo = type === "sale" && factor === 1 ? activeRule(await tx.select().from(s.promotions).orderBy(s.promotions.id), p.id) : undefined;
    const promoTotal = promo ? promoLineTotal(promo, unitQty, price) : null;
    const lineTotal = promoTotal ?? round(unitQty * price);
    items.push({ invoiceId: 0, productId, sku: p.sku, name: p.name, unit: p.unit, quantity: baseQty, price: promoTotal !== null ? round(promoTotal / unitQty) : price, cost: p.cost }); total += lineTotal; cost += baseQty * p.cost;
  }
  total = round(total); cost = round(cost);
  const isReturn = type.includes("return"); const isSupplier = type === "purchase" || type === "purchase-return";
  let party: typeof s.parties.$inferSelect | undefined;
  if (input.partyId) { [party] = await tx.select().from(s.parties).where(and(eq(s.parties.id, id(input.partyId)), eq(s.parties.active, true))).for("update"); if (!party) throw new InputError("حساب العميل أو المورد غير موجود أو مؤرشف"); }
  if (party && party.type !== (isSupplier ? "supplier" : "customer")) throw new InputError("نوع الحساب لا يتوافق مع الفاتورة");
  // المرتجع يشير لفاتورة بيع أصلية على نفس العميل، وبعد مدة الإرجاع يحتاج موافقة مدير
  let originalInvoiceId: number | null = null;
  if (type === "sale-return") {
    const number = Math.trunc(Number(input.originalInvoiceNumber));
    const [original] = number > 0 ? await tx.select().from(s.invoices).where(eq(s.invoices.number, number)).limit(1) : [];
    if (!original || original.type !== "sale") throw new InputError("اكتب رقم فاتورة البيع الأصلية للمرتجع");
    if (original.partyId && party?.id !== original.partyId) throw new InputError("المرتجع يجب أن يكون على نفس العميل في الفاتورة الأصلية");
    const [cfgRow] = await tx.select().from(s.settings).where(eq(s.settings.id, 1));
    const returnDays = Number.isFinite(Number((cfgRow?.data as { returnDays?: unknown } | undefined)?.returnDays)) ? Number((cfgRow?.data as { returnDays?: unknown }).returnDays) : 14;
    if (!returnWithinPolicy(new Date(original.createdAt), returnDays, new Date()) && user.role !== "admin") {
      const approved = await managerApproves(String(input.managerUsername || ""), String(input.managerPassword || ""));
      if (!approved) throw new InputError("المرتجع بعد المدة المسموحة ويحتاج موافقة مدير (اسم مستخدم وكلمة مرور المدير)", 403);
    }
    originalInvoiceId = original.id;
  }
  // نقاط الولاء: استبدال النقاط بخصم على البيع، وكسب نقاط على صافي البيع (وخصم النقاط عند المرتجع)
  let discount = 0, loyaltyRedeemed = 0, loyaltyEarned = 0;
  if (party && !isSupplier && (type === "sale" || type === "sale-return")) {
    const [cfgRow] = await tx.select().from(s.settings).where(eq(s.settings.id, 1));
    const cfg = { ...defaultSettings, ...(cfgRow?.data || {}) };
    const rate = Number(cfg.loyaltyEarnPer100) || 0; const value = Number(cfg.loyaltyPointValue) || 0;
    if (type === "sale") {
      const redeem = Math.max(0, Math.trunc(Number(input.redeemPoints) || 0));
      if (redeem > 0) {
        if (!value) throw new InputError("استبدال النقاط غير مفعّل من الإعدادات");
        if (redeem > party.points) throw new InputError("نقاط العميل غير كافية");
        discount = round(Math.min(redeem * value, total));
        loyaltyRedeemed = Math.min(redeem, Math.ceil(discount / value));
      }
      total = round(total - discount);
      loyaltyEarned = rate ? Math.floor(total * rate / 100) : 0;
    } else {
      loyaltyEarned = -Math.min(party.points, rate ? Math.floor(total * rate / 100) : 0);
    }
  }
  const tendered = num(input.paid, "المبلغ المدفوع"); const paid = Math.min(tendered, total);
  if (total > paid && !party) throw new InputError("اختر حساب العميل أو المورد لحفظ فاتورة آجلة");
  const extra = input.overpayment === "credit" && party && !isReturn ? round(tendered - paid) : 0;
  const balanceDelta = round((total - paid) * (isReturn ? -1 : 1) - extra);
  if (party && !isSupplier && !isReturn && balanceDelta > 0 && party.balance + balanceDelta > party.creditLimit) throw new InputError("قيمة الفاتورة تتجاوز الحد الائتماني للعميل");
  const [max] = await tx.select({ max: sql<number>`coalesce(max(${s.invoices.number}), 5000)` }).from(s.invoices); const number = Number(max.max) + 1;
  const method = ["نقدي", "فيزا / شبكة", "إنستاباي / محفظة", "آجل / تقسيط"].includes(input.paymentMethod) ? input.paymentMethod : "نقدي";
  const [inv] = await tx.insert(s.invoices).values({ number, type, partyId: party?.id || null, partyName: party?.name || (isSupplier ? "مورد نقدي" : "عميل نقدي"), total, paid, cost, paymentMethod: method, paymentRef: input.paymentRef || "", userName: user.name, note: text(input.note || "", "", false), discount, loyaltyEarned, loyaltyRedeemed, originalInvoiceId }).returning();
  await tx.insert(s.invoiceItems).values(items.map(i => ({ ...i, invoiceId: inv.id })));
  if (party) {
    await tx.update(s.parties).set({ balance: round(party.balance + balanceDelta), points: party.points - loyaltyRedeemed + loyaltyEarned }).where(eq(s.parties.id, party.id));
    await tx.insert(s.ledger).values({ partyId: party.id, invoiceId: inv.id, description: `${isReturn ? "مرتجع" : "فاتورة"} #${number}`, debit: isReturn ? 0 : total, credit: isReturn ? total : 0 });
    if (paid + extra > 0) await tx.insert(s.ledger).values({ partyId: party.id, invoiceId: inv.id, description: `${isReturn ? "رد قيمة" : "سداد"} فاتورة #${number}`, debit: isReturn ? paid : 0, credit: isReturn ? 0 : round(paid + extra) });
  }
  if (paid + extra > 0) await tx.insert(s.cashEntries).values({ type: (type === "sale" || type === "purchase-return") ? "in" : "out", category: isReturn ? "مرتجعات" : isSupplier ? "مشتريات" : "مبيعات", description: `فاتورة #${number}`, amount: round(paid + extra), paymentMethod: method, invoiceId: inv.id, userName: user.name });
  // اقتراح 13: إدراج إشعار فاتورة تلقائيًا في صندوق الإشعارات
  if (party?.phone) {
    const [config] = await tx.select().from(s.settings).where(eq(s.settings.id, 1));
    const storeName = String(config?.data.storeName || defaultSettings.storeName);
    await tx.insert(s.notifications).values({ channel: "whatsapp", recipient: party.phone, message: buildMessage("invoice", { partyName: party.name, number, total, paid, remaining: round(total - paid), storeName }), relatedType: "invoice", relatedId: inv.id });
  }
  return inv;
}

export async function POST(request: NextRequest) {
  try {
    const origin = request.headers.get("origin"); if (origin && new URL(origin).host !== request.headers.get("host") && new URL(origin).host !== request.headers.get("x-forwarded-host")) throw new InputError("طلب غير مسموح", 403);
    await ensureSeed(); const b = await request.json(); const action = String(b.action || "");
    // الاشتراك المنتهي: مسموح فقط بتسجيل الدخول/الخروج والتفعيل والاتصال، وكل ما عداها مقفل
    const LOCK_EXEMPT_ACTIONS = new Set(["login", "pinLogin", "logout", "activate", "testConnection"]);
    if (!LOCK_EXEMPT_ACTIONS.has(action)) {
      const [lockConfig] = await db.select().from(s.settings).where(eq(s.settings.id, 1));
      if (licenseLocked(lockConfig?.data, new Date())) throw new InputError("انتهى اشتراك PRO SALES. أدخل كود التفعيل الجديد للمتابعة", 402);
    }
    // اقتراح 2: تسجيل الدخول بكلمة المرور مع حد محاولات في قاعدة البيانات
    if (action === "login") {
      const key = attemptKey(clientIp(request), String(b.username || ""));
      if (await isLocked(key)) throw new InputError("تم قفل المحاولات مؤقتًا بعد محاولات فاشلة. يرجى المحاولة بعد 15 دقيقة", 429);
      const [user] = await db.select().from(s.users).where(and(eq(s.users.username, text(b.username, "اسم المستخدم")), eq(s.users.active, true)));
      if (!user || !verifyPassword(String(b.password || ""), user.passwordHash)) { const r = await recordFailure(key); throw new InputError(r.locked ? "تم قفل المحاولات مؤقتًا بعد محاولات فاشلة. يرجى المحاولة بعد 15 دقيقة" : "اسم المستخدم أو كلمة المرور غير صحيحة", r.locked ? 429 : 401); }
      await clearAttempts(key); await createSession(user.id); return NextResponse.json({ ok: true });
    }
    // اقتراح 2: الدخول السريع بالرقم السري (PIN) للكاشير
    if (action === "pinLogin") {
      const key = attemptKey(clientIp(request), String(b.username || ""));
      if (await isLocked(key)) throw new InputError("تم قفل المحاولات مؤقتًا. يرجى المحاولة بعد 15 دقيقة", 429);
      const [user] = await db.select().from(s.users).where(and(eq(s.users.username, text(b.username, "اسم المستخدم")), eq(s.users.active, true)));
      if (!user || !verifyPin(String(b.pin || ""), user.pinHash)) { const r = await recordFailure(key); throw new InputError(r.locked ? "تم قفل المحاولات مؤقتًا. يرجى المحاولة بعد 15 دقيقة" : "الرقم السري غير صحيح", r.locked ? 429 : 401); }
      await clearAttempts(key); await createSession(user.id); return NextResponse.json({ ok: true });
    }
    // أول تشغيل فقط: إنشاء حساب المدير الأول، ومرفوض إذا وُجد مستخدم بالفعل
    if (action === "setupFirstUser") {
      const username = text(b.username, "اسم الدخول"); const name = text(b.name, "الاسم");
      const passwordError = validatePasswordStrength(String(b.password || "")); if (passwordError) throw new InputError(passwordError);
      const passwordHash = hashPassword(String(b.password));
      const created = await db.transaction(async tx => {
        await tx.execute(sql`select pg_advisory_xact_lock(73015942)`);
        const [existing] = await tx.select({ id: s.users.id }).from(s.users).limit(1);
        if (existing) return null;
        const [row] = await tx.insert(s.users).values({ username, name, role: "admin", permissions: ["all"], active: true, passwordHash }).returning({ id: s.users.id });
        return row;
      });
      if (!created) throw new InputError("تم إنشاء حساب المدير بالفعل. سجّل الدخول", 409);
      await createSession(created.id); return NextResponse.json({ ok: true });
    }
    if (action === "logout") { const store = await cookies(); const token = store.get("cashyou_session")?.value; if (token) await db.delete(s.sessions).where(eq(s.sessions.tokenHash, hashToken(token))); store.delete("cashyou_session"); return NextResponse.json({ ok: true }); }
    const user = await getCurrentUser(); if (!user) throw new InputError("يرجى تسجيل الدخول", 401);
    const adminActions = ["saveSettings", "saveUser", "deleteUser", "restore", "activate", "processNotifications", "createBackup", "supportCheck", "wipeData"];
    if (adminActions.includes(action) && user.role !== "admin") throw new InputError("هذه العملية متاحة لمدير النظام فقط", 403);
    const required: Record<string, string> = { ...EXTRA_PERMISSIONS, saveProduct: "inventory", deleteProduct: "inventory", stocktake: "inventory", saveExpense: "treasury", shift: "treasury", collectInstallment: "installments", createPlan: "installments", saveProductUnit: "inventory", deleteProductUnit: "inventory", saveBatch: "inventory", deleteBatch: "inventory", savePurchaseOrder: "purchase", receivePurchaseOrder: "purchase", cancelPurchaseOrder: "purchase", saveQuotation: "sale", convertQuotation: "sale", cancelQuotation: "sale", createReservation: "sale", releaseReservation: "sale", fulfillReservation: "sale", stocktakeSession: "inventory", restoreProduct: "inventory", importProductsPreview: "inventory", importProductsCommit: "inventory", importUndo: "inventory" };
    if (user.role !== "admin" && required[action] && !user.permissions.includes(required[action]) && !(user.role === "accountant" && ["treasury", "installments", "customers"].includes(required[action]))) throw new InputError("لا تملك الصلاحية لإجراء هذه العملية", 403);
    let result: unknown = undefined;
    if (EXTRA_ACTIONS.includes(action)) { result = await runExtraAction(action, b, user); }
    else if (TRAINING_BLOCKED.includes(action) && await trainingOn()) { result = { training: true, message: "وضع التدريب مفعّل: لم يتم حفظ العملية فعلياً" }; }
    else if (action === "setPin") {
      const error = validatePin(String(b.pin || "")); if (error) throw new InputError(error);
      await db.update(s.users).set({ pinHash: hashPin(String(b.pin)) }).where(eq(s.users.id, user.id));
      result = { ok: true };
    } else if (action === "saveProduct") {
      const stock = num(b.stock, "عدد صحيح للمخزون"); if (!Number.isInteger(stock)) throw new InputError("المخزون يجب أن يكون عدداً صحيحاً");
      const values = { sku: text(b.sku, "كود الصنف"), name: text(b.name, "اسم الصنف"), category: text(b.category, "التصنيف"), unit: text(b.unit, "الوحدة"), cost: num(b.cost), price: num(b.price, "سعر البيع", .01), wholesalePrice: num(b.wholesalePrice), stock, minStock: Math.trunc(num(b.minStock)), expiry: text(b.expiry, "", false) || null, warehouse: text(b.warehouse, "المخزن") };
      const [duplicate] = await db.select().from(s.products).where(eq(s.products.sku, values.sku)); if (duplicate && duplicate.id !== Number(b.id)) throw new InputError("كود الصنف مستخدم بالفعل");
      result = await db.transaction(async tx => { if (b.id) { const [p] = await tx.select().from(s.products).where(eq(s.products.id, id(b.id))).for("update"); if (!p) throw new InputError("الصنف غير موجود"); if (p.stock !== stock) await tx.insert(s.stockMoves).values({ productId: p.id, quantity: stock - p.stock, reason: "تعديل بيانات الصنف" }); return (await tx.update(s.products).set({ ...values, active: true }).where(eq(s.products.id, p.id)).returning())[0]; } const [p] = await tx.insert(s.products).values(values).returning(); if (stock) await tx.insert(s.stockMoves).values({ productId: p.id, quantity: stock, reason: "رصيد افتتاحي" }); return p; });
    } else if (action === "deleteProduct") {
      await db.update(s.products).set({ active: false }).where(eq(s.products.id, id(b.id)));
    } else if (action === "restoreProduct") {
      // اقتراح 47: التراجع عن أرشفة الصنف
      await db.update(s.products).set({ active: true }).where(eq(s.products.id, id(b.id)));
    } else if (action === "stocktake") {
      const quantity = num(b.quantity, "كمية صحيحة"); if (!Number.isInteger(quantity)) throw new InputError("أدخل كمية صحيحة");
      await db.transaction(async tx => { const [p] = await tx.select().from(s.products).where(eq(s.products.id, id(b.id))).for("update"); if (!p) throw new InputError("الصنف غير موجود"); await tx.update(s.products).set({ stock: quantity }).where(eq(s.products.id, p.id)); await tx.insert(s.stockMoves).values({ productId: p.id, quantity: quantity - p.stock, reason: text(b.reason, "سبب التسوية") }); });
    // اقتراح 27: جلسة جرد بالماسح — تطبيق الفروق دفعة واحدة داخل معاملة
    } else if (action === "stocktakeSession") {
      const parsed = normalizeCountLines(b.lines); if ("error" in parsed) throw new InputError(parsed.error);
      const reason = text(b.reason || "جرد بالماسح", "سبب التسوية", false) || "جرد بالماسح";
      result = await db.transaction(async tx => {
        const ids = parsed.lines.map(l => l.productId);
        const rows = await tx.select().from(s.products).where(inArray(s.products.id, ids)).for("update");
        if (rows.length !== ids.length) throw new InputError("بعض الأصناف في الجلسة لم تعد موجودة. أعد فتح الجلسة");
        const changes: { productId: number; name: string; expected: number; counted: number; diff: number }[] = [];
        for (const line of parsed.lines) {
          const product = rows.find(r => r.id === line.productId)!;
          const diff = line.counted - product.stock;
          if (diff === 0) continue;
          await tx.update(s.products).set({ stock: line.counted }).where(eq(s.products.id, product.id));
          await tx.insert(s.stockMoves).values({ productId: product.id, quantity: diff, reason: `${reason} (جلسة جرد)` });
          changes.push({ productId: product.id, name: product.name, expected: product.stock, counted: line.counted, diff });
        }
        return { adjusted: changes.length, unchanged: parsed.lines.length - changes.length, changes: changes.sort((a, c) => Math.abs(c.diff) - Math.abs(a.diff)) };
      });
    // اقتراح 28: معاينة الاستيراد بدون كتابة
    } else if (action === "importProductsPreview") {
      const parsed = await readImportRows(b);
      if (parsed.missing.length) throw new InputError(`أعمدة إلزامية مفقودة في الملف: ${parsed.missing.map(f => IMPORT_LABELS[f] || f).join("، ")}`);
      const existing = await db.select({ sku: s.products.sku }).from(s.products);
      const report = validateImportRows(parsed.rows, new Set(existing.map(e => e.sku)));
      result = { rows: parsed.rows.length, valid: report.rows.length, creates: report.creates, updates: report.updates, errorCount: report.errors.length, errors: report.errors.slice(0, 200), sample: report.rows.slice(0, 5) };
    // اقتراح 28: تنفيذ الاستيراد (يرفض أي ملف فيه أخطاء) مع سجل للتراجع
    } else if (action === "importProductsCommit") {
      const parsed = await readImportRows(b);
      if (parsed.missing.length) throw new InputError(`أعمدة إلزامية مفقودة في الملف: ${parsed.missing.map(f => IMPORT_LABELS[f] || f).join("، ")}`);
      const existing = await db.select({ sku: s.products.sku }).from(s.products);
      const report = validateImportRows(parsed.rows, new Set(existing.map(e => e.sku)));
      if (report.errors.length) throw new InputError(`الملف يحتوي على ${report.errors.length} خطأ. صحّحه ثم أعد الاستيراد`);
      if (!report.rows.length) throw new InputError("لا توجد صفوف صالحة للاستيراد");
      result = await db.transaction(async tx => {
        await tx.execute(sql`select pg_advisory_xact_lock(73015942)`);
        const current = await tx.select().from(s.products).where(inArray(s.products.sku, report.rows.map(r => r.sku))).for("update");
        const bySku = new Map(current.map(p => [p.sku, p]));
        const createdIds: number[] = []; const snapshots: Record<string, unknown>[] = [];
        for (const row of report.rows) {
          const previous = bySku.get(row.sku);
          if (previous) {
            snapshots.push({ ...previous });
            const newStock = row.stock === null ? previous.stock : row.stock;
            await tx.update(s.products).set({ name: row.name, category: row.category, unit: row.unit, cost: row.cost, price: row.price, wholesalePrice: row.wholesalePrice, minStock: row.minStock, warehouse: row.warehouse, active: true, stock: newStock }).where(eq(s.products.id, previous.id));
            if (newStock !== previous.stock) await tx.insert(s.stockMoves).values({ productId: previous.id, quantity: newStock - previous.stock, reason: "استيراد ملف" });
          } else {
            const [inserted] = await tx.insert(s.products).values({ sku: row.sku, name: row.name, category: row.category, unit: row.unit, cost: row.cost, price: row.price, wholesalePrice: row.wholesalePrice, minStock: row.minStock, warehouse: row.warehouse, stock: row.stock ?? 0, active: true }).returning({ id: s.products.id });
            createdIds.push(inserted.id);
            if ((row.stock ?? 0) !== 0) await tx.insert(s.stockMoves).values({ productId: inserted.id, quantity: row.stock ?? 0, reason: "رصيد افتتاحي (استيراد)" });
          }
        }
        const [run] = await tx.insert(s.importRuns).values({ kind: "products", createdBy: user.name, createdIds, snapshots, summary: { created: createdIds.length, updated: snapshots.length } }).returning({ id: s.importRuns.id });
        return { runId: run.id, created: createdIds.length, updated: snapshots.length };
      });
    // اقتراح 28: التراجع عن عملية استيراد (استعادة القيم السابقة وتعطيل الأصناف الجديدة)
    } else if (action === "importUndo") {
      const runId = id(b.runId);
      result = await db.transaction(async tx => {
        await tx.execute(sql`select pg_advisory_xact_lock(73015942)`);
        const [run] = await tx.select().from(s.importRuns).where(eq(s.importRuns.id, runId)).for("update");
        if (!run) throw new InputError("عملية الاستيراد غير موجودة");
        if (run.status !== "applied") throw new InputError("تم التراجع عن هذه العملية من قبل");
        for (const snap of run.snapshots as Record<string, unknown>[]) {
          const [current] = await tx.select().from(s.products).where(eq(s.products.id, Number(snap.id))).for("update");
          if (!current) continue;
          const restoredStock = Number(snap.stock);
          await tx.update(s.products).set({ name: String(snap.name), category: String(snap.category), unit: String(snap.unit), cost: String(snap.cost) as never, price: String(snap.price) as never, wholesalePrice: String(snap.wholesalePrice) as never, minStock: Number(snap.minStock), warehouse: String(snap.warehouse), active: snap.active !== false, stock: restoredStock }).where(eq(s.products.id, current.id));
          if (restoredStock !== current.stock) await tx.insert(s.stockMoves).values({ productId: current.id, quantity: restoredStock - current.stock, reason: "تراجع عن استيراد" });
        }
        for (const productId of run.createdIds) {
          const [current] = await tx.select().from(s.products).where(eq(s.products.id, productId)).for("update");
          if (!current) continue;
          await tx.update(s.products).set({ active: false, stock: 0 }).where(eq(s.products.id, productId));
          if (current.stock !== 0) await tx.insert(s.stockMoves).values({ productId, quantity: -current.stock, reason: "تراجع عن استيراد" });
        }
        await tx.update(s.importRuns).set({ status: "undone" }).where(eq(s.importRuns.id, runId));
        return { undone: run.snapshots.length + run.createdIds.length };
      });
    // اقتراح 8: إدارة وحدات الصنف
    } else if (action === "saveProductUnit") {
      const productId = id(b.productId);
      const [product] = await db.select().from(s.products).where(eq(s.products.id, productId)); if (!product) throw new InputError("الصنف غير موجود");
      const name = text(b.name, "اسم الوحدة"); const factor = Math.trunc(num(b.factor, "معامل التحويل", 1));
      const existing = await db.select().from(s.productUnits).where(eq(s.productUnits.productId, productId));
      const error = validateUnit(name, factor, existing, b.id ? Number(b.id) : undefined); if (error) throw new InputError(error);
      const price = b.price != null && b.price !== "" ? num(b.price, "سعر الوحدة", .01) : null;
      const barcode = text(b.barcode || "", "", false);
      if (b.id) { result = (await db.update(s.productUnits).set({ name, factor, barcode, price }).where(eq(s.productUnits.id, id(b.id))).returning())[0]; }
      else result = (await db.insert(s.productUnits).values({ productId, name, factor, barcode, price }).returning())[0];
    } else if (action === "deleteProductUnit") {
      await db.delete(s.productUnits).where(eq(s.productUnits.id, id(b.id)));
    // اقتراح 9: إدارة التشغيلات
    } else if (action === "saveBatch") {
      const productId = id(b.productId);
      const [product] = await db.select().from(s.products).where(eq(s.products.id, productId)); if (!product) throw new InputError("الصنف غير موجود");
      const quantity = num(b.quantity, "كمية التشغيلة"); if (!Number.isInteger(quantity)) throw new InputError("كمية التشغيلة يجب أن تكون عددًا صحيحًا");
      const expiryDate = text(b.expiryDate || "", "", false) || null;
      if (expiryDate && !/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) throw new InputError("تاريخ الصلاحية غير صحيح");
      const values = { productId, batchNumber: text(b.batchNumber, "رقم التشغيلة"), expiryDate, quantity };
      if (b.id) result = (await db.update(s.batches).set(values).where(eq(s.batches.id, id(b.id))).returning())[0];
      else result = (await db.insert(s.batches).values(values).returning())[0];
    } else if (action === "deleteBatch") {
      const [batch] = await db.select().from(s.batches).where(eq(s.batches.id, id(b.id))); if (!batch) throw new InputError("التشغيلة غير موجودة");
      if (batch.quantity > 0) throw new InputError("لا يمكن حذف تشغيلة بها رصيد. صفِّ الكمية أولًا");
      await db.delete(s.batches).where(eq(s.batches.id, batch.id));
    // اقتراح 10: أوامر الشراء
    } else if (action === "savePurchaseOrder") {
      if (!Array.isArray(b.items) || !b.items.length || b.items.length > 300) throw new InputError("أضف صنفاً واحداً على الأقل لأمر الشراء");
      const supplierPartyId = b.supplierPartyId ? id(b.supplierPartyId) : null;
      let supplierName = "مورد نقدي";
      if (supplierPartyId) { const [p] = await db.select().from(s.parties).where(eq(s.parties.id, supplierPartyId)); if (!p) throw new InputError("المورد غير موجود"); supplierName = p.name; }
      const items = b.items.map((item: { productId: unknown; quantity: unknown; price: unknown }) => ({ productId: id(item.productId), quantity: Math.trunc(num(item.quantity, "كمية موجبة", 1)), price: num(item.price, "سعر موجب", .01) }));
      for (const item of items) if (!Number.isInteger(item.quantity) || item.quantity < 1) throw new InputError("الكمية يجب أن تكون عددًا صحيحًا موجبًا");
      const total = round(items.reduce((a: number, i: { quantity: number; price: number }) => a + i.quantity * i.price, 0));
      result = await db.transaction(async tx => {
        if (b.id) {
          const [order] = await tx.select().from(s.purchaseOrders).where(eq(s.purchaseOrders.id, id(b.id))).for("update"); if (!order || order.status !== "draft") throw new InputError("أمر الشراء غير موجود أو تم استلامه");
          await tx.delete(s.purchaseOrderItems).where(eq(s.purchaseOrderItems.orderId, order.id));
          await tx.update(s.purchaseOrders).set({ supplierPartyId, supplierName, total, note: text(b.note || "", "", false) }).where(eq(s.purchaseOrders.id, order.id));
          for (const item of items) { const [p] = await tx.select().from(s.products).where(eq(s.products.id, item.productId)); await tx.insert(s.purchaseOrderItems).values({ orderId: order.id, productId: item.productId, name: p?.name || "", sku: p?.sku || "", quantity: item.quantity, price: item.price }); }
          return order.id;
        }
        const [max] = await tx.select({ max: sql<number>`coalesce(max(${s.purchaseOrders.number}), 1000)` }).from(s.purchaseOrders);
        const [order] = await tx.insert(s.purchaseOrders).values({ number: Number(max.max) + 1, supplierPartyId, supplierName, status: "draft", total, note: text(b.note || "", "", false), createdBy: user.name }).returning();
        for (const item of items) { const [p] = await tx.select().from(s.products).where(eq(s.products.id, item.productId)); await tx.insert(s.purchaseOrderItems).values({ orderId: order.id, productId: item.productId, name: p?.name || "", sku: p?.sku || "", quantity: item.quantity, price: item.price }); }
        return order.id;
      });
    } else if (action === "receivePurchaseOrder") {
      result = await db.transaction(async tx => {
        const [order] = await tx.select().from(s.purchaseOrders).where(eq(s.purchaseOrders.id, id(b.id))).for("update"); if (!order || order.status === "received" || order.status === "cancelled") throw new InputError("أمر الشراء غير قابل للاستلام");
        const orderItems = await tx.select().from(s.purchaseOrderItems).where(eq(s.purchaseOrderItems.orderId, order.id));
        const remaining = orderItems.filter(i => i.quantity - i.receivedQty > 0);
        if (!remaining.length) throw new InputError("لا توجد كميات متبقية للاستلام");
        const batchesByProduct = new Map<number, { batchNumber?: string; expiryDate?: string }>();
        if (Array.isArray(b.batches)) for (const batch of b.batches) batchesByProduct.set(id(batch.productId), { batchNumber: batch.batchNumber, expiryDate: batch.expiryDate });
        const inv = await runInvoice(tx, user, { type: "purchase", partyId: order.supplierPartyId, items: remaining.map(i => ({ productId: i.productId, quantity: i.quantity - i.receivedQty, price: i.price, ...(batchesByProduct.get(i.productId) || {}) })), paid: num(b.paid ?? order.total, "المبلغ المدفوع"), paymentMethod: text(b.paymentMethod || "نقدي", "", false), note: `استلام أمر شراء #${order.number}` });
        for (const item of remaining) await tx.update(s.purchaseOrderItems).set({ receivedQty: item.quantity }).where(eq(s.purchaseOrderItems.id, item.id));
        await tx.update(s.purchaseOrders).set({ status: "received", receivedAt: new Date() }).where(eq(s.purchaseOrders.id, order.id));
        return inv;
      });
    } else if (action === "cancelPurchaseOrder") {
      const [order] = await db.select().from(s.purchaseOrders).where(eq(s.purchaseOrders.id, id(b.id))); if (!order || order.status === "received") throw new InputError("لا يمكن إلغاء أمر شراء مستلم");
      await db.update(s.purchaseOrders).set({ status: "cancelled" }).where(eq(s.purchaseOrders.id, order.id));
    // اقتراح 10: عروض الأسعار
    } else if (action === "saveQuotation") {
      if (!Array.isArray(b.items) || !b.items.length || b.items.length > 300) throw new InputError("أضف صنفاً واحداً على الأقل لعرض السعر");
      const partyId = b.partyId ? id(b.partyId) : null;
      let partyName = "عميل نقدي";
      if (partyId) { const [p] = await db.select().from(s.parties).where(eq(s.parties.id, partyId)); if (!p) throw new InputError("العميل غير موجود"); partyName = p.name; }
      const items = b.items.map((item: { productId: unknown; quantity: unknown; price: unknown; unit?: unknown }) => ({ productId: id(item.productId), quantity: Math.trunc(num(item.quantity, "كمية موجبة", 1)), price: num(item.price, "سعر موجب", .01), unit: text(item.unit || "قطعة", "", false) || "قطعة" }));
      for (const item of items) if (!Number.isInteger(item.quantity) || item.quantity < 1) throw new InputError("الكمية يجب أن تكون عددًا صحيحًا موجبًا");
      const total = round(items.reduce((a: number, i: { quantity: number; price: number }) => a + i.quantity * i.price, 0));
      const validUntil = text(b.validUntil || "", "", false) || null;
      result = await db.transaction(async tx => {
        if (b.id) {
          const [q] = await tx.select().from(s.quotations).where(eq(s.quotations.id, id(b.id))).for("update"); if (!q || q.status !== "draft") throw new InputError("عرض السعر غير موجود أو تم تحويله");
          await tx.delete(s.quotationItems).where(eq(s.quotationItems.quotationId, q.id));
          await tx.update(s.quotations).set({ partyId, partyName, total, validUntil, note: text(b.note || "", "", false) }).where(eq(s.quotations.id, q.id));
          for (const item of items) { const [p] = await tx.select().from(s.products).where(eq(s.products.id, item.productId)); await tx.insert(s.quotationItems).values({ quotationId: q.id, productId: item.productId, name: p?.name || "", sku: p?.sku || "", quantity: item.quantity, price: item.price, unit: item.unit }); }
          return q.id;
        }
        const [max] = await tx.select({ max: sql<number>`coalesce(max(${s.quotations.number}), 2000)` }).from(s.quotations);
        const [q] = await tx.insert(s.quotations).values({ number: Number(max.max) + 1, partyId, partyName, status: "draft", total, validUntil, note: text(b.note || "", "", false), createdBy: user.name }).returning();
        for (const item of items) { const [p] = await tx.select().from(s.products).where(eq(s.products.id, item.productId)); await tx.insert(s.quotationItems).values({ quotationId: q.id, productId: item.productId, name: p?.name || "", sku: p?.sku || "", quantity: item.quantity, price: item.price, unit: item.unit }); }
        return q.id;
      });
    } else if (action === "convertQuotation") {
      result = await db.transaction(async tx => {
        const [q] = await tx.select().from(s.quotations).where(eq(s.quotations.id, id(b.id))).for("update"); if (!q || q.status === "converted" || q.status === "cancelled") throw new InputError("عرض السعر غير قابل للتحويل");
        const qItems = await tx.select().from(s.quotationItems).where(eq(s.quotationItems.quotationId, q.id));
        const inv = await runInvoice(tx, user, { type: "sale", partyId: q.partyId, items: qItems.map(i => ({ productId: i.productId, quantity: i.quantity, price: i.price })), paid: 0, paymentMethod: "آجل / تقسيط", note: `تحويل عرض سعر #${q.number}` });
        await tx.update(s.quotations).set({ status: "converted", convertedInvoiceId: inv.id }).where(eq(s.quotations.id, q.id));
        return inv;
      });
    } else if (action === "cancelQuotation") {
      const [q] = await db.select().from(s.quotations).where(eq(s.quotations.id, id(b.id))); if (!q || q.status === "converted") throw new InputError("لا يمكن إلغاء عرض سعر محوّل لفاتورة");
      await db.update(s.quotations).set({ status: "cancelled" }).where(eq(s.quotations.id, q.id));
    // اقتراح 10: حجوزات المخزون
    } else if (action === "createReservation") {
      const productId = id(b.productId); const quantity = Math.trunc(num(b.quantity, "كمية موجبة", 1)); if (quantity < 1) throw new InputError("الكمية يجب أن تكون عددًا صحيحًا موجبًا");
      result = await db.transaction(async tx => {
        const [p] = await tx.select().from(s.products).where(eq(s.products.id, productId)).for("update"); if (!p) throw new InputError("الصنف غير موجود");
        const [reserved] = await tx.select({ value: sql<number>`coalesce(sum(${s.reservations.quantity}),0)` }).from(s.reservations).where(and(eq(s.reservations.productId, productId), eq(s.reservations.status, "active")));
        if (quantity > p.stock - Number(reserved.value)) throw new InputError(`الكمية المطلوبة تتجاوز المتاح بعد الحجوزات (${p.stock - Number(reserved.value)})`);
        const partyId = b.partyId ? id(b.partyId) : null; let partyName = "عميل نقدي";
        if (partyId) { const [party] = await tx.select().from(s.parties).where(eq(s.parties.id, partyId)); if (!party) throw new InputError("العميل غير موجود"); partyName = party.name; }
        const expiresAt = b.expiresAt ? new Date(String(b.expiresAt)) : null;
        if (expiresAt && !Number.isFinite(expiresAt.getTime())) throw new InputError("تاريخ انتهاء الحجز غير صحيح");
        return (await tx.insert(s.reservations).values({ productId, partyId, partyName, quantity, status: "active", expiresAt }).returning())[0];
      });
    } else if (action === "releaseReservation") {
      const [r] = await db.select().from(s.reservations).where(eq(s.reservations.id, id(b.id))); if (!r || r.status !== "active") throw new InputError("الحجز غير نشط");
      await db.update(s.reservations).set({ status: "released" }).where(eq(s.reservations.id, r.id));
    } else if (action === "fulfillReservation") {
      result = await db.transaction(async tx => {
        const [r] = await tx.select().from(s.reservations).where(eq(s.reservations.id, id(b.id))).for("update"); if (!r || r.status !== "active") throw new InputError("الحجز غير نشط");
        const [p] = await tx.select().from(s.products).where(eq(s.products.id, r.productId)); if (!p) throw new InputError("الصنف غير موجود");
        await tx.update(s.reservations).set({ status: "fulfilled" }).where(eq(s.reservations.id, r.id));
        const inv = await runInvoice(tx, user, { type: "sale", partyId: r.partyId, items: [{ productId: r.productId, quantity: r.quantity, price: p.price }], paid: num(b.paid ?? 0, "المبلغ المدفوع"), paymentMethod: text(b.paymentMethod || "نقدي", "", false), note: `تنفيذ حجز #${r.id}` });
        await tx.update(s.reservations).set({ invoiceId: inv.id }).where(eq(s.reservations.id, r.id));
        return inv;
      });
    // اقتراح 13: الإشعارات
    } else if (action === "queueNotification") {
      const channel = b.channel === "sms" ? "sms" : "whatsapp";
      const recipient = text(b.recipient, "رقم الهاتف");
      const kind = (b.kind || "custom") as NotificationKind | "custom";
      let message = text(b.message || "", "", false);
      if (kind !== "custom") message = buildMessage(kind, (b.data || {}) as Record<string, string | number>);
      if (!message) throw new InputError("نص الرسالة مطلوب");
      result = (await db.insert(s.notifications).values({ channel, recipient, message, relatedType: text(b.relatedType || "", "", false), relatedId: b.relatedId ? id(b.relatedId) : null }).returning())[0];
    } else if (action === "processNotifications") {
      const limit = Math.min(100, Math.max(1, Math.floor(Number(b.limit) || 50)));
      const queued = await db.select().from(s.notifications).where(eq(s.notifications.status, "queued")).orderBy(asc(s.notifications.id)).limit(limit);
      let sent = 0, failed = 0, skipped = 0;
      for (const row of queued) {
        const outcome = row.channel === "sms" ? await sendSms(row.recipient, row.message) : await sendWhatsApp(row.recipient, row.message);
        if (outcome.ok) sent++; else if (outcome.skipped) skipped++; else failed++;
        await db.update(s.notifications).set({ status: outcome.ok ? "sent" : outcome.skipped ? "skipped" : "failed", providerRef: outcome.providerRef, error: outcome.error, sentAt: outcome.ok ? new Date() : null }).where(eq(s.notifications.id, row.id));
      }
      result = { processed: queued.length, sent, failed, skipped };
    // اقتراح 4: تشغيل نسخة احتياطية الآن وتسجيلها
    } else if (action === "createBackup") {
      const run = await createBackupRun("manual");
      result = { size: run.size, checksum: run.checksum, encrypted: run.encrypted, status: run.status, error: run.error };
    } else if (action === "saveParty") {
      const type = b.type === "supplier" ? "supplier" : "customer"; if (user.role !== "admin" && !user.permissions.includes(type === "supplier" ? "suppliers" : "customers")) throw new InputError("صلاحية غير كافية", 403);
      const opening = num(b.openingBalance, "رصيد افتتاحي", -1e9); const values = { name: text(b.name, "الاسم"), type, phone: text(b.phone, "", false), address: text(b.address, "", false), openingBalance: opening, creditLimit: num(b.creditLimit), notes: text(b.notes, "", false), addresses: parseAddresses(b.addresses), nextDueDate: /^\d{4}-\d{2}-\d{2}$/.test(String(b.nextDueDate || "")) ? String(b.nextDueDate) : "", nextDueAmount: Math.max(0, Number(b.nextDueAmount) || 0) };
      result = await db.transaction(async tx => { if (b.id) { const [p] = await tx.select().from(s.parties).where(eq(s.parties.id, id(b.id))).for("update"); if (!p) throw new InputError("الحساب غير موجود"); const delta = round(opening - p.openingBalance); await tx.update(s.parties).set({ ...values, balance: round(p.balance + delta) }).where(eq(s.parties.id, p.id)); if (delta) await tx.insert(s.ledger).values({ partyId: p.id, description: "تعديل الرصيد الافتتاحي", debit: Math.max(delta, 0), credit: Math.max(-delta, 0) }); return p.id; } const [p] = await tx.insert(s.parties).values({ ...values, balance: opening, publicToken: randomBytes(16).toString("hex") }).returning(); if (opening) await tx.insert(s.ledger).values({ partyId: p.id, description: "رصيد افتتاحي", debit: Math.max(opening, 0), credit: Math.max(-opening, 0) }); return p.id; });
    } else if (action === "deleteParty") {
      if (user.role !== "admin") throw new InputError("هذه العملية للمدير فقط", 403); const [p] = await db.select().from(s.parties).where(eq(s.parties.id, id(b.id))); if (!p || Math.abs(p.balance) > .001) throw new InputError("يجب تسوية رصيد الحساب قبل أرشفته"); await db.update(s.parties).set({ active: false }).where(eq(s.parties.id, p.id));
    } else if (action === "saveInvoice") {
      result = await db.transaction(async tx => runInvoice(tx, user, { type: String(b.type), partyId: b.partyId ? Number(b.partyId) : null, items: b.items, paid: b.paid, redeemPoints: Number(b.redeemPoints) || 0, originalInvoiceNumber: Number(b.originalInvoiceNumber) || undefined, managerUsername: typeof b.managerUsername === "string" ? b.managerUsername : "", managerPassword: typeof b.managerPassword === "string" ? b.managerPassword : "", paymentMethod: String(b.paymentMethod || "نقدي"), paymentRef: typeof b.paymentRef === "string" ? b.paymentRef.trim().slice(0, 120) : "", note: b.note, overpayment: b.overpayment }));
    } else if (action === "saveExpense") {
      const amount = num(b.amount, "مبلغ موجب", .01); const type = b.type === "in" ? "in" : "out";
      result = (await db.insert(s.cashEntries).values({ type, category: text(b.category, "التصنيف"), description: text(b.description, "البيان"), amount, paymentMethod: "نقدي", userName: user.name }).returning())[0];
    } else if (action === "receipt") {
      const amount = num(b.amount, "مبلغ موجب", .01);
      result = await db.transaction(async tx => {
        const [party] = await tx.select().from(s.parties).where(eq(s.parties.id, id(b.partyId))).for("update"); if (!party) throw new InputError("الحساب غير موجود");
        if (user.role !== "admin" && !user.permissions.includes(party.type === "supplier" ? "suppliers" : "customers")) throw new InputError("صلاحية غير كافية", 403);
        await tx.update(s.parties).set({ balance: round(party.balance - amount) }).where(eq(s.parties.id, party.id));
        let unallocated = amount;
        const unpaid = await tx.select().from(s.invoices).where(and(eq(s.invoices.partyId, party.id), eq(s.invoices.type, party.type === "supplier" ? "purchase" : "sale"), sql`${s.invoices.total} > ${s.invoices.paid}`)).orderBy(s.invoices.createdAt, s.invoices.id).for("update");
        for (const invoice of unpaid) {
          if (unallocated < .01) break;
          const allocation = round(Math.min(unallocated, invoice.total - invoice.paid));
          await tx.update(s.invoices).set({ paid: round(invoice.paid + allocation) }).where(eq(s.invoices.id, invoice.id));
          let forSchedule = allocation;
          const schedule = await tx.select().from(s.installments).where(eq(s.installments.invoiceId, invoice.id)).orderBy(s.installments.dueDate, s.installments.id).for("update");
          for (const installment of schedule) { if (forSchedule < .01) break; const part = round(Math.min(forSchedule, installment.amount - installment.paid)); if (part > 0) await tx.update(s.installments).set({ paid: round(installment.paid + part) }).where(eq(s.installments.id, installment.id)); forSchedule = round(forSchedule - part); }
          unallocated = round(unallocated - allocation);
        }
        const label = party.type === "supplier" ? "سند صرف" : "سند قبض";
        const [entry] = await tx.insert(s.ledger).values({ partyId: party.id, description: `${label} — ${text(b.description, "", false) || "دفعة على الحساب"}`, debit: 0, credit: amount }).returning();
        await tx.insert(s.cashEntries).values({ type: party.type === "supplier" ? "out" : "in", category: label, description: `${label} — ${party.name}`, amount, userName: user.name });
        if (party.phone) { const [config] = await tx.select().from(s.settings).where(eq(s.settings.id, 1)); await tx.insert(s.notifications).values({ channel: "whatsapp", recipient: party.phone, message: buildMessage("receipt", { amount, label, balance: round(party.balance - amount), storeName: String(config?.data.storeName || defaultSettings.storeName) }), relatedType: "receipt", relatedId: entry.id }); }
        return { ...entry, partyName: party.name, amount, label };
      });
    } else if (action === "createPlan") {
      const months = num(b.months, "عدد شهور من 1 إلى 60", 1); if (!Number.isInteger(months) || months > 60 || !/^\d{4}-\d{2}-\d{2}$/.test(b.startDate)) throw new InputError("حدد عدد الشهور وتاريخ الاستحقاق بشكل صحيح");
      await db.transaction(async tx => {
        const [inv] = await tx.select().from(s.invoices).where(eq(s.invoices.id, id(b.invoiceId))).for("update"); if (!inv || inv.type !== "sale" || !inv.partyId || inv.total <= inv.paid) throw new InputError("اختر فاتورة مبيعات آجلة لها رصيد متبقٍ");
        const [plan] = await tx.select().from(s.installments).where(eq(s.installments.invoiceId, inv.id)); if (plan) throw new InputError("هذه الفاتورة مجدولة بالفعل");
        const downPayment = num(b.downPayment || 0, "دفعة مقدمة صحيحة"); if (downPayment >= inv.total - inv.paid) throw new InputError("الدفعة المقدمة يجب أن تكون أقل من المتبقي لتكوين خطة تقسيط");
        if (downPayment > 0) {
          await tx.update(s.invoices).set({ paid: round(inv.paid + downPayment) }).where(eq(s.invoices.id, inv.id));
          await tx.update(s.parties).set({ balance: sql`${s.parties.balance} - ${downPayment}` }).where(eq(s.parties.id, inv.partyId));
          await tx.insert(s.ledger).values({ partyId: inv.partyId, invoiceId: inv.id, description: `دفعة مقدمة لخطة تقسيط #${inv.number}`, debit: 0, credit: downPayment });
          await tx.insert(s.cashEntries).values({ type: "in", category: "أقساط", description: `دفعة مقدمة للفاتورة #${inv.number}`, amount: downPayment, invoiceId: inv.id, userName: user.name });
        }
        const remaining = round(inv.total - inv.paid - downPayment);
        const schedule = generateSchedule(remaining, months, String(b.startDate));
        for (const row of schedule) await tx.insert(s.installments).values({ invoiceId: inv.id, partyId: inv.partyId, amount: row.amount, dueDate: row.dueDate });
      });
    } else if (action === "collectInstallment") {
      result = await db.transaction(async tx => {
        const [part] = await tx.select().from(s.installments).where(eq(s.installments.id, id(b.id))).for("update"); if (!part) throw new InputError("القسط غير موجود");
        const amount = num(b.amount, "مبلغ موجب", .01); if (round(part.paid + amount) > part.amount) throw new InputError("المبلغ يتجاوز المتبقي من القسط");
        await tx.update(s.installments).set({ paid: round(part.paid + amount) }).where(eq(s.installments.id, part.id));
        await tx.update(s.invoices).set({ paid: sql`${s.invoices.paid} + ${amount}` }).where(eq(s.invoices.id, part.invoiceId));
        await tx.update(s.parties).set({ balance: sql`${s.parties.balance} - ${amount}` }).where(eq(s.parties.id, part.partyId));
        const [entry] = await tx.insert(s.ledger).values({ partyId: part.partyId, invoiceId: part.invoiceId, description: `تحصيل قسط مستحق ${part.dueDate}`, credit: amount, debit: 0 }).returning();
        const [party] = await tx.select().from(s.parties).where(eq(s.parties.id, part.partyId));
        await tx.insert(s.cashEntries).values({ type: "in", category: "أقساط", description: `تحصيل قسط — ${party.name}`, amount, invoiceId: part.invoiceId, userName: user.name });
        if (party.phone) { const [config] = await tx.select().from(s.settings).where(eq(s.settings.id, 1)); await tx.insert(s.notifications).values({ channel: "whatsapp", recipient: party.phone, message: buildMessage("receipt", { amount, label: "إيصال سداد قسط", balance: round(party.balance - amount), storeName: String(config?.data.storeName || defaultSettings.storeName) }), relatedType: "installment", relatedId: part.id }); }
        return { ...entry, amount, partyName: party.name, label: "إيصال سداد قسط" };
      });
    } else if (action === "shift") {
      const [open] = await db.select().from(s.shifts).where(sql`${s.shifts.closedAt} is null`);
      if (b.mode === "close") { if (!open) throw new InputError("لا توجد وردية مفتوحة"); await db.update(s.shifts).set({ closing: num(b.amount), closedAt: new Date() }).where(eq(s.shifts.id, open.id)); }
      else { if (open) throw new InputError("يجب إغلاق الوردية الحالية أولاً"); await db.insert(s.shifts).values({ userName: user.name, opening: num(b.amount) }); }
    } else if (action === "saveSettings") {
      const [config] = await db.select().from(s.settings).where(eq(s.settings.id, 1)); const value = { ...defaultSettings, ...config?.data, ...b.settings };
      if (!/^#[0-9a-f]{6}$/i.test(value.primary) || !(themeIds as readonly string[]).includes(value.theme)) throw new InputError("إعدادات المظهر غير صحيحة");
      if (typeof value.storeName !== "string" || !value.storeName.trim()) throw new InputError("أدخل اسم المتجر");
      value.fontScale = Math.min(1.2, Math.max(.85, Number(value.fontScale) || 1)); value.menuOpacity = Math.min(100, Math.max(60, Number(value.menuOpacity) || 100));
      value.boxHeight = Math.min(120, Math.max(65, Number(value.boxHeight) || 82)); value.boxWidth = Math.min(130, Math.max(70, Number(value.boxWidth) || 100));
      value.fontFamily = fontIds.includes(value.fontFamily) ? value.fontFamily : "cairo"; value.fontWeight = Math.min(900, Math.max(200, Math.round((Number(value.fontWeight) || 400) / 100) * 100));
      value.textSpacing = Math.min(5, Math.max(0, Math.round(Number(value.textSpacing) || 0))); value.cardBackground = ["dark", "light"].includes(value.cardBackground) ? value.cardBackground : "dark";
      value.cardSize = Math.min(130, Math.max(80, Number(value.cardSize) || 100)); value.bannerSize = Math.min(140, Math.max(70, Number(value.bannerSize) || 100));
      value.license = config?.data.license || "";
      // حقول الترخيص يكتبها التفعيل بالتوقيع فقط. saveSettings لا يغيّرها (منع تمديد الاشتراك يدوياً)
      for (const key of ["licenseExpires", "licenseDevice", "licenseActivatedAt"]) (value as Record<string, unknown>)[key] = (config?.data as Record<string, unknown> | undefined)?.[key] ?? "";
      value.lockMinutes = Math.min(120, Math.max(0, Math.round(Number(value.lockMinutes) || 0))); value.lateFeePercent = Math.min(20, Math.max(0, Number(value.lateFeePercent) || 0));
      value.salesGoalDaily = Math.max(0, Number(value.salesGoalDaily) || 0); value.salesGoalMonthly = Math.max(0, Number(value.salesGoalMonthly) || 0); value.statementDay = Math.min(28, Math.max(0, Math.round(Number(value.statementDay) || 0))); value.trainingMode = value.trainingMode === true; value.licensePlan = config?.data.licensePlan || "";
      value.earlyDiscountPercent = Math.min(20, Math.max(0, Number(value.earlyDiscountPercent) || 0));
      value.loyaltyEarnPer100 = Math.min(100, Math.max(0, Math.round(Number(value.loyaltyEarnPer100) || 0)));
      value.loyaltyPointValue = Math.min(1000, Math.max(0, Number(value.loyaltyPointValue) || 0));
      value.invoiceTerms = String(value.invoiceTerms || "").slice(0, 1000);
      value.publicBaseUrl = String(value.publicBaseUrl || "").trim().replace(/\/+$/, ""); value.terminalKey = config?.data.terminalKey || ""; delete value.terminalKeySet;
      value.vipThreshold = Math.min(1e9, Math.max(0, Number(value.vipThreshold) || 0)); value.customerInactiveDays = Math.min(730, Math.max(1, Math.round(Number(value.customerInactiveDays) || 90))); value.returnDays = Math.min(365, Math.max(0, Math.round(Number(value.returnDays) || 0)));
      if (value.publicBaseUrl && !/^https?:\/\/[^\s]+$/i.test(value.publicBaseUrl)) throw new InputError("رابط الاستعلام العام يجب أن يبدأ بـ http:// أو https://");
      if (String(value.logo).length > 1800000) throw new InputError("الشعار أكبر من الحد المسموح");
      if (value.printAgentUrl && !/^https?:\/\/[^\s]+$/.test(String(value.printAgentUrl))) throw new InputError("رابط وكيل الطباعة غير صحيح");
      // إعدادات الدعم الفني: لا يغيّرها إلا فريق الدعم بكود موقّع لهذا الجهاز
      const stored = (config?.data || {}) as Record<string, unknown>;
      const techChanged = SUPPORT_SETTING_KEYS.some(key => JSON.stringify((value as unknown as Record<string, unknown>)[key]) !== JSON.stringify(stored[key] ?? (defaultSettings as unknown as Record<string, unknown>)[key]));
      if (techChanged) verifySupportAccess(b, "إعدادات الدعم الفني لا يغيّرها إلا فريق الدعم الفني. أدخل كود الدعم الصادر لهذا الجهاز");
      await db.update(s.settings).set({ data: value }).where(eq(s.settings.id, 1));
    } else if (action === "supportCheck") {
      verifySupportAccess(b, "كود الدعم الفني غير صحيح لهذا الجهاز");
      result = { ok: true };
    } else if (action === "wipeData") {
      // مسح كل البيانات: للمدير فقط، بكلمة مروره وعبارة تأكيد مكتوبة بالضبط
      if (String(b.confirm || "").trim() !== "حذف كل البيانات") throw new InputError("اكتب عبارة التأكيد كما هي: حذف كل البيانات", 400);
      if (!verifyPassword(String(b.password || ""), user.passwordHash)) throw new InputError("كلمة المرور غير صحيحة", 403);
      await wipeAllData();
      console.warn(`PRO SALES: wipeData by ${user.username}`);
      result = { wiped: true };
    } else if (action === "saveUser") {
      const role = ["admin", "cashier", "accountant"].includes(b.role) ? b.role : "cashier";
      const values = { username: text(b.username, "اسم الدخول"), name: text(b.name, "الاسم"), role, permissions: Array.isArray(b.permissions) ? b.permissions.filter((p: unknown) => typeof p === "string").slice(0, 30) : [], active: b.active !== false };
      const [duplicate] = await db.select().from(s.users).where(eq(s.users.username, values.username)); if (duplicate && duplicate.id !== Number(b.id)) throw new InputError("اسم المستخدم مسجل بالفعل");
      if (b.id && Number(b.id) === user.id && (role !== "admin" || !values.active)) throw new InputError("لا يمكنك تعطيل حسابك أو تغيير صلاحيتك الحالية");
      // اقتراح 2: سياسة قوة كلمة المرور عند الإنشاء أو التغيير
      if (!b.id || b.password) { const error = validatePasswordStrength(String(b.password || "")); if (error) throw new InputError(error); }
      const password = b.password ? { passwordHash: hashPassword(String(b.password)) } : {};
      let pinUpdate: { pinHash: string | null } | undefined;
      if (b.pin) { const error = validatePin(String(b.pin)); if (error) throw new InputError(error); pinUpdate = { pinHash: hashPin(String(b.pin)) }; }
      else if (b.clearPin === true) pinUpdate = { pinHash: null };
      if (b.id) { await db.update(s.users).set({ ...values, ...password, ...pinUpdate }).where(eq(s.users.id, id(b.id))); await db.delete(s.sessions).where(eq(s.sessions.userId, id(b.id))); }
      else await db.insert(s.users).values({ ...values, passwordHash: hashPassword(String(b.password)), ...pinUpdate });
    } else if (action === "deleteUser") {
      if (id(b.id) === user.id) throw new InputError("لا يمكنك حذف حسابك الحالي"); await db.update(s.users).set({ active: false }).where(eq(s.users.id, id(b.id))); await db.delete(s.sessions).where(eq(s.users.id, id(b.id)));
    } else if (action === "restore") {
      const data = b.backup; if (data?.version !== "CASHYOU-1" || !Array.isArray(data.products) || !Array.isArray(data.invoices) || !Array.isArray(data.parties) || data.products.length > 50000) throw new InputError("ملف النسخة الاحتياطية غير صالح");
      await db.transaction(async tx => {
        await tx.execute(sql`select pg_advisory_xact_lock(73015942)`);
        await tx.delete(s.installments); await tx.delete(s.ledger); await tx.delete(s.cashEntries); await tx.delete(s.stockMoves); await tx.delete(s.invoiceItems); await tx.delete(s.invoices);
        await tx.delete(s.purchaseOrderItems); await tx.delete(s.purchaseOrders); await tx.delete(s.quotationItems); await tx.delete(s.quotations);
        await tx.delete(s.reservations); await tx.delete(s.batches); await tx.delete(s.productUnits);
        await tx.delete(s.products); await tx.delete(s.parties); await tx.delete(s.shifts);
        if (data.products.length) await tx.insert(s.products).values(data.products);
        if (data.parties.length) await tx.insert(s.parties).values(data.parties);
        const dated = (rows: Record<string, unknown>[]) => (rows || []).map(r => ({ ...r, createdAt: r.createdAt ? new Date(String(r.createdAt)) : new Date() }));
        if (data.invoices.length) await tx.insert(s.invoices).values(dated(data.invoices) as typeof s.invoices.$inferInsert[]);
        if (data.invoiceItems?.length) await tx.insert(s.invoiceItems).values(data.invoiceItems);
        if (data.ledger?.length) await tx.insert(s.ledger).values(dated(data.ledger) as typeof s.ledger.$inferInsert[]);
        if (data.installments?.length) await tx.insert(s.installments).values(data.installments);
        if (data.cashEntries?.length) await tx.insert(s.cashEntries).values(dated(data.cashEntries) as typeof s.cashEntries.$inferInsert[]);
        if (data.stockMoves?.length) await tx.insert(s.stockMoves).values(dated(data.stockMoves) as typeof s.stockMoves.$inferInsert[]);
        if (data.shifts?.length) await tx.insert(s.shifts).values(data.shifts.map((r: Record<string, unknown>) => ({ ...r, openedAt: new Date(String(r.openedAt)), closedAt: r.closedAt ? new Date(String(r.closedAt)) : null })));
        if (data.productUnits?.length) await tx.insert(s.productUnits).values(data.productUnits);
        if (data.batches?.length) await tx.insert(s.batches).values(dated(data.batches) as unknown as typeof s.batches.$inferInsert[]);
        if (data.purchaseOrders?.length) await tx.insert(s.purchaseOrders).values(dated(data.purchaseOrders) as typeof s.purchaseOrders.$inferInsert[]);
        if (data.purchaseOrderItems?.length) await tx.insert(s.purchaseOrderItems).values(data.purchaseOrderItems);
        if (data.quotations?.length) await tx.insert(s.quotations).values(dated(data.quotations) as typeof s.quotations.$inferInsert[]);
        if (data.quotationItems?.length) await tx.insert(s.quotationItems).values(data.quotationItems);
        if (data.reservations?.length) await tx.insert(s.reservations).values(dated(data.reservations) as typeof s.reservations.$inferInsert[]);
        for (const table of ["cy_products", "cy_parties", "cy_invoices", "cy_invoice_items", "cy_ledger", "cy_installments", "cy_cash_entries", "cy_stock_moves", "cy_shifts", "cy_product_units", "cy_batches", "cy_purchase_orders", "cy_purchase_order_items", "cy_quotations", "cy_quotation_items", "cy_reservations"]) await tx.execute(sql.raw(`SELECT setval(pg_get_serial_sequence('${table}', 'id'), COALESCE((SELECT MAX(id) FROM ${table}), 1), EXISTS(SELECT 1 FROM ${table}))`));
        const [config] = await tx.select().from(s.settings).where(eq(s.settings.id, 1)); await tx.update(s.settings).set({ data: { ...defaultSettings, ...data.settings, loginEnabled: config.data.loginEnabled, license: config.data.license, licensePlan: config.data.licensePlan, licenseExpires: config.data.licenseExpires, licenseDevice: config.data.licenseDevice, licenseActivatedAt: config.data.licenseActivatedAt } }).where(eq(s.settings.id, 1));
      });
    } else if (action === "testConnection") {
      await db.execute(sql`select 1`); result = { connected: true, engine: "PostgreSQL", latency: "متصل بالخادم المحلي" };
    } else if (action === "activate") {
      // كود موقّع بالمفتاح الخاص للمالك، مرتبط بمعرّف هذا الجهاز (انظر src/lib/license.ts)
      const deviceId = text(b.installation, "معرّف الجهاز");
      let verified; try { verified = verifyActivationCode(text(b.key, "كود التفعيل"), deviceId, new Date()); } catch (error) { throw new InputError(error instanceof Error ? error.message : "كود التفعيل غير صحيح"); }
      const [config] = await db.select().from(s.settings).where(eq(s.settings.id, 1));
      const activatedAt = new Date().toISOString();
      await db.update(s.settings).set({ data: { ...config.data, license: "active", licensePlan: verified.plan, licenseExpires: verified.expires || "", licenseDevice: deviceId, licenseActivatedAt: activatedAt } }).where(eq(s.settings.id, 1));
      result = { plan: verified.plan, expires: verified.expires, activatedAt };
    } else throw new InputError("عملية غير معروفة");
    return NextResponse.json({ ok: true, result });
  } catch (error) { return fail(error); }
}
