// استقبال عمليات الفيزا من جهاز الدفع: يرسل الجهاز المبلغ والمرجع مع مفتاح الجهاز في الترويسة x-terminal-key
import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import * as s from "@/db/schema";
import { round } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const [cfgRow] = await db.select().from(s.settings).where(eq(s.settings.id, 1));
  const expected = String((cfgRow?.data as { terminalKey?: string } | undefined)?.terminalKey || "");
  const given = req.headers.get("x-terminal-key") || "";
  const ok = expected.length >= 16 && given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected));
  if (!ok) return NextResponse.json({ error: "مفتاح الجهاز غير صحيح" }, { status: 401 });
  const body = await req.json().catch(() => null) as { amount?: unknown; reference?: unknown } | null;
  const amount = round(Number(body?.amount));
  const reference = String(body?.reference || "").trim().slice(0, 80);
  if (!(amount > 0) || !reference) return NextResponse.json({ error: "المبلغ والمرجع مطلوبان" }, { status: 400 });
  const [row] = await db.insert(s.cardTransactions).values({ amount, reference }).returning();
  return NextResponse.json({ ok: true, id: row.id });
}
