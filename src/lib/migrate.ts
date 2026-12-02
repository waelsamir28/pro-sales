import path from "node:path";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { db } from "@/db";

// تطبيق ملفات الترحيل (drizzle/) على قاعدة البيانات. يُستدعى تلقائياً في نسخة سطح المكتب فقط.
export async function runMigrations() {
  const migrationsFolder = process.env.MIGRATIONS_DIR || path.join(process.cwd(), "drizzle");
  await migrate(db, { migrationsFolder });
}
