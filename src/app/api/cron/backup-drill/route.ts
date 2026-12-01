import { NextRequest, NextResponse } from "next/server";
import { runBackupDrill } from "@/lib/backup-drill";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// اقتراح 35: اختبار استعادة أسبوعي للنسخة الاحتياطية (يتطلب DRILL_DATABASE_URL منفصلة)
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET || "";
  const provided = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") || request.nextUrl.searchParams.get("key") || "";
  if (secret && provided !== secret) return NextResponse.json({ ok: false, error: "مفتاح الجدولة غير صحيح" }, { status: 401 });
  try {
    const result = await runBackupDrill();
    return NextResponse.json({ ok: result.status === "success", ...result }, { status: result.status === "failed" ? 500 : 200 });
  } catch (error) {
    console.error("Backup drill failed:", error instanceof Error ? error.message : error);
    return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : "فشل اختبار الاستعادة" }, { status: 500 });
  }
}
