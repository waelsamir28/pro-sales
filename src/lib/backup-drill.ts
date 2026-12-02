// اقتراح 35: اختبار استعادة أسبوعي — يستعيد نسخة حديثة على قاعدة اختبار منفصلة ويقارن الأعداد
import path from "node:path";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { count, getTableColumns, type Table } from "drizzle-orm";
import { db } from "@/db";
import * as s from "@/db/schema";
import { buildBackupData } from "./backup-data";
import { checksumOf, decryptBackup, encryptBackup } from "./backup-crypto";
import { compareCounts, verifyBackupShape } from "./backup-verify";

// ترتيب الجداول مهم: الأب قبل الابن
const TABLES = {
  parties: s.parties, products: s.products, invoices: s.invoices, invoiceItems: s.invoiceItems, ledger: s.ledger,
  installments: s.installments, cashEntries: s.cashEntries, stockMoves: s.stockMoves, shifts: s.shifts,
  productUnits: s.productUnits, batches: s.batches, purchaseOrders: s.purchaseOrders, purchaseOrderItems: s.purchaseOrderItems,
  quotations: s.quotations, quotationItems: s.quotationItems, reservations: s.reservations,
} as const;

export interface DrillResult { status: "success" | "failed" | "skipped"; durationMs: number; restored: Record<string, number>; problems: string[] }

function coerceRow(table: Table, row: Record<string, unknown>) {
  const out: Record<string, unknown> = { ...row };
  for (const [name, column] of Object.entries(getTableColumns(table))) {
    if (column.columnType === "PgTimestamp" && typeof out[name] === "string") out[name] = new Date(out[name] as string);
  }
  return out;
}

export async function runBackupDrill(): Promise<DrillResult> {
  const started = Date.now();
  const drillUrl = process.env.DRILL_DATABASE_URL || "";
  if (!drillUrl) return { status: "skipped", durationMs: 0, restored: {}, problems: ["DRILL_DATABASE_URL غير مُهيأ"] };
  if (drillUrl === process.env.DATABASE_URL) throw new Error("قاعدة الاختبار يجب أن تختلف عن قاعدة الإنتاج");
  const dbName = decodeURIComponent(new URL(drillUrl).pathname.replace(/^\//, ""));
  if (!/(drill|test|staging)/i.test(dbName)) throw new Error("اسم قاعدة الاختبار يجب أن يحتوي على drill أو test أو staging حفاظاً على البيانات");

  const data = await buildBackupData();
  const problems = verifyBackupShape(data);
  const key = process.env.BACKUP_ENCRYPTION_KEY || "";
  if (key) {
    const plain = JSON.stringify(data);
    if (decryptBackup(encryptBackup(plain, key), key) !== plain) problems.push("فشل فك التشفير على نسخة الاختبار");
  }
  const expected: Record<string, number> = {};
  const source = data as unknown as Record<string, Record<string, unknown>[]>;
  for (const name of Object.keys(TABLES)) expected[name] = source[name].length;

  const pool = new Pool({ connectionString: drillUrl, max: 2 });
  const drillDb = drizzle(pool, { schema: s });
  const restored: Record<string, number> = {};
  const reset = async () => {
    await pool.query("DROP SCHEMA IF EXISTS public CASCADE");
    await pool.query("CREATE SCHEMA public");
    await pool.query("DROP SCHEMA IF EXISTS drizzle CASCADE");
  };
  try {
    await reset();
    await migrate(drillDb, { migrationsFolder: path.join(process.cwd(), "drizzle") });
    for (const [name, table] of Object.entries(TABLES)) {
      const rows = source[name];
      for (let i = 0; i < rows.length; i += 500) {
        await drillDb.insert(table).values(rows.slice(i, i + 500).map(r => coerceRow(table, r)) as never);
      }
    }
    await drillDb.insert(s.settings).values({ id: 1, data: (data.settings || {}) as Record<string, unknown> });
    for (const [name, table] of Object.entries(TABLES)) {
      const [row] = await drillDb.select({ value: count() }).from(table);
      restored[name] = Number(row.value);
    }
  } catch (error) {
    problems.push(`فشلت الاستعادة التجريبية: ${error instanceof Error ? error.message : "خطأ غير معروف"}`);
  } finally {
    await reset().catch(() => undefined);
    await pool.end();
  }
  if (!problems.length) problems.push(...compareCounts(expected, restored));
  const status = problems.length ? "failed" : "success";
  const plain = JSON.stringify(data);
  await db.insert(s.backupRuns).values({ status, sizeBytes: Buffer.byteLength(plain), checksum: checksumOf(plain), encrypted: !!key, storage: "drill", error: problems.join(" | ").slice(0, 500) });
  return { status, durationMs: Date.now() - started, restored, problems };
}
