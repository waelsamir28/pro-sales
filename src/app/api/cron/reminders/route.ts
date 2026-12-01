import { NextRequest, NextResponse } from "next/server";
import { and, eq, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import * as s from "@/db/schema";
import { buildMessage, sendSms, sendWhatsApp } from "@/lib/notifications";
import { daysUntilExpiry } from "@/lib/batches";
import { defaultSettings } from "@/lib/types";

export const dynamic = "force-dynamic";

// اقتراح 13: تذكيرات تلقائية يومية — أقساط مستحقة + نقص مخزون + صلاحية قريبة
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET || "";
  const provided = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") || request.nextUrl.searchParams.get("key") || "";
  if (secret && provided !== secret) return NextResponse.json({ ok: false, error: "مفتاح الجدولة غير صحيح" }, { status: 401 });
  try {
    const [config] = await db.select().from(s.settings).where(eq(s.settings.id, 1));
    const settings = { ...defaultSettings, ...config?.data };
    const storeName = String(settings.storeName || "PRO SALES");
    const today = new Date().toISOString().slice(0, 10);
    let queued = 0;
    const enqueue = async (recipient: string, message: string, relatedType: string, relatedId: number) => {
      if (!recipient) return;
      await db.insert(s.notifications).values({ channel: "whatsapp", recipient, message, relatedType, relatedId });
      queued++;
    };
    if (settings.autoReminders) {
      const overdue = await db.select().from(s.installments).where(and(lte(s.installments.dueDate, today), sql`${s.installments.paid} < ${s.installments.amount}`));
      for (const installment of overdue) {
        const [party] = await db.select().from(s.parties).where(eq(s.parties.id, installment.partyId));
        const [invoice] = await db.select().from(s.invoices).where(eq(s.invoices.id, installment.invoiceId));
        if (party?.phone) await enqueue(party.phone, buildMessage("installmentReminder", { amount: Math.round((installment.amount - installment.paid) * 100) / 100, dueDate: installment.dueDate, number: invoice?.number || "", storeName }), "installment", installment.id);
      }
      const low = await db.select().from(s.products).where(and(eq(s.products.active, true), sql`${s.products.stock} <= ${s.products.minStock}`));
      for (const product of low) await enqueue(String(settings.phone || ""), buildMessage("lowStock", { productName: product.name, stock: product.stock }), "product", product.id);
      const batches = await db.select().from(s.batches).where(sql`${s.batches.quantity} > 0 and ${s.batches.expiryDate} is not null`);
      for (const batch of batches) {
        const days = daysUntilExpiry(batch.expiryDate);
        if (days !== null && days >= 0 && days <= 30) {
          const [product] = await db.select().from(s.products).where(eq(s.products.id, batch.productId));
          await enqueue(String(settings.phone || ""), buildMessage("expiry", { batchNumber: batch.batchNumber, productName: product?.name || "", expiryDate: batch.expiryDate || "", quantity: batch.quantity }), "batch", batch.id);
        }
      }
    }
    const pending = await db.select().from(s.notifications).where(eq(s.notifications.status, "queued")).limit(100);
    let sent = 0;
    for (const row of pending) {
      const outcome = row.channel === "sms" ? await sendSms(row.recipient, row.message) : await sendWhatsApp(row.recipient, row.message);
      if (outcome.ok) sent++;
      await db.update(s.notifications).set({ status: outcome.ok ? "sent" : outcome.skipped ? "skipped" : "failed", providerRef: outcome.providerRef, error: outcome.error, sentAt: outcome.ok ? new Date() : null }).where(eq(s.notifications.id, row.id));
    }
    return NextResponse.json({ ok: true, queued, processed: pending.length, sent });
  } catch (error) {
    console.error("Reminders cron failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: "فشل تشغيل التذكيرات" }, { status: 500 });
  }
}
