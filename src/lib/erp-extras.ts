// منطق الميزات الإضافية على السيرفر: الفواتير المعلّقة، الحضور، المصروفات المتكررة،
// التوصيل، العروض، غرامات التأخير، أمر الشراء التلقائي، كشوف الحساب، والتقارير الجديدة.
import { and, desc, eq, gte, ilike, inArray, lt, lte, or, sql } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { db } from "@/db";
import * as s from "@/db/schema";
import { InputError } from "@/lib/input-error";
import { verifyPassword } from "@/lib/auth";
import { clearAttempts, isLocked, recordFailure } from "@/lib/rate-limit";
import { ageInDays, classifyCustomer, DAY_MS, isDueBy, returnWithinPolicy, type CustomerSegment } from "@/lib/policies";
import { defaultSettings, formatMoney, round } from "@/lib/types";

type User = typeof s.users.$inferSelect;
type Cfg = Record<string, unknown> & { storeName?: string; statementDay?: number; lastStatementMonth?: string; lateFeePercent?: number; trainingMode?: boolean };

// أفعال تُنفَّذ هنا، ومطلوب لها صلاحية معينة (غير المذكورة متاحة لأي مستخدم مسجّل)
export const EXTRA_PERMISSIONS: Record<string, string> = {
  saveHeldInvoice: "sale", deleteHeldInvoice: "sale", setDelivery: "sale",
  saveRecurringExpense: "treasury", deleteRecurringExpense: "treasury",
  savePromotion: "inventory", deletePromotion: "inventory",
  createAutoPurchaseOrder: "purchase", applyLateFee: "installments",
  settleInstallmentEarly: "installments", takeCardTransaction: "sale", rotateTerminalKey: "treasury",
};
export const EXTRA_ACTIONS = ["saveHeldInvoice", "deleteHeldInvoice", "checkIn", "checkOut", "saveRecurringExpense", "deleteRecurringExpense", "setDelivery", "savePromotion", "deletePromotion", "applyLateFee", "createAutoPurchaseOrder", "settleInstallmentEarly", "takeCardTransaction", "rotateTerminalKey"];
// في وضع التدريب لا تُحفظ هذه العمليات فعلياً
export const TRAINING_BLOCKED = ["saveInvoice", "saveExpense", "receipt", "collectInstallment", "applyLateFee", "createAutoPurchaseOrder", "receivePurchaseOrder", "stocktake", "shift", "saveProduct", "settleInstallmentEarly"];
const DELIVERY_STATUSES = ["new", "preparing", "out", "delivered"];
// عناوين التوصيل الإضافية للعميل: قائمة نصوص (تُدخل سطراً لكل عنوان من النموذج أو مصفوفة)
export function parseAddresses(value: unknown): string[] {
  const list = Array.isArray(value) ? value.map(String) : typeof value === "string" ? value.split(/\r?\n/) : [];
  return list.map(item => item.trim().slice(0, 200)).filter(Boolean).slice(0, 10);
}


const dayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit" });
const dayKey = (d: Date) => dayFormat.format(d); // YYYY-MM-DD بتوقيت مصر
const monthKeyOf = (d: Date) => dayKey(d).slice(0, 7);
const dayOf = (d: Date) => Number(dayKey(d).slice(8, 10));
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);

function txt(value: unknown, label: string, required = true) {
  const result = typeof value === "string" ? value.trim().slice(0, 500) : "";
  if (required && !result) throw new InputError(`يرجى إدخال ${label}`);
  return result;
}
function money(value: unknown, label: string, min = 0) {
  const result = Number(value);
  if (!Number.isFinite(result) || result < min || result > 1e11) throw new InputError(`يرجى إدخال ${label}`);
  return round(result);
}
function intId(value: unknown) {
  const result = Number(value);
  if (!Number.isInteger(result) || result < 1) throw new InputError("المعرّف غير صحيح");
  return result;
}
export const isFinancial = (user: User) => user.role === "admin" || user.role === "accountant" || user.permissions.includes("reports");

async function currentSettings(): Promise<Cfg> {
  const [row] = await db.select().from(s.settings).where(eq(s.settings.id, 1));
  return { ...defaultSettings, ...(row?.data || {}) } as Cfg;
}
export async function trainingOn() { return Boolean((await currentSettings()).trainingMode); }

// المصروفات المتكررة: تُسجَّل مرة واحدة في الشهر عند بلوغ يومها (حماية من التكرار بتحديث شرطي)
async function runDueRecurring(now: Date) {
  const month = monthKeyOf(now); const day = dayOf(now);
  const rows = await db.select().from(s.recurringExpenses).where(eq(s.recurringExpenses.active, true));
  for (const r of rows) {
    if (r.dayOfMonth > day || r.lastRunMonth === month) continue;
    await db.transaction(async tx => {
      const claimed = await tx.update(s.recurringExpenses).set({ lastRunMonth: month })
        .where(and(eq(s.recurringExpenses.id, r.id), sql`${s.recurringExpenses.lastRunMonth} is distinct from ${month}`)).returning({ id: s.recurringExpenses.id });
      if (!claimed.length) return;
      await tx.insert(s.cashEntries).values({ type: "out", category: r.category, description: `${r.description} (مصروف متكرر ${month})`, amount: r.amount, paymentMethod: "نقدي", userName: "النظام" });
    });
  }
}

// كشوف الحساب الشهرية: تُرسل مرة في الشهر لكل عميل عليه رصيد ولديه هاتف (تُوضع في صندوق الإشعارات)
async function runStatementsIfDue(now: Date) {
  const month = monthKeyOf(now);
  // فحص سريع بدون قفل: إذا أُرسلت كشوف هذا الشهر أو لم يحن اليوم، لا حاجة لأي عملية
  const [peek] = await db.select().from(s.settings).where(eq(s.settings.id, 1));
  const peekData = (peek?.data || {}) as Record<string, unknown>;
  if (!(Number(peekData.statementDay) || 0) || dayOf(now) < Number(peekData.statementDay) || peekData.lastStatementMonth === month) return;
  // الفحص الحاسم داخل معاملة مع قفل صف الإعدادات، حتى لا تُرسل الكشوف مرتين عند طلبين متزامنين
  await db.transaction(async tx => {
    const [row] = await tx.select().from(s.settings).where(eq(s.settings.id, 1)).for("update");
    const data = (row?.data || {}) as Record<string, unknown>;
    const day = Number(data.statementDay) || 0;
    if (!day || dayOf(now) < day || data.lastStatementMonth === month) return;
    const customers = await tx.select().from(s.parties).where(and(eq(s.parties.type, "customer"), eq(s.parties.active, true)));
    for (const c of customers.filter(c => c.balance !== 0 && c.phone)) {
      await tx.insert(s.notifications).values({ channel: "whatsapp", recipient: c.phone, message: `${String(data.storeName || defaultSettings.storeName)}\nكشف حساب ${month}: رصيدك الحالي ${formatMoney(c.balance)} ج.م.\nشكراً لثقتك بنا.`, relatedType: "statement", relatedId: c.id });
    }
    await tx.update(s.settings).set({ data: { ...data, lastStatementMonth: month } }).where(eq(s.settings.id, 1));
  });
}

// بيانات الشاشات الجديدة دفعة واحدة
export async function extrasView(user: User, now = new Date()) {
  await runDueRecurring(now);
  await runStatementsIfDue(now);
  const financial = isFinancial(user);
  const canSeeCustomers = financial || user.permissions.includes("customers") || user.permissions.includes("sale");
  const [segments, supplierDues] = await Promise.all([canSeeCustomers ? customerSegments(now) : Promise.resolve({}), financial ? supplierDuesSoon(now) : Promise.resolve([])]);
  const [held, attendanceRows, recurring, deliveryRows, promotions, lateFees] = await Promise.all([
    db.select().from(s.heldInvoices).where(eq(s.heldInvoices.createdBy, user.name)).orderBy(desc(s.heldInvoices.createdAt)),
    db.select().from(s.attendance).orderBy(desc(s.attendance.checkIn)).limit(300),
    db.select().from(s.recurringExpenses).orderBy(s.recurringExpenses.id),
    db.select({ delivery: s.deliveries, invoiceNumber: s.invoices.number, partyName: s.invoices.partyName, total: s.invoices.total })
      .from(s.deliveries).innerJoin(s.invoices, eq(s.deliveries.invoiceId, s.invoices.id)).orderBy(desc(s.deliveries.updatedAt)).limit(200),
    db.select().from(s.promotions).orderBy(s.promotions.id),
    db.select().from(s.lateFees).orderBy(desc(s.lateFees.createdAt)).limit(300),
  ]);
  return {
    held,
    attendance: financial ? attendanceRows : attendanceRows.filter(r => r.userName === user.name),
    recurring,
    deliveries: deliveryRows.map(r => ({ ...r.delivery, invoiceNumber: r.invoiceNumber, partyName: r.partyName, total: r.total })),
    promotions,
    lateFees,
    segments,
    supplierDues,
  };
}

// تصنيف العملاء: VIP / عادي / متوقف، حسب صافي المشتريات في آخر سنة وآخر شراء (حدود من الإعدادات)
export async function customerSegments(now: Date): Promise<Record<number, CustomerSegment>> {
  const cfg = await currentSettings();
  const yearAgo = new Date(now.getTime() - 365 * DAY_MS);
  const [last, yearly] = await Promise.all([
    db.select({ partyId: s.invoices.partyId, last: sql<Date | null>`max(${s.invoices.createdAt}) filter (where ${s.invoices.type} = 'sale')` })
      .from(s.invoices).where(sql`${s.invoices.partyId} is not null and ${s.invoices.type} in ('sale', 'sale-return')`).groupBy(s.invoices.partyId),
    db.select({ partyId: s.invoices.partyId, net: sql<string>`coalesce(sum(case when ${s.invoices.type} = 'sale' then ${s.invoices.total} else -${s.invoices.total} end), 0)` })
      .from(s.invoices).where(and(sql`${s.invoices.partyId} is not null and ${s.invoices.type} in ('sale', 'sale-return')`, gte(s.invoices.createdAt, yearAgo))).groupBy(s.invoices.partyId),
  ]);
  const netById = new Map(yearly.map(row => [row.partyId, Number(row.net)]));
  const out: Record<number, CustomerSegment> = {};
  for (const row of last) {
    if (row.partyId == null || !row.last) continue;
    const segment = classifyCustomer({ yearNet: netById.get(row.partyId) || 0, lastSale: new Date(row.last) }, { vipThreshold: Number(cfg.vipThreshold) || 0, inactiveDays: Number(cfg.customerInactiveDays) || 90 }, now);
    if (segment) out[row.partyId] = segment;
  }
  return out;
}

// استحقاقات الموردين خلال 7 أيام (أو متأخرة) مع رصيد مستحق
export async function supplierDuesSoon(now: Date) {
  const horizon = dayFormat.format(new Date(now.getTime() + 7 * DAY_MS));
  const rows = await db.select({ id: s.parties.id, name: s.parties.name, balance: s.parties.balance, nextDueDate: s.parties.nextDueDate, nextDueAmount: s.parties.nextDueAmount })
    .from(s.parties).where(and(eq(s.parties.type, "supplier"), eq(s.parties.active, true), lte(s.parties.nextDueDate, horizon), sql`${s.parties.nextDueDate} <> ''`, sql`${s.parties.balance} > 0`))
    .orderBy(s.parties.nextDueDate);
  return rows.filter(row => isDueBy(row.nextDueDate, horizon)).map(row => ({ ...row, balance: Number(row.balance), nextDueAmount: Number(row.nextDueAmount) }));
}

// فحص فاتورة البيع الأصلية قبل المرتجع: هل هي داخل مدة الإرجاع؟
export async function returnCheck(numberRaw: unknown, now: Date) {
  const number = Math.trunc(Number(numberRaw));
  if (!(number > 0)) return { found: false as const };
  const [inv] = await db.select().from(s.invoices).where(eq(s.invoices.number, number)).limit(1);
  if (!inv || inv.type !== "sale") return { found: false as const };
  const cfg = await currentSettings();
  const returnDays = Number.isFinite(Number(cfg.returnDays)) ? Number(cfg.returnDays) : 14;
  const created = new Date(inv.createdAt);
  return { found: true as const, id: inv.id, number: inv.number, partyId: inv.partyId, partyName: inv.partyName, total: Number(inv.total), ageDays: ageInDays(created, now), returnDays, withinPolicy: returnWithinPolicy(created, returnDays, now) };
}

// موافقة المدير بكلمة مروره (للمرتجع بعد المدة). محاولات الفشل محدودة مثل تسجيل الدخول
export async function managerApproves(username: string, password: string): Promise<boolean> {
  const name = username.trim();
  if (!name || !password) return false;
  const key = `manager:${name}`;
  if (await isLocked(key)) throw new InputError("تم قفل محاولات موافقة المدير مؤقتاً. حاول بعد 15 دقيقة", 429);
  const [manager] = await db.select().from(s.users).where(eq(s.users.username, name)).limit(1);
  const ok = !!manager && manager.active && manager.role === "admin" && verifyPassword(password, manager.passwordHash);
  if (!ok) { await recordFailure(key); return false; }
  await clearAttempts(key);
  return true;
}

// التقارير والأرشيف (للشاشات التي تقرأ بالرابط)
// ---- تحميل سريع: الفواتير وبنودها تُحمَّل لآخر HISTORY_DAYS يوماً ومعها غير المسدّد دائماً.
// أي بيانات أقدم (تقارير بنطاق قديم، كشف حساب كامل، بحث في الفواتير القديمة) تُطلب عند الحاجة من هنا.
export const HISTORY_DAYS = 60;
export const historyStartDate = (now = new Date()) => new Date(now.getTime() - HISTORY_DAYS * DAY_MS);
export const canSeeCosts = (user: User) => isFinancial(user) || user.permissions.includes("inventory") || user.permissions.includes("purchase");
const visibleInvoice = (user: User, inv: { userName: string; type: string }) => isFinancial(user) || (inv.userName === user.name && user.permissions.includes(inv.type));
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_RANGE_DAYS = 1100;
const MAX_ROWS = 50000;

// فواتير وبنود نطاق تاريخي (بتاريخ UTC كما تُعرض في التقارير)
async function historyView(user: User, params: URLSearchParams) {
  const from = params.get("from") || "", to = params.get("to") || "";
  if (!DATE_KEY.test(from) || !DATE_KEY.test(to) || from > to) throw new InputError("نطاق التاريخ غير صحيح");
  const start = new Date(`${from}T00:00:00Z`); const end = new Date(`${to}T00:00:00Z`); end.setUTCDate(end.getUTCDate() + 1);
  if (end.getTime() - start.getTime() > MAX_RANGE_DAYS * DAY_MS) throw new InputError("اختر نطاقاً أقصر (حتى ثلاث سنوات)");
  const rows = await db.select().from(s.invoices).where(and(gte(s.invoices.createdAt, start), lt(s.invoices.createdAt, end))).orderBy(desc(s.invoices.createdAt)).limit(MAX_ROWS);
  const invoices = rows.filter(i => visibleInvoice(user, i));
  const ids = new Set(invoices.map(i => i.id));
  const items = ids.size ? await db.select().from(s.invoiceItems).where(inArray(s.invoiceItems.invoiceId, db.select({ id: s.invoices.id }).from(s.invoices).where(and(gte(s.invoices.createdAt, start), lt(s.invoices.createdAt, end))))) : [];
  const costs = canSeeCosts(user);
  return { invoices, invoiceItems: items.filter(i => ids.has(i.invoiceId)).map(i => ({ ...i, cost: costs ? i.cost : 0 })), truncated: rows.length >= MAX_ROWS };
}

// بنود فاتورة واحدة (للإيصال عند فتح فاتورة قديمة)
async function invoiceItemsView(user: User, params: URLSearchParams) {
  const invoiceId = intId(params.get("invoiceId"));
  const [inv] = await db.select().from(s.invoices).where(eq(s.invoices.id, invoiceId)).limit(1);
  if (!inv || !visibleInvoice(user, inv)) throw new InputError("الفاتورة غير موجودة", 404);
  const costs = canSeeCosts(user);
  const items = await db.select().from(s.invoiceItems).where(eq(s.invoiceItems.invoiceId, invoiceId));
  return items.map(i => ({ ...i, cost: costs ? i.cost : 0 }));
}

// دفتر حساب عميل/مورد كامل (كشف الحساب)
async function ledgerView(user: User, params: URLSearchParams) {
  const partyId = intId(params.get("partyId"));
  const [party] = await db.select().from(s.parties).where(eq(s.parties.id, partyId)).limit(1);
  if (!party) throw new InputError("الحساب غير موجود", 404);
  if (!isFinancial(user) && !user.permissions.includes(party.type === "customer" ? "customers" : "suppliers")) throw new InputError("صلاحية غير كافية", 403);
  return db.select().from(s.ledger).where(eq(s.ledger.partyId, partyId)).orderBy(s.ledger.createdAt, s.ledger.id);
}

// بحث في كل الفواتير (رقم أو اسم الحساب)، بنفس صلاحيات العرض
async function invoiceSearchView(user: User, params: URLSearchParams) {
  const q = (params.get("q") || "").trim().slice(0, 60);
  if (!q) return [];
  const pattern = `%${q.replace(/[\\%_]/g, c => "\\" + c)}%`;
  const number = Math.trunc(Number(q));
  const match = or(ilike(s.invoices.partyName, pattern), Number.isInteger(number) && number > 0 ? eq(s.invoices.number, number) : sql`false`);
  const allowedTypes = ["sale", "purchase", "sale-return", "purchase-return"].filter(t => user.permissions.includes(t));
  if (!isFinancial(user) && !allowedTypes.length) return [];
  const scope = isFinancial(user) ? undefined : and(eq(s.invoices.userName, user.name), inArray(s.invoices.type, allowedTypes));
  return db.select().from(s.invoices).where(scope ? and(match, scope) : match).orderBy(desc(s.invoices.createdAt)).limit(30);
}

export async function extrasGet(view: string, user: User, params: URLSearchParams) {
  if (view === "extras") return extrasView(user);
  if (view === "history") return historyView(user, params);
  if (view === "invoiceItems") return invoiceItemsView(user, params);
  if (view === "ledger") return ledgerView(user, params);
  if (view === "invoiceSearch") return invoiceSearchView(user, params);
  if (view === "deadStock") {
    const days = Math.min(730, Math.max(7, Number(params.get("days")) || 60));
    const since = new Date(Date.now() - days * 86400000);
    const sold = await db.select({ productId: s.invoiceItems.productId, last: sql<string>`max(${s.invoices.createdAt})` })
      .from(s.invoiceItems).innerJoin(s.invoices, eq(s.invoiceItems.invoiceId, s.invoices.id))
      .where(eq(s.invoices.type, "sale")).groupBy(s.invoiceItems.productId);
    const lastSold = new Map(sold.map(r => [r.productId, r.last]));
    const products = await db.select().from(s.products).where(and(eq(s.products.active, true), sql`${s.products.stock} > 0`));
    return products
      .filter(p => { const last = lastSold.get(p.id); return !last || new Date(last) < since; })
      .map(p => ({ id: p.id, name: p.name, sku: p.sku, stock: p.stock, value: round(p.stock * p.cost), lastSoldAt: lastSold.get(p.id) || null }))
      .sort((a, b) => b.value - a.value);
  }
  if (view === "supplierPrices") {
    const productId = intId(params.get("productId"));
    const rows = await db.select({ supplier: s.invoices.partyName, price: s.invoiceItems.price, createdAt: s.invoices.createdAt, number: s.invoices.number })
      .from(s.invoiceItems).innerJoin(s.invoices, eq(s.invoiceItems.invoiceId, s.invoices.id))
      .where(and(eq(s.invoiceItems.productId, productId), eq(s.invoices.type, "purchase"))).orderBy(desc(s.invoices.createdAt)).limit(500);
    const latest = new Map<string, { supplier: string; price: number; date: Date; number: number; times: number }>();
    for (const r of rows) {
      const found = latest.get(r.supplier);
      if (found) { found.times += 1; continue; }
      latest.set(r.supplier, { supplier: r.supplier, price: r.price, date: r.createdAt, number: r.number, times: 1 });
    }
    return [...latest.values()].sort((a, b) => a.price - b.price);
  }
  if (view === "archive") {
    if (!isFinancial(user)) throw new InputError("هذه العملية متاحة للمدير والمحاسب فقط", 403);
    const year = Math.min(2100, Math.max(2000, Number(params.get("year")) || new Date().getFullYear()));
    const from = new Date(`${year}-01-01T00:00:00Z`); const to = new Date(`${year + 1}-01-01T00:00:00Z`);
    const invoices = await db.select().from(s.invoices).where(and(gte(s.invoices.createdAt, from), lt(s.invoices.createdAt, to)));
    const ids = invoices.map(i => i.id);
    const items = ids.length ? await db.select().from(s.invoiceItems).where(inArray(s.invoiceItems.invoiceId, ids)) : [];
    const cash = await db.select().from(s.cashEntries).where(and(gte(s.cashEntries.createdAt, from), lt(s.cashEntries.createdAt, to)));
    const parties = await db.select({ id: s.parties.id, name: s.parties.name, type: s.parties.type, balance: s.parties.balance }).from(s.parties);
    const sales = invoices.filter(i => i.type === "sale").reduce((sum, i) => sum + i.total, 0);
    return { year, generatedAt: new Date().toISOString(), summary: { invoices: invoices.length, sales: round(sales), cashEntries: cash.length }, invoices, invoiceItems: items, cashEntries: cash, parties };
  }
  throw new InputError("عملية غير معروفة");
}

// تنفيذ الأفعال الجديدة
export async function runExtraAction(action: string, b: Record<string, unknown>, user: User): Promise<unknown> {
  switch (action) {
    case "saveHeldInvoice": {
      const items = Array.isArray(b.items) ? b.items.slice(0, 200) : [];
      if (!items.length) throw new InputError("الفاتورة فارغة، لا يمكن تعليقها");
      const label = txt(b.label, "اسم للفاتورة المعلقة", false) || `فاتورة ${new Date().toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" })}`;
      const data = { items, partyId: b.partyId ? Number(b.partyId) : null, paymentMethod: txt(b.paymentMethod, "", false) || "نقدي", paid: Number(b.paid) || 0 };
      const [row] = await db.insert(s.heldInvoices).values({ label: label.slice(0, 80), data, createdBy: user.name }).returning();
      return row;
    }
    case "deleteHeldInvoice": {
      await db.delete(s.heldInvoices).where(and(eq(s.heldInvoices.id, intId(b.id)), eq(s.heldInvoices.createdBy, user.name)));
      return { ok: true };
    }
    case "checkIn": {
      const [open] = await db.select().from(s.attendance).where(and(eq(s.attendance.userName, user.name), sql`${s.attendance.checkOut} is null`));
      if (open) throw new InputError("تم تسجيل الحضور بالفعل. سجّل الانصراف أولاً");
      const [row] = await db.insert(s.attendance).values({ userName: user.name }).returning();
      return row;
    }
    case "checkOut": {
      const [row] = await db.update(s.attendance).set({ checkOut: new Date() })
        .where(and(eq(s.attendance.userName, user.name), sql`${s.attendance.checkOut} is null`)).returning();
      if (!row) throw new InputError("لم تسجل حضورك بعد");
      return row;
    }
    case "saveRecurringExpense": {
      const day = Math.trunc(money(b.dayOfMonth, "يوم الشهر من 1 إلى 28", 1));
      if (day > 28) throw new InputError("يوم الشهر يجب أن يكون من 1 إلى 28");
      const values = { description: txt(b.description, "البيان"), category: txt(b.category, "التصنيف"), amount: money(b.amount, "مبلغ موجب", 0.01), dayOfMonth: day, active: b.active !== false };
      if (b.id) { const [row] = await db.update(s.recurringExpenses).set(values).where(eq(s.recurringExpenses.id, intId(b.id))).returning(); if (!row) throw new InputError("المصروف غير موجود"); return row; }
      const [row] = await db.insert(s.recurringExpenses).values(values).returning();
      return row;
    }
    case "deleteRecurringExpense": {
      await db.delete(s.recurringExpenses).where(eq(s.recurringExpenses.id, intId(b.id)));
      return { ok: true };
    }
    case "setDelivery": {
      const invoiceId = intId(b.invoiceId);
      const [invoice] = await db.select().from(s.invoices).where(eq(s.invoices.id, invoiceId));
      if (!invoice || invoice.type !== "sale") throw new InputError("الفاتورة غير موجودة أو ليست فاتورة بيع");
      const status = DELIVERY_STATUSES.includes(String(b.status)) ? String(b.status) : "new";
      const values = { invoiceId, status, driverName: txt(b.driverName, "اسم السائق", false), address: txt(b.address, "عنوان التوصيل", false), updatedAt: new Date() };
      const [row] = await db.insert(s.deliveries).values(values).onConflictDoUpdate({ target: s.deliveries.invoiceId, set: values }).returning();
      return row;
    }
    case "savePromotion": {
      const kind = b.kind === "bundle" ? "bundle" : "buy_free";
      const productId = intId(b.productId);
      const [product] = await db.select().from(s.products).where(eq(s.products.id, productId));
      if (!product) throw new InputError("الصنف غير موجود");
      const buyQty = Math.trunc(money(b.buyQty, "الكمية المطلوبة", 1));
      const freeQty = kind === "buy_free" ? Math.trunc(money(b.freeQty, "الكمية المجانية", 1)) : 0;
      const bundlePrice = kind === "bundle" ? money(b.bundlePrice, "سعر الباقة", 0.01) : 0;
      if (kind === "bundle" && buyQty < 2) throw new InputError("الباقة تحتاج كمية 2 أو أكثر");
      const values = { name: txt(b.name, "اسم العرض"), productId, kind, buyQty, freeQty, bundlePrice, active: b.active !== false };
      if (b.id) { const [row] = await db.update(s.promotions).set(values).where(eq(s.promotions.id, intId(b.id))).returning(); return row; }
      const [row] = await db.insert(s.promotions).values(values).returning();
      return row;
    }
    case "deletePromotion": {
      await db.delete(s.promotions).where(eq(s.promotions.id, intId(b.id)));
      return { ok: true };
    }
    case "settleInstallmentEarly": {
      // سداد مبكر: خصم حسب نسبة الإعدادات × عدد الشهور قبل موعد القسط (شهر كامل على الأقل)
      return db.transaction(async tx => {
        const [part] = await tx.select().from(s.installments).where(eq(s.installments.id, intId(b.id))).for("update");
        if (!part) throw new InputError("القسط غير موجود");
        const remaining = round(part.amount - part.paid);
        if (remaining <= 0) throw new InputError("القسط مدفوع بالكامل");
        const [cfgRow] = await tx.select().from(s.settings).where(eq(s.settings.id, 1));
        const cfg = { ...defaultSettings, ...((cfgRow?.data || {}) as Cfg) };
        const pct = Number(cfg.earlyDiscountPercent) || 0;
        if (!pct) throw new InputError("خصم التعجيل غير مفعّل من الإعدادات");
        const monthsEarly = Math.floor(daysBetween(dayKey(new Date()), part.dueDate) / 30);
        if (monthsEarly < 1) throw new InputError("خصم التعجيل يُمنح إذا كان السداد قبل موعد القسط بشهر كامل على الأقل");
        const discount = round(Math.min(remaining, remaining * pct / 100 * monthsEarly));
        const collect = round(remaining - discount);
        await tx.update(s.installments).set({ paid: part.amount }).where(eq(s.installments.id, part.id));
        await tx.update(s.invoices).set({ total: sql`${s.invoices.total} - ${discount}`, discount: sql`${s.invoices.discount} + ${discount}`, paid: sql`${s.invoices.paid} + ${collect}` }).where(eq(s.invoices.id, part.invoiceId));
        const [party] = await tx.select().from(s.parties).where(eq(s.parties.id, part.partyId)).for("update");
        await tx.update(s.parties).set({ balance: round(party.balance - remaining) }).where(eq(s.parties.id, part.partyId));
        await tx.insert(s.ledger).values({ partyId: part.partyId, invoiceId: part.invoiceId, description: `سداد مبكر لقسط ${part.dueDate} — خصم ${formatMoney(discount)} ج.م`, credit: remaining, debit: 0 });
        if (collect > 0) await tx.insert(s.cashEntries).values({ type: "in", category: "أقساط", description: `سداد مبكر — ${party.name}`, amount: collect, invoiceId: part.invoiceId, userName: user.name });
        return { discount, collected: collect, remaining };
      });
    }
    case "rotateTerminalKey": {
      // مفتاح جهاز الفيزا: يظهر مرة واحدة للمدير ويُستبدل بآخر عند الطلب
      if (user.role !== "admin") throw new InputError("هذه العملية للمدير فقط", 403);
      const key = randomBytes(16).toString("hex");
      const [cfgRow] = await db.select().from(s.settings).where(eq(s.settings.id, 1));
      await db.update(s.settings).set({ data: { ...((cfgRow?.data || {}) as Cfg), terminalKey: key } }).where(eq(s.settings.id, 1));
      return { terminalKey: key };
    }
    case "takeCardTransaction": {
      // آخر عملية فيزا وصلت من جهاز الدفع (خلال 30 دقيقة) ولم تُستخدم بعد
      return db.transaction(async tx => {
        const [row] = await tx.select().from(s.cardTransactions)
          .where(and(sql`${s.cardTransactions.usedAt} is null`, gte(s.cardTransactions.receivedAt, new Date(Date.now() - 30 * 60000))))
          .orderBy(desc(s.cardTransactions.receivedAt)).limit(1).for("update");
        if (!row) throw new InputError("لا توجد عملية فيزا جديدة من الجهاز. تأكد أن الجهاز أرسل العملية");
        await tx.update(s.cardTransactions).set({ usedAt: new Date() }).where(eq(s.cardTransactions.id, row.id));
        return { amount: row.amount, reference: row.reference };
      });
    }
    case "applyLateFee": {
      const installmentId = intId(b.installmentId);
      return db.transaction(async tx => {
        const [part] = await tx.select().from(s.installments).where(eq(s.installments.id, installmentId)).for("update");
        if (!part) throw new InputError("القسط غير موجود");
        const remaining = round(part.amount - part.paid);
        if (remaining <= 0) throw new InputError("القسط مسدد بالكامل");
        const today = dayKey(new Date());
        if (part.dueDate >= today) throw new InputError("القسط لم يتأخر بعد");
        const [existing] = await tx.select().from(s.lateFees).where(eq(s.lateFees.installmentId, part.id));
        if (existing) throw new InputError("تم إضافة غرامة التأخير لهذا القسط من قبل");
        const cfg = await currentSettings(); const pct = Number(cfg.lateFeePercent) || 0;
        if (pct <= 0) throw new InputError("حدد نسبة غرامة التأخير من الإعدادات أولاً");
        const months = Math.max(1, Math.ceil(daysBetween(part.dueDate, today) / 30));
        const fee = round(remaining * pct / 100 * months);
        if (fee <= 0) throw new InputError("قيمة الغرامة صفر");
        await tx.insert(s.lateFees).values({ installmentId: part.id, partyId: part.partyId, amount: fee, months, appliedBy: user.name });
        await tx.update(s.parties).set({ balance: sql`${s.parties.balance} + ${fee}` }).where(eq(s.parties.id, part.partyId));
        await tx.insert(s.ledger).values({ partyId: part.partyId, invoiceId: part.invoiceId, description: `غرامة تأخير قسط ${part.dueDate} (${months} شهر)`, debit: fee, credit: 0 });
        return { fee, months };
      });
    }
    case "createAutoPurchaseOrder": {
      const low = await db.select().from(s.products).where(and(eq(s.products.active, true), sql`${s.products.stock} <= ${s.products.minStock}`));
      if (!low.length) throw new InputError("لا توجد أصناف وصلت للحد الأدنى الآن");
      const items = low.map(p => ({ productId: p.id, name: p.name, sku: p.sku, quantity: Math.max(p.minStock * 2 - p.stock, 1), price: p.cost || p.price, receivedQty: 0 }));
      const total = round(items.reduce((sum, i) => sum + i.quantity * i.price, 0));
      return db.transaction(async tx => {
        const [max] = await tx.select({ max: sql<number>`coalesce(max(${s.purchaseOrders.number}), 0)` }).from(s.purchaseOrders);
        const [order] = await tx.insert(s.purchaseOrders).values({ number: Number(max.max) + 1, supplierName: "بدون مورد (اقتراح تلقائي)", status: "draft", total, note: "أمر شراء تلقائي للأصناف التي وصلت للحد الأدنى", createdBy: user.name }).returning();
        await tx.insert(s.purchaseOrderItems).values(items.map(i => ({ orderId: order.id, ...i })));
        return { ...order, itemCount: items.length };
      });
    }
    default:
      throw new InputError("عملية غير معروفة");
  }
}
