// اقتراح 12: الطباعة الصامتة عبر وكيل طباعة محلي + درج الكاش (عميل المتصفح)
export interface PrintAgentResult { ok: boolean; message: string }

export async function silentPrint(agentUrl: string, text: string): Promise<PrintAgentResult> {
  const base = (agentUrl || "").replace(/\/$/, "");
  if (!base) return { ok: false, message: "رابط وكيل الطباعة غير مُهيأ" };
  try {
    const response = await fetch(`${base}/print`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return { ok: false, message: `وكيل الطباعة استجاب بخطأ ${response.status}` };
    return { ok: true, message: "تمت الطباعة الصامتة بنجاح" };
  } catch {
    return { ok: false, message: "تعذر الوصول لوكيل الطباعة المحلي. استخدم زر الطباعة العادي" };
  }
}

export async function openCashDrawer(agentUrl: string): Promise<PrintAgentResult> {
  const base = (agentUrl || "").replace(/\/$/, "");
  if (!base) return { ok: false, message: "رابط وكيل الطباعة غير مُهيأ" };
  try {
    const response = await fetch(`${base}/drawer`, { method: "POST", signal: AbortSignal.timeout(5000) });
    if (!response.ok) return { ok: false, message: `وكيل الطباعة استجاب بخطأ ${response.status}` };
    return { ok: true, message: "تم فتح درج الكاش" };
  } catch {
    return { ok: false, message: "تعذر الوصول لوكيل الطباعة المحلي لفتح الدرج" };
  }
}

export function receiptToText(lines: { name: string; quantity: number; price: number }[], totals: { total: number; paid: number; remaining: number }, storeName: string): string {
  const row = (a: string, b: string) => `${a.padEnd(28)}${b.padStart(12)}`;
  const out = [`${storeName}`, "------------------------------"];
  for (const line of lines) out.push(row(`${line.name} x${line.quantity}`, (line.quantity * line.price).toFixed(2)));
  out.push("------------------------------", row("الإجمالي", totals.total.toFixed(2)), row("المدفوع", totals.paid.toFixed(2)), row("المتبقي", totals.remaining.toFixed(2)), "شكرًا لثقتكم بنا");
  return out.join("\n");
}
