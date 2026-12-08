import { sql, eq } from "drizzle-orm";
import { db } from "@/db";
import * as s from "@/db/schema";
import { defaultSettings, SUPPORT_SETTING_KEYS } from "./types";

// ما يبقى بعد المسح: الترخيص وهوية الجهاز (تفعيل وتاريخ انتهاء ومفتاح الطرفية) والإعدادات التقنية للدعم.
// كل شيء آخر (الأصناف والعملاء والفواتير والمستخدمون والجلسات والحركات) يُحذف، وتعود إعدادات المتجر للافتراضي.
const KEEP_KEYS = ["license", "licensePlan", "licenseExpires", "licenseDevice", "licenseActivatedAt", "terminalKey", ...SUPPORT_SETTING_KEYS] as const;

export async function wipeAllData(): Promise<void> {
  await db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(73015942)`);
    const [config] = await tx.select().from(s.settings).where(eq(s.settings.id, 1)).for("update");
    const old = (config?.data || {}) as Record<string, unknown>;
    const keep: Record<string, unknown> = {};
    for (const key of KEEP_KEYS) if (key in old) keep[key] = old[key];
    // جداول التطبيق فقط (تبدأ بـ cy_)، ما عدا الإعدادات نفسها
    const result = await tx.execute(sql`select tablename from pg_tables where schemaname = 'public' and left(tablename, 3) = 'cy_' and tablename <> 'cy_settings'`);
    const names = (result.rows as { tablename: string }[]).map(row => `"${row.tablename.replace(/"/g, "")}"`);
    if (names.length) await tx.execute(sql.raw(`TRUNCATE ${names.join(", ")} RESTART IDENTITY CASCADE`));
    await tx.update(s.settings).set({ data: { ...defaultSettings, ...keep, lastStatementMonth: "" } }).where(eq(s.settings.id, 1));
  });
}
