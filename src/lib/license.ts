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
function readSignedPayload(code: string, publicKeyPem: string): Record<string, unknown> {
  const parts = String(code || "").trim().split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) throw new Error("الكود غير صحيح");
  const [payloadB64, sigB64] = parts;
  let signatureOk = false;
  try {
    signatureOk = cryptoVerify(null, Buffer.from(payloadB64, "utf8"), createPublicKey(publicKeyPem), Buffer.from(sigB64, "base64url"));
  } catch { signatureOk = false; }
  if (!signatureOk) throw new Error("الكود غير صحيح");
  try { return JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8")) as Record<string, unknown>; } catch { throw new Error("الكود غير صحيح"); }
}

export function verifyActivationCode(code: string, deviceId: string, now: Date, publicKeyPem = LICENSE_PUBLIC_KEY_PEM): ActivationResult {
  let payload: { v?: unknown; id?: unknown; plan?: unknown; exp?: unknown; purpose?: unknown };
  try { payload = readSignedPayload(code, publicKeyPem); } catch { throw new Error("كود التفعيل غير صحيح"); }
  // كود الدعم الفني (له غرض "support") لا يفعّل الترخيص
  if (payload.purpose !== undefined || payload.v !== 1 || typeof payload.plan !== "string" || !(payload.plan in PLAN_LABELS)) throw new Error("كود التفعيل غير صحيح");
  if (String(payload.id || "").toUpperCase() !== String(deviceId || "").trim().toUpperCase()) throw new Error("هذا الكود مُصدر لجهاز آخر. أرسل معرّف هذا الجهاز للدعم");
  const expires = payload.exp === null || payload.exp === undefined ? null : String(payload.exp);
  if (expires && now.getTime() > new Date(`${expires}T23:59:59Z`).getTime()) throw new Error("انتهت صلاحية كود التفعيل. تواصل مع الدعم");
  return { plan: PLAN_LABELS[payload.plan as string], expires };
}

// كود الدعم الفني: يوقّعه المالك بالمفتاح الخاص نفسه، ويُربط بمعرّف جهاز واحد.
// الحمولة: { v: 1, id: معرّف الجهاز, purpose: "support", exp: "YYYY-MM-DD" | null }
// يفتح تغيير إعدادات الدعم الفني فقط، ولا يفعّل الترخيص.
export function verifySupportCode(code: string, deviceId: string, now: Date, publicKeyPem = LICENSE_PUBLIC_KEY_PEM): void {
  let payload: { v?: unknown; id?: unknown; purpose?: unknown; exp?: unknown };
  try { payload = readSignedPayload(code, publicKeyPem); } catch { throw new Error("كود الدعم الفني غير صحيح"); }
  if (payload.v !== 1 || payload.purpose !== "support") throw new Error("كود الدعم الفني غير صحيح");
  if (!deviceId || String(payload.id || "").toUpperCase() !== String(deviceId).trim().toUpperCase()) throw new Error("كود الدعم مُصدر لجهاز آخر");
  if (payload.exp && now.getTime() > new Date(`${String(payload.exp)}T23:59:59Z`).getTime()) throw new Error("انتهت صلاحية كود الدعم الفني");
}

// الاشتراك المفعّل المنتهي يقفل التطبيق. النسخة غير المفعّلة (التجريبية) والباقة مدى الحياة لا تنتهي.
// تُحسب على الخادم فقط بوقت الخادم، فتغيير ساعة الجهاز لا يفتح القفل.
export function licenseLocked(settings: { license?: string; licenseExpires?: string } | null | undefined, now: Date): boolean {
  if (!settings || settings.license !== "active" || !settings.licenseExpires) return false;
  const end = new Date(`${settings.licenseExpires}T23:59:59Z`).getTime();
  return Number.isFinite(end) && now.getTime() > end;
}
