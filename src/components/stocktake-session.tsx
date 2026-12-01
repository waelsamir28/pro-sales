"use client";
import { useMemo, useRef, useState } from "react";
import { ScanLine, Trash2, ClipboardCheck, RotateCcw } from "lucide-react";
import { useApp } from "./app-context";
import { Modal, Field, EmptyState } from "./ui";
import { applyScan, buildDiffs, type ScanTarget } from "@/lib/stocktake";

// اقتراح 27: جلسة جرد بالماسح — كل مسحة تزيد العدّاد، ثم تُعرض الفروق قبل الاعتماد
export function StocktakeSessionModal() {
  const { data, closeModal, perform, pending, toast } = useApp();
  const [code, setCode] = useState("");
  const [counts, setCounts] = useState<Record<number, number>>({});
  const [reason, setReason] = useState("جرد بالماسح");
  const [unknown, setUnknown] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  const lookup = useMemo(() => {
    const map = new Map<string, ScanTarget>();
    for (const product of data.products) if (product.active) map.set(product.sku, { productId: product.id, factor: 1 });
    for (const unit of data.productUnits) if (unit.barcode) map.set(unit.barcode, { productId: unit.productId, factor: unit.factor });
    return map;
  }, [data.products, data.productUnits]);

  const lines = useMemo(() => buildDiffs(data.products, counts).sort((a, b) => a.name.localeCompare(b.name, "ar")), [data.products, counts]);
  const changed = lines.filter(line => line.diff !== 0).length;

  function scan(value: string) {
    const trimmed = value.trim();
    if (!trimmed) return;
    const result = applyScan(counts, trimmed, lookup);
    if (result.matched) setCounts(result.counts);
    else {
      setUnknown(previous => [trimmed, ...previous.filter(item => item !== trimmed)].slice(0, 12));
      toast("باركود غير معروف في هذه الجلسة", "error");
    }
    setCode("");
    inputRef.current?.focus();
  }

  function setCount(productId: number, value: string) {
    setCounts(previous => ({ ...previous, [productId]: Math.max(0, Math.floor(Number(value) || 0)) }));
  }

  function removeLine(productId: number) {
    setCounts(previous => { const next = { ...previous }; delete next[productId]; return next; });
  }

  async function commit() {
    const result = await perform<{ adjusted: number }>("stocktakeSession", { reason, lines: lines.map(line => ({ productId: line.productId, counted: line.counted })) });
    if (result) {
      toast(`تم اعتماد الجرد: ${result.result.adjusted} صنف تمت تسويته`);
      closeModal();
    }
  }

  return <Modal wide title="جلسة جرد بالماسح" subtitle="امسح كل صنف بالماسح، عدّل الكمية عند الحاجة، ثم اعتمد الفروق دفعة واحدة" icon={ClipboardCheck} onClose={closeModal}>
    <div className="session-scan">
      <div className="scanner-input session-scan-input">
        <ScanLine size={22} />
        <input ref={inputRef} autoFocus value={code} onChange={e => setCode(e.target.value)} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); scan(code); } }} placeholder="امسح الباركود ثم Enter (كرتونة = عدد قطعها تلقائياً)" dir="ltr" aria-label="باركود الجرد" />
      </div>
      {unknown.length > 0 && <div className="session-unknown"><span>غير معروف:</span>{unknown.map(item => <code key={item} dir="ltr">{item}</code>)}</div>}
      {lines.length === 0 ? <EmptyState icon={ScanLine} title="لم تُمسح أي أصناف بعد" description="ابدأ بالمسح، أو اختر الصنف يدوياً من الجدول بعد إضافته" /> :
      <div className="table-wrap"><table className="data-table session-table"><thead><tr><th>الصنف</th><th>الكود</th><th>النظام</th><th>المعدود</th><th>الفرق</th><th /></tr></thead><tbody>
        {lines.map(line => <tr key={line.productId} className={line.diff !== 0 ? "session-changed" : ""}>
          <td>{line.name}</td><td dir="ltr">{line.sku}</td><td>{line.expected}</td>
          <td><input aria-label={`الكمية المعدودة لـ ${line.name}`} type="number" min="0" step="1" value={line.counted} onChange={e => setCount(line.productId, e.target.value)} /></td>
          <td className={line.diff > 0 ? "diff-plus" : line.diff < 0 ? "diff-minus" : ""} dir="ltr">{line.diff > 0 ? `+${line.diff}` : line.diff}</td>
          <td><button type="button" className="session-remove" aria-label={`حذف ${line.name} من الجلسة`} onClick={() => removeLine(line.productId)}><Trash2 size={14} /></button></td>
        </tr>)}
      </tbody></table></div>}
      <Field label="سبب التسوية" className="session-reason"><input value={reason} onChange={e => setReason(e.target.value)} maxLength={120} /></Field>
    </div>
    <div className="modal-footer">
      <span className="footer-hint">{lines.length} صنف معدود · {changed} به فرق</span>
      <button type="button" className="button button-white" onClick={() => { setCounts({}); setUnknown([]); inputRef.current?.focus(); }} disabled={!lines.length}><RotateCcw size={15} />مسح الجلسة</button>
      <button type="button" className="button button-primary" disabled={pending || lines.length === 0} onClick={commit}><ClipboardCheck size={16} />{changed ? "اعتماد الفروق" : "تسجيل الجرد بدون فروق"}</button>
    </div>
  </Modal>;
}
