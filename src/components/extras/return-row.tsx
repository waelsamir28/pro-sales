"use client";
import { useState } from "react";
import { CheckCircle2, ShieldAlert, Undo2 } from "lucide-react";
import { useApp } from "../app-context";
import { fetchExtra } from "./shared";
import type { SaleOptions } from "./sale-extras";

interface ReturnCheck { found: boolean; id?: number; number?: number; partyId?: number | null; partyName?: string; ageDays?: number; returnDays?: number; withinPolicy?: boolean }

// صف المرتجع: رقم فاتورة البيع الأصلية، والتحقق من مدة الإرجاع، وموافقة المدير عند تجاوزها
export function ReturnRow({ active, options, onChange, onFound }: {
  active: boolean; options: SaleOptions; onChange: (patch: Partial<SaleOptions>) => void; onFound: (partyId: number | null) => void;
}) {
  const { data } = useApp();
  const [check, setCheck] = useState<ReturnCheck | null>(null);
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState("");
  if (!active) return null;
  const isAdmin = data.currentUser.role === "admin";

  async function lookup() {
    const number = Number(options.originalInvoiceNumber);
    if (!(number > 0)) { setCheck(null); setMessage(""); return; }
    setChecking(true);
    try {
      const result = await fetchExtra<ReturnCheck>("returnCheck", `&number=${number}`);
      setCheck(result);
      setMessage(result.found ? "" : "لم نجد فاتورة بيع بهذا الرقم");
      if (result.found) onFound(result.partyId ?? null);
    } catch (error) {
      setCheck(null);
      setMessage(error instanceof Error ? error.message : "تعذّر فحص الفاتورة");
    } finally {
      setChecking(false);
    }
  }

  const needsManager = !!check?.found && check.withinPolicy === false && !isAdmin;
  return <div className="return-row">
    <label className="return-field"><Undo2 size={13}/>رقم فاتورة البيع الأصلية
      <input type="number" min={1} aria-label="رقم فاتورة البيع الأصلية" value={options.originalInvoiceNumber || ""}
        onChange={e => { onChange({ originalInvoiceNumber: e.target.value }); setCheck(null); }}
        onBlur={lookup} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); lookup(); } }}/>
    </label>
    {checking && <small>جاري الفحص…</small>}
    {check?.found && <span className={`return-status ${check.withinPolicy ? "ok" : "warn"}`}>
      {check.withinPolicy ? <CheckCircle2 size={13}/> : <ShieldAlert size={13}/>}
      فاتورة #{check.number} · {check.partyName} · عمرها {check.ageDays} يوم{check.returnDays ? ` (مدة الإرجاع ${check.returnDays} يوم)` : " (بدون حد للمدة)"}{check.withinPolicy ? "" : " · تحتاج موافقة المدير"}
    </span>}
    {needsManager && <>
      <input aria-label="اسم مستخدم المدير" placeholder="مستخدم المدير" value={options.managerUsername || ""} onChange={e => onChange({ managerUsername: e.target.value })}/>
      <input type="password" aria-label="كلمة مرور المدير" placeholder="كلمة مرور المدير" value={options.managerPassword || ""} onChange={e => onChange({ managerPassword: e.target.value })}/>
    </>}
    {message && <small className="return-error">{message}</small>}
  </div>;
}
