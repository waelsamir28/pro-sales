// إصدار كود الدعم الفني لجهاز واحد. يعمل عند المالك فقط، والمفتاح الخاص لا يُحفظ في المشروع.
// الاستخدام:
//   SUPPORT_PRIVATE_KEY_FILE=/مسار/آمن/license-private.pem node scripts/issue-support-code.mjs <معرّف_الجهاز> [YYYY-MM-DD]
// بدون تاريخ = بلا انتهاء. الكود يفتح الإعدادات الفنية لهذا الجهاز فقط.
import { readFileSync } from "node:fs";
import { createPrivateKey, createPublicKey, sign, verify } from "node:crypto";

const keyFile = process.env.SUPPORT_PRIVATE_KEY_FILE;
const deviceId = String(process.argv[2] || "").trim().toUpperCase();
const expires = process.argv[3] || null;
if (!keyFile || !deviceId) { console.error("الاستخدام: SUPPORT_PRIVATE_KEY_FILE=<ملف> node scripts/issue-support-code.mjs <معرّف_الجهاز> [YYYY-MM-DD]"); process.exit(1); }
if (expires && !/^\d{4}-\d{2}-\d{2}$/.test(expires)) { console.error("صيغة التاريخ YYYY-MM-DD"); process.exit(1); }

const privateKey = createPrivateKey(readFileSync(keyFile, "utf8"));
const body = Buffer.from(JSON.stringify({ v: 1, id: deviceId, purpose: "support", exp: expires }), "utf8").toString("base64url");
const signature = sign(null, Buffer.from(body, "utf8"), privateKey).toString("base64url");
// فحص ذاتي قبل الإخراج
if (!verify(null, Buffer.from(body, "utf8"), createPublicKey(privateKey), Buffer.from(signature, "base64url"))) { console.error("فشل التوقيع"); process.exit(1); }
console.log(`${body}.${signature}`);
