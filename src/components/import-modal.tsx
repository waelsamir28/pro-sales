"use client";
import { useState } from "react";
import { FileSpreadsheet, Download, CheckCircle2, AlertTriangle } from "lucide-react";
import { useApp, apiRequest } from "./app-context";
import { Modal, downloadCSV } from "./ui";
import { IMPORT_TEMPLATE_HEADERS } from "@/lib/product-import";

// اقتراح 28: استيراد الأصناف — معاينة أولاً، لا يُحفظ شيء قبل التأكيد، ومع زر تراجع بعد الحفظ
interface Preview { rows: number; valid: number; creates: number; updates: number; errorCount: number; errors: { line: number; message: string }[] }
type Source = { csvText: string } | { fileBase64: string };

export function ImportProductsModal() {
  const { closeModal, refresh, toast } = useApp();
  const [fileName, setFileName] = useState("");
  const [source, setSource] = useState<Source | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function pickFile(file?: File) {
    if (!file) return;
    setError(""); setPreview(null); setSource(null); setFileName(file.name);
    if (file.size > 3 * 1024 * 1024) { setError("الحد الأقصى لحجم الملف 3 ميجابايت"); return; }
    let next: Source;
    if (/\.csv$/i.test(file.name)) next = { csvText: await file.text() };
    else if (/\.xlsx$/i.test(file.name)) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let binary = "";
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      next = { fileBase64: btoa(binary) };
    } else { setError("اختر ملف .csv أو .xlsx"); return; }
    setSource(next);
    setBusy(true);
    try {
      const response = await apiRequest<Preview>("importProductsPreview", next as unknown as Record<string, unknown>);
      setPreview(response.result);
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذّر قراءة الملف");
    } finally { setBusy(false); }
  }

  async function commit() {
    if (!source) return;
    setBusy(true); setError("");
    try {
      const response = await apiRequest<{ runId: number; created: number; updated: number }>("importProductsCommit", source as unknown as Record<string, unknown>);
      const { runId, created, updated } = response.result;
      await refresh();
      closeModal();
      toast(`تم الاستيراد: ${created} صنف جديد، ${updated} صنف محدّث`, "success", {
        label: "تراجع",
        onClick: () => {
          apiRequest("importUndo", { runId })
            .then(async () => { await refresh(); toast("تم التراجع عن الاستيراد"); })
            .catch(e => toast(e instanceof Error ? e.message : "تعذّر التراجع", "error"));
        },
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "تعذّر الاستيراد");
    } finally { setBusy(false); }
  }

  const canCommit = !!preview && preview.errorCount === 0 && preview.valid > 0 && !busy;

  return <Modal wide title="استيراد الأصناف من Excel أو CSV" subtitle="اعرض المعاينة أولاً؛ لا يُحفظ أي شيء قبل تأكيدك، ويمكن التراجع بعد الحفظ" icon={FileSpreadsheet} onClose={closeModal}>
    <div className="import-body">
      <div className="import-picker">
        <label className="import-dropzone">
          <FileSpreadsheet size={30} />
          <strong>{fileName || "اختر ملف Excel (.xlsx) أو CSV"}</strong>
          <small>الكود واسم الصنف وسعر البيع إلزامية · الفاصلة أو الفاصلة المنقوطة مدعومتان</small>
          <input type="file" accept=".csv,.xlsx" hidden onChange={e => pickFile(e.target.files?.[0])} />
        </label>
        <button type="button" className="button button-white" onClick={() => downloadCSV("قالب-استيراد-الأصناف", IMPORT_TEMPLATE_HEADERS, [])}><Download size={15} />تنزيل القالب</button>
      </div>
      {busy && <p className="import-status" role="status">جارٍ قراءة الملف والتحقق من البيانات...</p>}
      {error && <div className="form-error" role="alert"><AlertTriangle size={15} />{error}</div>}
      {preview && <>
        <div className="import-summary">
          <div><span>الصفوف</span><strong>{preview.rows}</strong></div>
          <div className="ok"><span>صالحة</span><strong>{preview.valid}</strong></div>
          <div><span>جديدة</span><strong>{preview.creates}</strong></div>
          <div><span>تحديث</span><strong>{preview.updates}</strong></div>
          <div className={preview.errorCount ? "bad" : "ok"}><span>أخطاء</span><strong>{preview.errorCount}</strong></div>
        </div>
        {preview.errorCount === 0 ? <p className="import-ok"><CheckCircle2 size={16} />كل الصفوف سليمة وجاهزة للاستيراد</p> :
          <div className="table-wrap import-errors"><table className="data-table"><thead><tr><th>السطر</th><th>المشكلة</th></tr></thead><tbody>
            {preview.errors.map((item, index) => <tr key={`${item.line}-${index}`}><td dir="ltr">{item.line || "—"}</td><td>{item.message}</td></tr>)}
          </tbody></table>{preview.errorCount > preview.errors.length && <p className="backup-note">عرض أول {preview.errors.length} خطأ من {preview.errorCount}</p>}</div>}
      </>}
    </div>
    <div className="modal-footer">
      <span className="footer-hint">{preview?.errorCount ? "صحّح الأخطاء في الملف ثم أعد اختياره" : "لا يتم الحفظ إلا بعد التأكيد"}</span>
      <button type="button" className="button button-white" onClick={closeModal}>إلغاء</button>
      <button type="button" className="button button-primary" disabled={!canCommit} onClick={commit}>استيراد {preview ? preview.valid : ""} صنف</button>
    </div>
  </Modal>;
}
