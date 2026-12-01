// اقتراح 13: إشعارات واتساب/SMS — بناء الرسائل + إرسال عبر WhatsApp Cloud API
export type NotificationKind = "invoice" | "installmentReminder" | "receipt" | "lowStock" | "expiry" | "statement";

export function normalizePhone(phone: string): string {
  const digits = (phone || "").replace(/[^\d]/g, "");
  if (!digits) return "";
  if (digits.startsWith("00")) return digits.slice(2);
  if (digits.startsWith("0")) return `20${digits.slice(1)}`;
  return digits;
}

export function buildMessage(kind: NotificationKind, data: Record<string, string | number>): string {
  switch (kind) {
    case "invoice": return `مرحبًا ${data.partyName || ""}، تم إصدار فاتورة رقم ${data.number || ""} بقيمة ${data.total || ""} جنيه. المدفوع ${data.paid || ""} جنيه والمتبقي ${data.remaining || ""} جنيه. شكرًا لثقتكم بنا — ${data.storeName || "PRO SALES"}`;
    case "installmentReminder": return `تذكير: قسط بقيمة ${data.amount || ""} جنيه مستحق بتاريخ ${data.dueDate || ""} (فاتورة رقم ${data.number || ""}). برجاء السداد في الموعد. — ${data.storeName || "PRO SALES"}`;
    case "receipt": return `تم استلام مبلغ ${data.amount || ""} جنيه — ${data.label || "إيصال سداد"}. الرصيد المتبقي ${data.balance || ""} جنيه. شكرًا لكم — ${data.storeName || "PRO SALES"}`;
    case "lowStock": return `تنبيه مخزون: الصنف "${data.productName || ""}" وصل للحد الأدنى (المتبقي ${data.stock || ""}). برجاء إعادة التوريد.`;
    case "expiry": return `تنبيه صلاحية: التشغيلة ${data.batchNumber || ""} للصنف "${data.productName || ""}" تنتهي بتاريخ ${data.expiryDate || ""} (المتبقي ${data.quantity || ""}).`;
    case "statement": return `كشف حساب ${data.partyName || ""}: الرصيد الحالي ${data.balance || ""} جنيه (مدين ${data.debit || ""} / دائن ${data.credit || ""}). — ${data.storeName || "PRO SALES"}`;
    default: return String(data.message || "");
  }
}

export interface SendResult { ok: boolean; skipped: boolean; providerRef: string; error: string }

export async function sendWhatsApp(phone: string, message: string): Promise<SendResult> {
  const token = process.env.WHATSAPP_CLOUD_TOKEN || "";
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID || "";
  const to = normalizePhone(phone);
  if (!to) return { ok: false, skipped: true, providerRef: "", error: "رقم الهاتف غير موجود" };
  if (!token || !phoneId) return { ok: false, skipped: true, providerRef: "", error: "WhatsApp غير مُهيأ (WHATSAPP_CLOUD_TOKEN / WHATSAPP_PHONE_NUMBER_ID)" };
  try {
    const response = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to, type: "text", text: { body: message } }),
      signal: AbortSignal.timeout(15000),
    });
    const json = await response.json().catch(() => ({}));
    if (!response.ok) return { ok: false, skipped: false, providerRef: "", error: json?.error?.message || `WhatsApp HTTP ${response.status}` };
    return { ok: true, skipped: false, providerRef: json?.messages?.[0]?.id || "", error: "" };
  } catch (error) {
    return { ok: false, skipped: false, providerRef: "", error: error instanceof Error ? error.message : "تعذر الاتصال بـ WhatsApp" };
  }
}

export async function sendSms(phone: string, message: string): Promise<SendResult> {
  const apiUrl = process.env.SMS_API_URL || "";
  const to = normalizePhone(phone);
  if (!to) return { ok: false, skipped: true, providerRef: "", error: "رقم الهاتف غير موجود" };
  if (!apiUrl) return { ok: false, skipped: true, providerRef: "", error: "SMS غير مُهيأ (SMS_API_URL)" };
  try {
    const response = await fetch(apiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(process.env.SMS_API_KEY ? { Authorization: `Bearer ${process.env.SMS_API_KEY}` } : {}) },
      body: JSON.stringify({ to, message }),
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) return { ok: false, skipped: false, providerRef: "", error: `SMS HTTP ${response.status}` };
    return { ok: true, skipped: false, providerRef: "", error: "" };
  } catch (error) {
    return { ok: false, skipped: false, providerRef: "", error: error instanceof Error ? error.message : "تعذر الاتصال بخدمة SMS" };
  }
}
