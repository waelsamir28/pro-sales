"use client";
import { useState } from "react";
import { Gift, Percent, Link2, FileText, KeyRound, Copy, Check } from "lucide-react";
import { useApp } from "../app-context";
import type { Settings } from "@/lib/types";

type Setter = <K extends keyof Settings>(key: K, value: Settings[K]) => void;

// بطاقة الولاء والخصومات وجهاز الفيزا: النسب، رابط صفحة الرصيد، شروط الفاتورة، ومفتاح الجهاز (للمدير)
export function LoyaltySettings({ draft, set, locked = false }: { draft: Settings; set: Setter; locked?: boolean }) {
  const { data, perform, openModal } = useApp();
  const isAdmin = data.currentUser.role === "admin";
  const [newKey, setNewKey] = useState("");
  const [copied, setCopied] = useState(false);
  const num = (value: string, min: number, max: number) => Math.min(max, Math.max(min, Number(value) || 0));

  function rotateKey() {
    openModal("confirm", {
      title: "إنشاء مفتاح جهاز فيزا جديد",
      message: "المفتاح القديم سيتوقف عن العمل، وستحتاج لإدخال المفتاح الجديد في الجهاز. هل تريد المتابعة؟",
      onConfirm: async () => {
        const response = await perform<{ terminalKey: string }>("rotateTerminalKey", {}, "تم إنشاء مفتاح جديد للجهاز");
        if (response) { setNewKey(response.result.terminalKey); setCopied(false); }
      },
    });
  }
  async function copyKey() {
    try { await navigator.clipboard.writeText(newKey); setCopied(true); } catch { setCopied(false); }
  }

  return <section className="panel settings-card loyalty-settings">
    <div className="settings-card-heading"><span><Gift size={21}/></span><div><h2>الولاء والخصومات وجهاز الفيزا</h2><p>نقاط العميل، خصم التعجيل في الأقساط، شروط الفاتورة، وربط جهاز الدفع</p></div></div>
    <div className="ops-fields">
      <label className="field"><span><Gift size={13}/> نقاط تُكسب لكل 100 ج.م من صافي البيع (0 = بدون نقاط)</span><input type="number" min={0} max={100} value={draft.loyaltyEarnPer100 || 0} onChange={e => set("loyaltyEarnPer100", num(e.target.value, 0, 100))}/></label>
      <label className="field"><span>قيمة النقطة الواحدة عند الاستبدال (ج.م)</span><input type="number" min={0} max={1000} step={0.5} value={draft.loyaltyPointValue || 0} onChange={e => set("loyaltyPointValue", num(e.target.value, 0, 1000))}/></label>
      <label className="field"><span><Percent size={13}/> خصم السداد المبكر لكل شهر قبل موعد القسط (% من المتبقي، 0–20)</span><input type="number" min={0} max={20} step={0.5} value={draft.earlyDiscountPercent || 0} onChange={e => set("earlyDiscountPercent", num(e.target.value, 0, 20))}/></label>
      <label className="field"><span><Link2 size={13}/> رابط صفحة رصيد العميل العامة (يُستخدم في QR)</span><input dir="ltr" type="url" disabled={locked} placeholder="https://shop.example.com" value={draft.publicBaseUrl || ""} onChange={e => set("publicBaseUrl", e.target.value.slice(0, 200))}/></label>
    </div>
    <label className="field" style={{ marginTop: 12 }}><span><FileText size={13}/> شروط وملاحظات تظهر أسفل الفاتورة</span><textarea rows={2} maxLength={1000} value={draft.invoiceTerms || ""} onChange={e => set("invoiceTerms", e.target.value)}/></label>
    {isAdmin && <div className="terminal-key-box">
      <h3><KeyRound size={15}/> مفتاح جهاز الفيزا</h3>
      <p className="muted-note">{draft.terminalKeySet ? "المفتاح مُفعّل. الجهاز يرسل العمليات إلى /api/card-terminal بهذا المفتاح في الترويسة x-terminal-key." : "لا يوجد مفتاح بعد. أنشئ مفتاحاً وأدخله في الجهاز."}</p>
      <button type="button" className="button button-white button-small" onClick={rotateKey}><KeyRound size={14}/>{draft.terminalKeySet ? "إنشاء مفتاح جديد" : "إنشاء المفتاح"}</button>
      {newKey && <div className="terminal-key-reveal"><code dir="ltr">{newKey}</code><button type="button" className="button button-outline button-small" onClick={copyKey}>{copied ? <Check size={14}/> : <Copy size={14}/>}{copied ? "تم النسخ" : "نسخ"}</button><small>انسخه الآن. لن يظهر مرة أخرى.</small></div>}
    </div>}
  </section>;
}
