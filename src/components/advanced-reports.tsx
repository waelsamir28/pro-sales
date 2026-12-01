"use client";
import { useEffect, useState } from "react";
import { BarChart3, Download, FileSpreadsheet, Printer, LoaderCircle } from "lucide-react";
import { downloadCSV, EmptyState } from "./ui";
import { formatMoney } from "@/lib/types";

const kinds = [
  { id: "profitability-product", label: "ربحية الأصناف" },
  { id: "profitability-party", label: "ربحية العملاء" },
  { id: "profitability-cashier", label: "أداء الكاشير" },
  { id: "abc", label: "تحليل ABC للأصناف" },
  { id: "forecast", label: "توقع نفاد المخزون وأوامر الشراء" },
];
const labels: Record<string, string> = { productId: "رقم الصنف", name: "الصنف", partyId: "رقم العميل", partyName: "العميل", userName: "الكاشير", quantity: "الكمية", revenue: "الإيراد", profit: "الربح", margin: "الهامش %", sales: "المبيعات", returns: "المرتجعات", invoices: "عدد الفواتير", share: "نسبة الإيراد", cumulativeShare: "التراكمي", class: "الفئة", stock: "المخزون", avgDailySales: "متوسط البيع اليومي", daysUntilStockout: "أيام حتى النفاد", suggestedOrder: "الكمية المقترحة للشراء" };
const percentKeys = new Set(["share", "cumulativeShare", "margin"]); // القيم جاهزة كنسب مئوية من الخادم
const formatCell = (key: string, value: unknown) => { if (value === null || value === undefined) return "—"; if (typeof value === "number") { if (percentKeys.has(key)) return `${value.toFixed(1)}%`; if (["revenue", "profit", "sales", "returns"].includes(key)) return formatMoney(value); return Number.isInteger(value) ? String(value) : value.toFixed(2); } return String(value); };

export function AdvancedReports() {
  const [kind, setKind] = useState("profitability-product");
  const [from, setFrom] = useState(() => new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10));
  const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));
  // نتيجة مرتبطة بمفتاح الطلب: أي تغيير في النوع أو الفترة يجعل النتيجة السابقة "قيد التحميل" تلقائياً
  const requestKey = `${kind}|${from}|${to}`;
  const [result, setResult] = useState<{ key: string; rows: Record<string, unknown>[]; error: string } | null>(null);
  const loading = result?.key !== requestKey;
  const rows = !loading && result ? result.rows : [];
  const [exportError, setExportError] = useState("");
  const error = (!loading && result ? result.error : "") || exportError;

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/erp?view=report&kind=${encodeURIComponent(kind)}&from=${from}&to=${to}`)
      .then(async r => { const body = await r.json(); if (!r.ok) throw new Error(body.error || "تعذّر تحميل التقرير"); return body; })
      .then(body => { if (!cancelled) setResult({ key: requestKey, rows: body.rows || [], error: "" }); })
      .catch(e => { if (!cancelled) setResult({ key: requestKey, rows: [], error: e.message }); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, from, to]);

  const headers = rows.length ? Object.keys(rows[0]) : [];
  const kindLabel = kinds.find(k => k.id === kind)?.label || "تقرير";

  async function exportXlsx() {
    const response = await fetch(`/api/erp?view=report&kind=${encodeURIComponent(kind)}&from=${from}&to=${to}&format=xlsx`);
    if (!response.ok) { setExportError("تعذّر تصدير ملف Excel"); return; }
    setExportError("");
    const url = URL.createObjectURL(await response.blob());
    const a = document.createElement("a"); a.href = url; a.download = `report-${kind}-${from}.xlsx`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <section className="panel advanced-reports">
    <div className="advanced-reports-head">
      <div><h2><BarChart3 size={19} /> تقارير متقدمة</h2><p>تُحسب على الخادم من الفواتير الفعلية، وتُصدّر إلى Excel أو CSV أو PDF عبر الطباعة</p></div>
      <div className="advanced-reports-actions">
        <button className="button button-white" disabled={!rows.length} onClick={() => downloadCSV(`تقرير-${kindLabel}`, headers.map(h => labels[h] || h), rows.map(r => headers.map(h => (typeof r[h] === "number" || typeof r[h] === "string" ? (r[h] as string | number) : ""))))}><Download size={15} />CSV</button>
        <button className="button button-white" disabled={!rows.length} onClick={exportXlsx}><FileSpreadsheet size={15} />Excel</button>
        <button className="button button-white" disabled={!rows.length} onClick={() => window.print()}><Printer size={15} />PDF / طباعة</button>
      </div>
    </div>
    <div className="report-filters advanced-filters">
      <label className="field"><span>نوع التقرير</span><select value={kind} onChange={e => setKind(e.target.value)}>{kinds.map(k => <option key={k.id} value={k.id}>{k.label}</option>)}</select></label>
      <label className="field"><span>من</span><input type="date" dir="ltr" value={from} onChange={e => setFrom(e.target.value)} /></label>
      <label className="field"><span>إلى</span><input type="date" dir="ltr" value={to} onChange={e => setTo(e.target.value)} /></label>
    </div>
    {loading && <div className="report-loading"><LoaderCircle className="spin" size={22} /> جارٍ حساب التقرير...</div>}
    {error && <div className="form-error">{error}</div>}
    {!loading && !error && (rows.length === 0 ? <EmptyState icon={BarChart3} title="لا توجد بيانات في هذه الفترة" description="جرّب فترة زمنية أوسع" /> :
      <div className="table-wrap"><table className="data-table advanced-table"><thead><tr>{headers.map(h => <th key={h}>{labels[h] || h}</th>)}</tr></thead><tbody>{rows.slice(0, 500).map((row, i) => <tr key={i}>{headers.map(h => <td key={h} className={typeof row[h] === "number" ? "num" : ""}>{formatCell(h, row[h])}</td>)}</tr>)}</tbody></table>{rows.length > 500 && <p className="backup-note">عرض أول 500 صف — صدّر الملف للحصول على الكل.</p>}</div>)}
  </section>;
}
