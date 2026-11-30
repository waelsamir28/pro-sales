import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import * as s from "@/db/schema";
import { ensureSeed } from "@/lib/seed";
import { createSession, getCurrentUser, hashPassword, hashToken, publicUser, verifyPassword } from "@/lib/auth";
import { defaultSettings, round } from "@/lib/types";
import { createHash, timingSafeEqual } from "node:crypto";

export const dynamic = "force-dynamic";
class InputError extends Error { constructor(message: string, public status = 400) { super(message); } }
function text(value: unknown, label: string, required = true) { const result = typeof value === "string" ? value.trim().slice(0, 500) : ""; if (required && !result) throw new InputError(`يرجى إدخال ${label}`); return result; }
function num(value: unknown, label = "قيمة صحيحة", min = 0) { const result = Number(value); if (!Number.isFinite(result) || result < min || result > 1e11) throw new InputError(`يرجى إدخال ${label} (الحد الأدنى ${min})`); return round(result); }
function id(value: unknown) { const result = num(value, "معرّف صحيح", 1); if (!Number.isInteger(result)) throw new InputError("المعرّف غير صحيح"); return result; }
function fail(error: unknown) { console.error("CASH YOU API:", error instanceof Error ? error.message : error); return NextResponse.json({ error: error instanceof InputError ? error.message : "تعذّر إتمام العملية. تحقق من البيانات أو اتصال قاعدة البيانات." }, { status: error instanceof InputError ? error.status : 500 }); }
async function bootstrap(user: typeof s.users.$inferSelect) {
  const [products, parties, invoices, invoiceItems, ledger, installments, cashEntries, users, shifts, config] = await Promise.all([
    db.select().from(s.products).where(eq(s.products.active, true)).orderBy(s.products.id),
    db.select().from(s.parties).where(eq(s.parties.active, true)).orderBy(s.parties.id),
    db.select().from(s.invoices).orderBy(desc(s.invoices.createdAt)), db.select().from(s.invoiceItems), db.select().from(s.ledger).orderBy(s.ledger.createdAt, s.ledger.id),
    db.select().from(s.installments).orderBy(s.installments.dueDate), db.select().from(s.cashEntries).orderBy(desc(s.cashEntries.createdAt)), db.select().from(s.users),
    db.select().from(s.shifts).orderBy(desc(s.shifts.openedAt)), db.select().from(s.settings).where(eq(s.settings.id, 1)),
  ]);
  const financial = user.role === "admin" || user.role === "accountant" || user.permissions.includes("reports");
  const visibleInvoices = financial ? invoices : invoices.filter(i => i.userName === user.name && user.permissions.includes(i.type));
  const visibleParties = financial ? parties : parties.filter(p => user.permissions.includes(p.type === "customer" ? "customers" : "suppliers"));
  const invoiceIds = new Set(visibleInvoices.map(i => i.id)); const partyIds = new Set(visibleParties.map(p => p.id));
  const canSeeCosts = financial || user.permissions.includes("inventory") || user.permissions.includes("purchase");
  return { products: canSeeCosts ? products : products.map(p => ({ ...p, cost: 0, wholesalePrice: 0 })), parties: visibleParties, invoices: visibleInvoices, invoiceItems: financial ? invoiceItems : invoiceItems.filter(i => invoiceIds.has(i.invoiceId)).map(i => ({ ...i, cost: canSeeCosts ? i.cost : 0 })), ledger: financial ? ledger : ledger.filter(e => partyIds.has(e.partyId)), installments: financial || user.permissions.includes("installments") ? installments : [], cashEntries: financial || user.permissions.includes("treasury") ? cashEntries : [], users: user.role === "admin" ? users.map(publicUser) : [publicUser(user)], shifts: financial || user.permissions.includes("treasury") ? shifts : [], settings: { ...defaultSettings, ...config[0]?.data }, currentUser: publicUser(user) };
}
export async function GET(request: NextRequest) {
  try {
    await ensureSeed(); const user = await getCurrentUser();
    if (!user) { const [config] = await db.select().from(s.settings).where(eq(s.settings.id, 1)); return NextResponse.json({ loginRequired: true, storeName: config?.data.storeName || defaultSettings.storeName, logo: config?.data.logo || "" }, { status: 401 }); }
    if (request.nextUrl.searchParams.get("view") === "backup") {
      if (user.role !== "admin") throw new InputError("هذه العملية متاحة لمدير النظام فقط", 403);
      const data = await bootstrap(user); const [moves, allProducts, allParties] = await Promise.all([db.select().from(s.stockMoves), db.select().from(s.products), db.select().from(s.parties)]);
      return NextResponse.json({ version: "CASHYOU-1", exportedAt: new Date().toISOString(), ...data, products: allProducts, parties: allParties, stockMoves: moves }, { headers: { "Content-Disposition": `attachment; filename="cashyou-backup-${new Date().toISOString().slice(0, 10)}.json"` } });
    }
    return NextResponse.json(await bootstrap(user));
  } catch (error) { return fail(error); }
}
const authAttempts = new Map<string, { count: number; at: number }>();
export async function POST(request: NextRequest) {
  try {
    const origin = request.headers.get("origin"); if (origin && new URL(origin).host !== request.headers.get("host") && new URL(origin).host !== request.headers.get("x-forwarded-host")) throw new InputError("طلب غير مسموح", 403);
    await ensureSeed(); const b = await request.json(); const action = String(b.action || "");
    if (action === "login") {
      const key = `${request.headers.get("x-forwarded-for") || "local"}:${String(b.username).slice(0, 100)}`; const attempt = authAttempts.get(key);
      if (attempt && attempt.count >= 8 && Date.now() - attempt.at < 600000) throw new InputError("محاولات كثيرة. يرجى المحاولة بعد 10 دقائق", 429);
      const [user] = await db.select().from(s.users).where(and(eq(s.users.username, text(b.username, "اسم المستخدم")), eq(s.users.active, true)));
      if (!user || !verifyPassword(String(b.password || ""), user.passwordHash)) { authAttempts.set(key, { count: (attempt?.count || 0) + 1, at: Date.now() }); throw new InputError("اسم المستخدم أو كلمة المرور غير صحيحة", 401); }
      authAttempts.delete(key); await createSession(user.id); return NextResponse.json({ ok: true });
    }
    if (action === "logout") { const store = await cookies(); const token = store.get("cashyou_session")?.value; if (token) await db.delete(s.sessions).where(eq(s.sessions.tokenHash, hashToken(token))); store.delete("cashyou_session"); return NextResponse.json({ ok: true }); }
    const user = await getCurrentUser(); if (!user) throw new InputError("يرجى تسجيل الدخول", 401);
    const adminActions = ["saveSettings", "saveUser", "deleteUser", "restore", "activate"];
    if (adminActions.includes(action) && user.role !== "admin") throw new InputError("هذه العملية متاحة لمدير النظام فقط", 403);
    const required: Record<string, string> = { saveProduct: "inventory", deleteProduct: "inventory", stocktake: "inventory", saveExpense: "treasury", shift: "treasury", collectInstallment: "installments", createPlan: "installments" };
    if (user.role !== "admin" && required[action] && !user.permissions.includes(required[action]) && !(user.role === "accountant" && ["treasury", "installments", "customers"].includes(required[action]))) throw new InputError("لا تملك الصلاحية لإجراء هذه العملية", 403);
    let result: unknown = undefined;
    if (action === "saveProduct") {
      const stock = num(b.stock, "عدد صحيح للمخزون"); if (!Number.isInteger(stock)) throw new InputError("المخزون يجب أن يكون عدداً صحيحاً");
      const values = { sku: text(b.sku, "كود الصنف"), name: text(b.name, "اسم الصنف"), category: text(b.category, "التصنيف"), unit: text(b.unit, "الوحدة"), cost: num(b.cost), price: num(b.price, "سعر البيع", .01), wholesalePrice: num(b.wholesalePrice), stock, minStock: Math.trunc(num(b.minStock)), expiry: text(b.expiry, "", false) || null, warehouse: text(b.warehouse, "المخزن") };
      const [duplicate] = await db.select().from(s.products).where(eq(s.products.sku, values.sku)); if (duplicate && duplicate.id !== Number(b.id)) throw new InputError("كود الصنف مستخدم بالفعل");
      result = await db.transaction(async tx => { if (b.id) { const [p] = await tx.select().from(s.products).where(eq(s.products.id, id(b.id))).for("update"); if (!p) throw new InputError("الصنف غير موجود"); if (p.stock !== stock) await tx.insert(s.stockMoves).values({ productId: p.id, quantity: stock - p.stock, reason: "تعديل بيانات الصنف" }); return (await tx.update(s.products).set({ ...values, active: true }).where(eq(s.products.id, p.id)).returning())[0]; } const [p] = await tx.insert(s.products).values(values).returning(); if (stock) await tx.insert(s.stockMoves).values({ productId: p.id, quantity: stock, reason: "رصيد افتتاحي" }); return p; });
    } else if (action === "deleteProduct") {
      await db.update(s.products).set({ active: false }).where(eq(s.products.id, id(b.id)));
    } else if (action === "stocktake") {
      const quantity = num(b.quantity, "كمية صحيحة"); if (!Number.isInteger(quantity)) throw new InputError("أدخل كمية صحيحة");
      await db.transaction(async tx => { const [p] = await tx.select().from(s.products).where(eq(s.products.id, id(b.id))).for("update"); if (!p) throw new InputError("الصنف غير موجود"); await tx.update(s.products).set({ stock: quantity }).where(eq(s.products.id, p.id)); await tx.insert(s.stockMoves).values({ productId: p.id, quantity: quantity - p.stock, reason: text(b.reason, "سبب التسوية") }); });
    } else if (action === "saveParty") {
      const type = b.type === "supplier" ? "supplier" : "customer"; if (user.role !== "admin" && !user.permissions.includes(type === "supplier" ? "suppliers" : "customers")) throw new InputError("صلاحية غير كافية", 403);
      const opening = num(b.openingBalance, "رصيد افتتاحي", -1e9); const values = { name: text(b.name, "الاسم"), type, phone: text(b.phone, "", false), address: text(b.address, "", false), openingBalance: opening, creditLimit: num(b.creditLimit) };
      result = await db.transaction(async tx => { if (b.id) { const [p] = await tx.select().from(s.parties).where(eq(s.parties.id, id(b.id))).for("update"); if (!p) throw new InputError("الحساب غير موجود"); const delta = round(opening - p.openingBalance); await tx.update(s.parties).set({ ...values, balance: round(p.balance + delta) }).where(eq(s.parties.id, p.id)); if (delta) await tx.insert(s.ledger).values({ partyId: p.id, description: "تعديل الرصيد الافتتاحي", debit: Math.max(delta, 0), credit: Math.max(-delta, 0) }); return p.id; } const [p] = await tx.insert(s.parties).values({ ...values, balance: opening }).returning(); if (opening) await tx.insert(s.ledger).values({ partyId: p.id, description: "رصيد افتتاحي", debit: Math.max(opening, 0), credit: Math.max(-opening, 0) }); return p.id; });
    } else if (action === "deleteParty") {
      if (user.role !== "admin") throw new InputError("هذه العملية للمدير فقط", 403); const [p] = await db.select().from(s.parties).where(eq(s.parties.id, id(b.id))); if (!p || Math.abs(p.balance) > .001) throw new InputError("يجب تسوية رصيد الحساب قبل أرشفته"); await db.update(s.parties).set({ active: false }).where(eq(s.parties.id, p.id));
    } else if (action === "saveInvoice") {
      const type = String(b.type); if (!["sale", "purchase", "sale-return", "purchase-return"].includes(type)) throw new InputError("نوع فاتورة غير صحيح");
      if (user.role !== "admin" && !user.permissions.includes(type)) throw new InputError("ليس لديك صلاحية لهذا النوع من الفواتير", 403);
      if (!Array.isArray(b.items) || !b.items.length || b.items.length > 300) throw new InputError("أضف صنفاً واحداً على الأقل إلى الفاتورة");
      result = await db.transaction(async tx => {
        await tx.execute(sql`select pg_advisory_xact_lock(73015942)`);
        const items: (typeof s.invoiceItems.$inferInsert)[] = []; let total = 0, cost = 0;
        const productIds = new Set<number>();
        for (const item of b.items) {
          const productId = id(item.productId); if (productIds.has(productId)) throw new InputError("الصنف مكرر في الفاتورة"); productIds.add(productId);
          const [p] = await tx.select().from(s.products).where(and(eq(s.products.id, productId), eq(s.products.active, true))).for("update"); if (!p) throw new InputError("أحد الأصناف غير متاح");
          const quantity = num(item.quantity, "كمية موجبة", 1); const price = num(item.price, "سعر موجب", .01); if (!Number.isInteger(quantity)) throw new InputError("الكمية يجب أن تكون عدداً صحيحاً");
          const direction = type === "sale" || type === "purchase-return" ? -1 : 1;
          if (p.stock + direction * quantity < 0) throw new InputError(`الكمية غير كافية للصنف: ${p.name} (المتاح ${p.stock})`);
          await tx.update(s.products).set({ stock: p.stock + direction * quantity }).where(eq(s.products.id, p.id));
          await tx.insert(s.stockMoves).values({ productId: p.id, quantity: direction * quantity, reason: type });
          items.push({ invoiceId: 0, productId, sku: p.sku, name: p.name, unit: p.unit, quantity, price, cost: p.cost }); total += quantity * price; cost += quantity * p.cost;
        }
        total = round(total); cost = round(cost); const tendered = num(b.paid, "المبلغ المدفوع"); const paid = Math.min(tendered, total);
        const isReturn = type.includes("return"); const isSupplier = type === "purchase" || type === "purchase-return";
        let party: typeof s.parties.$inferSelect | undefined;
        if (b.partyId) { [party] = await tx.select().from(s.parties).where(and(eq(s.parties.id, id(b.partyId)), eq(s.parties.active, true))).for("update"); if (!party) throw new InputError("حساب العميل أو المورد غير موجود أو مؤرشف"); }
        if (party && party.type !== (isSupplier ? "supplier" : "customer")) throw new InputError("نوع الحساب لا يتوافق مع الفاتورة");
        if (total > paid && !party) throw new InputError("اختر حساب العميل أو المورد لحفظ فاتورة آجلة");
        const extra = b.overpayment === "credit" && party && !isReturn ? round(tendered - paid) : 0;
        const balanceDelta = round((total - paid) * (isReturn ? -1 : 1) - extra);
        if (party && !isSupplier && !isReturn && balanceDelta > 0 && party.balance + balanceDelta > party.creditLimit) throw new InputError("قيمة الفاتورة تتجاوز الحد الائتماني للعميل");
        const [max] = await tx.select({ max: sql<number>`coalesce(max(${s.invoices.number}), 5000)` }).from(s.invoices); const number = Number(max.max) + 1;
        const method = ["نقدي", "فيزا / شبكة", "إنستاباي / محفظة", "آجل / تقسيط"].includes(b.paymentMethod) ? b.paymentMethod : "نقدي";
        const [inv] = await tx.insert(s.invoices).values({ number, type, partyId: party?.id || null, partyName: party?.name || (isSupplier ? "مورد نقدي" : "عميل نقدي"), total, paid, cost, paymentMethod: method, userName: user.name, note: text(b.note, "", false) }).returning();
        await tx.insert(s.invoiceItems).values(items.map(i => ({ ...i, invoiceId: inv.id })));
        if (party) {
          await tx.update(s.parties).set({ balance: round(party.balance + balanceDelta) }).where(eq(s.parties.id, party.id));
          await tx.insert(s.ledger).values({ partyId: party.id, invoiceId: inv.id, description: `${isReturn ? "مرتجع" : "فاتورة"} #${number}`, debit: isReturn ? 0 : total, credit: isReturn ? total : 0 });
          if (paid + extra > 0) await tx.insert(s.ledger).values({ partyId: party.id, invoiceId: inv.id, description: `${isReturn ? "رد قيمة" : "سداد"} فاتورة #${number}`, debit: isReturn ? paid : 0, credit: isReturn ? 0 : round(paid + extra) });
        }
        if (paid + extra > 0) await tx.insert(s.cashEntries).values({ type: (type === "sale" || type === "purchase-return") ? "in" : "out", category: isReturn ? "مرتجعات" : isSupplier ? "مشتريات" : "مبيعات", description: `فاتورة #${number}`, amount: round(paid + extra), paymentMethod: method, invoiceId: inv.id, userName: user.name });
        return inv;
      });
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
        await tx.insert(s.cashEntries).values({ type: party.type === "supplier" ? "out" : "in", category: label, description: `${label} — ${party.name}`, amount, userName: user.name }); return { ...entry, partyName: party.name, amount, label };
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
        const remaining = round(inv.total - inv.paid - downPayment); const amount = Math.floor(Math.round(remaining * 100) / months) / 100; if (amount < .01) throw new InputError("قيمة القسط أقل من قرش واحد. قلّل عدد الشهور"); const start = new Date(b.startDate); if (!Number.isFinite(start.getTime())) throw new InputError("تاريخ غير صحيح");
        for (let i = 0; i < months; i++) { const date = new Date(start); const day = date.getUTCDate(); date.setUTCDate(1); date.setUTCMonth(date.getUTCMonth() + i); const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate(); date.setUTCDate(Math.min(day, last)); await tx.insert(s.installments).values({ invoiceId: inv.id, partyId: inv.partyId, amount: i === months - 1 ? round(remaining - amount * (months - 1)) : amount, dueDate: date.toISOString().slice(0, 10) }); }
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
        await tx.insert(s.cashEntries).values({ type: "in", category: "أقساط", description: `تحصيل قسط — ${party.name}`, amount, invoiceId: part.invoiceId, userName: user.name }); return { ...entry, amount, partyName: party.name, label: "إيصال سداد قسط" };
      });
    } else if (action === "shift") {
      const [open] = await db.select().from(s.shifts).where(sql`${s.shifts.closedAt} is null`);
      if (b.mode === "close") { if (!open) throw new InputError("لا توجد وردية مفتوحة"); await db.update(s.shifts).set({ closing: num(b.amount), closedAt: new Date() }).where(eq(s.shifts.id, open.id)); }
      else { if (open) throw new InputError("يجب إغلاق الوردية الحالية أولاً"); await db.insert(s.shifts).values({ userName: user.name, opening: num(b.amount) }); }
    } else if (action === "saveSettings") {
      const [config] = await db.select().from(s.settings).where(eq(s.settings.id, 1)); const value = { ...defaultSettings, ...config?.data, ...b.settings };
      if (!/^#[0-9a-f]{6}$/i.test(value.primary) || !["light", "dark", "sand"].includes(value.theme)) throw new InputError("إعدادات المظهر غير صحيحة");
      if (typeof value.storeName !== "string" || !value.storeName.trim()) throw new InputError("أدخل اسم المتجر");
      value.fontScale = Math.min(1.2, Math.max(.85, Number(value.fontScale) || 1)); value.menuOpacity = Math.min(100, Math.max(60, Number(value.menuOpacity) || 100));
      value.boxHeight = Math.min(120, Math.max(65, Number(value.boxHeight) || 82)); value.boxWidth = Math.min(130, Math.max(70, Number(value.boxWidth) || 100));
      value.license = config?.data.license || ""; value.licensePlan = config?.data.licensePlan || "";
      if (String(value.logo).length > 1800000) throw new InputError("الشعار أكبر من الحد المسموح");
      await db.update(s.settings).set({ data: value }).where(eq(s.settings.id, 1));
    } else if (action === "saveUser") {
      const role = ["admin", "cashier", "accountant"].includes(b.role) ? b.role : "cashier";
      const values = { username: text(b.username, "اسم الدخول"), name: text(b.name, "الاسم"), role, permissions: Array.isArray(b.permissions) ? b.permissions.filter((p: unknown) => typeof p === "string").slice(0, 30) : [], active: b.active !== false };
      const [duplicate] = await db.select().from(s.users).where(eq(s.users.username, values.username)); if (duplicate && duplicate.id !== Number(b.id)) throw new InputError("اسم المستخدم مسجل بالفعل");
      if (b.id && Number(b.id) === user.id && (role !== "admin" || !values.active)) throw new InputError("لا يمكنك تعطيل حسابك أو تغيير صلاحيتك الحالية");
      if (!b.id && String(b.password || "").length < 4) throw new InputError("كلمة المرور لا تقل عن 4 أحرف");
      const password = b.password ? { passwordHash: hashPassword(String(b.password)) } : {};
      if (b.id) { await db.update(s.users).set({ ...values, ...password }).where(eq(s.users.id, id(b.id))); await db.delete(s.sessions).where(eq(s.sessions.userId, id(b.id))); }
      else await db.insert(s.users).values({ ...values, passwordHash: hashPassword(String(b.password)) });
    } else if (action === "deleteUser") {
      if (id(b.id) === user.id) throw new InputError("لا يمكنك حذف حسابك الحالي"); await db.update(s.users).set({ active: false }).where(eq(s.users.id, id(b.id))); await db.delete(s.sessions).where(eq(s.sessions.userId, id(b.id)));
    } else if (action === "restore") {
      const data = b.backup; if (data?.version !== "CASHYOU-1" || !Array.isArray(data.products) || !Array.isArray(data.invoices) || !Array.isArray(data.parties) || data.products.length > 50000) throw new InputError("ملف النسخة الاحتياطية غير صالح");
      await db.transaction(async tx => {
        await tx.execute(sql`select pg_advisory_xact_lock(73015942)`);
        await tx.delete(s.installments); await tx.delete(s.ledger); await tx.delete(s.cashEntries); await tx.delete(s.stockMoves); await tx.delete(s.invoiceItems); await tx.delete(s.invoices); await tx.delete(s.products); await tx.delete(s.parties); await tx.delete(s.shifts);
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
        for (const table of ["cy_products", "cy_parties", "cy_invoices", "cy_invoice_items", "cy_ledger", "cy_installments", "cy_cash_entries", "cy_stock_moves", "cy_shifts"]) await tx.execute(sql.raw(`SELECT setval(pg_get_serial_sequence('${table}', 'id'), COALESCE((SELECT MAX(id) FROM ${table}), 1), EXISTS(SELECT 1 FROM ${table}))`));
        const [config] = await tx.select().from(s.settings).where(eq(s.settings.id, 1)); await tx.update(s.settings).set({ data: { ...defaultSettings, ...data.settings, loginEnabled: config.data.loginEnabled, license: config.data.license, licensePlan: config.data.licensePlan } }).where(eq(s.settings.id, 1));
      });
    } else if (action === "testConnection") {
      await db.execute(sql`select 1`); result = { connected: true, engine: "PostgreSQL", latency: "متصل بالخادم المحلي" };
    } else if (action === "activate") {
      const configured = process.env.CASHYOU_LICENSE_KEY; if (!configured) throw new InputError("خادم الترخيص غير مُهيأ. تواصل مع الموزع للحصول على مفتاح وربطه بهذه النسخة.");
      const incoming = createHash("sha256").update(text(b.key, "مفتاح الترخيص")).digest(); const expected = createHash("sha256").update(configured).digest(); if (!timingSafeEqual(incoming, expected)) throw new InputError("مفتاح الترخيص غير صحيح");
      const [config] = await db.select().from(s.settings).where(eq(s.settings.id, 1)); await db.update(s.settings).set({ data: { ...config.data, license: "active", licensePlan: process.env.CASHYOU_LICENSE_PLAN || "سنة واحدة" } }).where(eq(s.settings.id, 1));
    } else throw new InputError("عملية غير معروفة");
    return NextResponse.json({ ok: true, result });
  } catch (error) { return fail(error); }
}
