// اقتراح 2: حد محاولات الدخول محفوظ في قاعدة البيانات (يبقى بعد إعادة التشغيل)
import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { loginAttempts } from "@/db/schema";

export const MAX_ATTEMPTS = 5;
export const LOCK_MS = 15 * 60 * 1000;

export function attemptKey(ip: string, username: string) {
  return createHash("sha256").update(`${ip}:${(username || "").toLowerCase()}`).digest("hex");
}

export async function isLocked(key: string): Promise<boolean> {
  const [row] = await db.select().from(loginAttempts).where(eq(loginAttempts.keyHash, key));
  return !!(row?.lockedUntil && row.lockedUntil > new Date());
}

export async function recordFailure(key: string) {
  const [row] = await db.select().from(loginAttempts).where(eq(loginAttempts.keyHash, key));
  const attempts = (row?.attempts || 0) + 1;
  const lockedUntil = attempts >= MAX_ATTEMPTS ? new Date(Date.now() + LOCK_MS) : null;
  if (row) await db.update(loginAttempts).set({ attempts, lockedUntil, updatedAt: new Date() }).where(eq(loginAttempts.id, row.id));
  else await db.insert(loginAttempts).values({ keyHash: key, attempts, lockedUntil });
  return { attempts, locked: !!lockedUntil };
}

export async function clearAttempts(key: string) {
  await db.delete(loginAttempts).where(eq(loginAttempts.keyHash, key));
}
