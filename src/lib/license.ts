import { createPublicKey, verify as cryptoVerify } from "node:crypto";

// المفتاح العام لتوقيع أكواد التفعيل (Ed25519). المفتاح الخاص عند المالك فقط ولا يوجد في المشروع.
export const LICENSE_PUBLIC_KEY_PEM = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEADa/N/riK5fbRhbc8jYtPbGduNGTN5Py0sC7V942qv4M=
-----END PUBLIC KEY-----
`;

export const PLAN_LABELS: Record<string, string> = { "1y": "سنة واحدة", "2y": "سنتان", lifetime: "مدى الحياة" };

export type ActivationResult = { plan: string; expires: string | null };

// صيغة الكود: base64url(JSON) + "." + base64url(توقيع Ed25519 على نص الحمولة نفسه)
// الحمولة: { v: 1, id: معرّف الجهاز, plan: "1y" | "2y" | "lifetime", exp: "YYYY-MM-DD" | null }
export function verifyActivationCode(code: string, deviceId: string, now: Date, publicKeyPem = LICENSE_PUBLIC_KEY_PEM): ActivationResult {
  const parts = String(code || "").trim().split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) throw new Error("كود التفعيل غير صحيح");
  const [payloadB64, sigB64] = parts;
  let signatureOk = false;
  try {
    signatureOk = cryptoVerify(null, Buffer.from(payloadB64, "utf8"), createPublicKey(publicKeyPem), Buffer.from(sigB64, "base64url"));
  } catch { signatureOk = false; }
  if (!signatureOk) throw new Error("كود التفعيل غير صحيح");

  let payload: { v?: unknown; id?: unknown; plan?: unknown; exp?: unknown };
  try { payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8")); } catch { throw new Error("كود التفعيل غير صحيح"); }
  if (payload.v !== 1 || typeof payload.plan !== "string" || !(payload.plan in PLAN_LABELS)) throw new Error("كود التفعيل غير صحيح");
  if (String(payload.id || "").toUpperCase() !== String(deviceId || "").trim().toUpperCase()) throw new Error("هذا الكود مُصدر لجهاز آخر. أرسل معرّف هذا الجهاز للدعم");
  const expires = payload.exp === null || payload.exp === undefined ? null : String(payload.exp);
  if (expires && now.getTime() > new Date(`${expires}T23:59:59Z`).getTime()) throw new Error("انتهت صلاحية كود التفعيل. تواصل مع الدعم");
  return { plan: PLAN_LABELS[payload.plan], expires };
}

// الاشتراك المفعّل المنتهي يقفل التطبيق. النسخة غير المفعّلة (التجريبية) والباقة مدى الحياة لا تنتهي.
// تُحسب على الخادم فقط بوقت الخادم، فتغيير ساعة الجهاز لا يفتح القفل.
export function licenseLocked(settings: { license?: string; licenseExpires?: string } | null | undefined, now: Date): boolean {
  if (!settings || settings.license !== "active" || !settings.licenseExpires) return false;
  const end = new Date(`${settings.licenseExpires}T23:59:59Z`).getTime();
  return Number.isFinite(end) && now.getTime() > end;
}
