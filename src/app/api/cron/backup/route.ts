import { NextRequest, NextResponse } from "next/server";
import { createBackupRun } from "@/lib/backup-data";

export const dynamic = "force-dynamic";

// اقتراح 4: نسخة احتياطية تلقائية مجدولة (Vercel Cron أو أي Cron خارجي)
// الإعداد: CRON_SECRET في البيئة، واختياريًا BACKUP_ENCRYPTION_KEY + BACKUP_WEBHOOK_URL
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET || "";
  const provided = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") || request.nextUrl.searchParams.get("key") || "";
  if (secret && provided !== secret) return NextResponse.json({ ok: false, error: "مفتاح الجدولة غير صحيح" }, { status: 401 });
  try {
    const run = await createBackupRun("scheduled");
    return NextResponse.json({ ok: run.status === "success", ...run, payload: undefined });
  } catch (error) {
    console.error("Scheduled backup failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: "فشل النسخ الاحتياطي المجدول" }, { status: 500 });
  }
}
