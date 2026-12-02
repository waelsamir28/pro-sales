// اقتراح 4: بناء النسخة الاحتياطية + تشغيل النسخ التلقائي (مشفر اختياريًا + Webhook)
import { db } from "@/db";
import * as s from "@/db/schema";
import { eq } from "drizzle-orm";
import { checksumOf, encryptBackup } from "./backup-crypto";

export async function buildBackupData() {
  const [products, parties, invoices, invoiceItems, ledger, installments, cashEntries, stockMoves, shifts, productUnits, batches, purchaseOrders, purchaseOrderItems, quotations, quotationItems, reservations, config] = await Promise.all([
    db.select().from(s.products), db.select().from(s.parties), db.select().from(s.invoices), db.select().from(s.invoiceItems),
    db.select().from(s.ledger), db.select().from(s.installments), db.select().from(s.cashEntries), db.select().from(s.stockMoves),
    db.select().from(s.shifts), db.select().from(s.productUnits), db.select().from(s.batches),
    db.select().from(s.purchaseOrders), db.select().from(s.purchaseOrderItems),
    db.select().from(s.quotations), db.select().from(s.quotationItems), db.select().from(s.reservations),
    db.select().from(s.settings).where(eq(s.settings.id, 1)),
  ]);
  return {
    version: "CASHYOU-1", exportedAt: new Date().toISOString(),
    products, parties, invoices, invoiceItems, ledger, installments, cashEntries, stockMoves, shifts,
    productUnits, batches, purchaseOrders, purchaseOrderItems, quotations, quotationItems, reservations,
    settings: config[0]?.data || {},
  };
}

export async function createBackupRun(storage = "local") {
  const data = await buildBackupData();
  const plain = JSON.stringify(data);
  const key = process.env.BACKUP_ENCRYPTION_KEY || "";
  const encrypted = !!key;
  const payload = encrypted
    ? { version: "CASHYOU-1", encrypted: true, exportedAt: data.exportedAt, ...encryptBackup(plain, key) }
    : data;
  const size = Buffer.byteLength(JSON.stringify(payload));
  const checksum = checksumOf(plain);
  let status = "success";
  let error = "";
  const webhook = process.env.BACKUP_WEBHOOK_URL || "";
  if (webhook) {
    try {
      const response = await fetch(webhook, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), signal: AbortSignal.timeout(30000) });
      if (!response.ok) { status = "partial"; error = `Webhook HTTP ${response.status}`; }
    } catch (e) { status = "partial"; error = e instanceof Error ? e.message : "فشل رفع النسخة"; }
  }
  await db.insert(s.backupRuns).values({ status, sizeBytes: size, checksum, encrypted, storage, error });
  return { payload, size, checksum, encrypted, status, error };
}
