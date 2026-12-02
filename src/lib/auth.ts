import { randomBytes, scryptSync, timingSafeEqual, createHash } from "node:crypto";
import { cookies } from "next/headers";
import { and, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { sessions, users, settings } from "@/db/schema";
import { defaultSettings } from "./types";

export function hashPassword(password: string) { const salt = randomBytes(16).toString("hex"); return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`; }
export function verifyPassword(password: string, stored: string) {
  try { const [salt, hash] = stored.split(":"); const expected = Buffer.from(hash, "hex"); const actual = scryptSync(password, salt, 64); return expected.length === actual.length && timingSafeEqual(expected, actual); } catch { return false; }
}
// اقتراح 2: الرقم السري السريع للكاشير (PIN) — يُخزن مشفرًا مثل كلمة المرور
export function hashPin(pin: string) { const salt = randomBytes(16).toString("hex"); return `${salt}:${scryptSync(pin, salt, 64).toString("hex")}`; }
export function verifyPin(pin: string, stored: string | null | undefined) {
  if (!stored) return false;
  try { const [salt, hash] = stored.split(":"); const expected = Buffer.from(hash, "hex"); const actual = scryptSync(pin, salt, 64); return expected.length === actual.length && timingSafeEqual(expected, actual); } catch { return false; }
}
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
export async function getCurrentUser() {
  const cookieStore = await cookies(); const token = cookieStore.get("cashyou_session")?.value;
  if (token) {
    const [row] = await db.select({ user: users }).from(sessions).innerJoin(users, eq(sessions.userId, users.id)).where(and(eq(sessions.tokenHash, hashToken(token)), gt(sessions.expiresAt, new Date()), eq(users.active, true)));
    if (row) return row.user;
  }
  const [config] = await db.select().from(settings).where(eq(settings.id, 1));
  if (!(config?.data.loginEnabled ?? defaultSettings.loginEnabled)) {
    const [admin] = await db.select().from(users).where(and(eq(users.role, "admin"), eq(users.active, true))).limit(1); return admin ?? null;
  }
  return null;
}
export function publicUser(user: typeof users.$inferSelect) { const { passwordHash: _passwordHash, pinHash, ...safe } = user; return { ...safe, hasPin: !!pinHash }; }
export async function createSession(userId: number) {
  const token = randomBytes(32).toString("hex");
  await db.insert(sessions).values({ tokenHash: hashToken(token), userId, expiresAt: new Date(Date.now() + 12 * 60 * 60 * 1000) });
  (await cookies()).set("cashyou_session", token, { httpOnly: true, sameSite: "lax", path: "/", secure: process.env.NODE_ENV === "production" && process.env.APP_HTTPS === "true", maxAge: 43200 });
}
