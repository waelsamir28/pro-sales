"use client";
import { useState } from "react";
import { CalendarClock, ClipboardList, FileText, Bookmark, MessageSquare, Plus, Trash2, Ruler } from "lucide-react";
import { useApp, type ModalPayload } from "./app-context";
import { Modal, Field } from "./ui";
import { formatMoney, type ProductUnit } from "@/lib/types";
import { normalizePhone } from "@/lib/notifications";

function formValues(e: React.FormEvent<HTMLFormElement>) { e.preventDefault(); return Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; }
interface LineDraft { productId: string; quantity: string; price: string; unit?: string }

function LineEditor({ lines, setLines, mode }: { lines: LineDraft[]; setLines: (l: LineDraft[]) => void; mode: "purchase" | "sale" }) {
  const { data } = useApp();
  const update = (index: number, patch: Partial<LineDraft>) => setLines(lines.map((l, i) => (i === index ? { ...l, ...patch } : l)));
  return <div className="line-editor full-width">
    <div className="line-editor-head"><span>الصنف</span><span>الكمية</span><span>السعر</span><span /></div>
    {lines.map((line, index) => <div className="line-editor-row" key={index}>
      <select aria-label="الصنف" value={line.productId} onChange={e => { const p = data.products.find(x => x.id === Number(e.target.value)); update(index, { productId: e.target.value, price: String(p ? (mode === "purchase" ? p.cost : p.price) : ""), unit: p?.unit }); }} required>
        <option value="">اختر صنفاً</option>
        {data.products.filter(p => p.active).map(p => <option key={p.id} value={p.id}>{p.name} — {p.sku}</option>)}
      </select>
      <input aria-label="الكمية" type="number" min="1" step="1" value={line.quantity} onChange={e => update(index, { quantity: e.target.value })} required />
      <input aria-label="السعر" type="number" min="0.01" step="0.01" value={line.price} onChange={e => update(index, { price: e.target.value })} required />
      <button type="button" className="icon-button" aria-label="حذف السطر" disabled={lines.length === 1} onClick={() => setLines(lines.filter((_, i) => i !== index))}><Trash2 size={14} /></button>
    </div>)}
    <button type="button" className="button button-outline" onClick={() => setLines([...lines, { productId: "", quantity: "1", price: "" }])}><Plus size={14} />إضافة صنف</button>
  </div>;
}
const toItems = (lines: LineDraft[]) => lines.filter(l => l.productId).map(l => ({ productId: Number(l.productId), quantity: Number(l.quantity), price: Number(l.price), unit: l.unit || "قطعة" }));
const lineTotal = (lines: LineDraft[]) => lines.reduce((a, l) => a + Number(l.quantity || 0) * Number(l.price || 0), 0);

export function BatchForm({ payload }: { payload: ModalPayload }) {
  const { data, closeModal, perform } = useApp(); const batch = payload.batch;
  async function submit(e: React.FormEvent<HTMLFormElement>) { const v = formValues(e); const result = await perform("saveBatch", { id: batch?.id, productId: Number(v.productId), batchNumber: v.batchNumber, expiryDate: v.expiryDate || null, quantity: Number(v.quantity) }, "تم حفظ التشغيلة"); if (result) closeModal(); }
  return <Modal title={batch ? "تعديل تشغيلة" : "إضافة تشغيلة (Batch)"} subtitle="رقم التشغيلة وتاريخ الصلاحية يساعدان في البيع بنظام الأقرب انتهاءً أولاً" icon={CalendarClock} onClose={closeModal}>
    <form onSubmit={submit}><div className="form-grid">
      <Field label="الصنف *" className="full-width"><select name="productId" defaultValue={batch?.productId || payload.product?.id || ""} required><option value="">اختر صنفاً</option>{data.products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
      <Field label="رقم التشغيلة *"><input name="batchNumber" dir="ltr" defaultValue={batch?.batchNumber} required maxLength={40} /></Field>
      <Field label="تاريخ الصلاحية"><input name="expiryDate" type="date" dir="ltr" defaultValue={batch?.expiryDate || ""} /></Field>
      <Field label="الكمية (بالوحدة الأساسية) *"><input name="quantity" type="number" min="0" step="1" defaultValue={batch?.quantity ?? 0} required /></Field>
    </div><div className="modal-footer"><button type="button" className="button button-white" onClick={closeModal}>إلغاء</button><button type="submit" className="button button-primary">حفظ التشغيلة</button></div></form>
  </Modal>;
}

export function UnitForm({ payload }: { payload: ModalPayload }) {
  const { data, closeModal, perform, toast } = useApp(); const productId = payload.product?.id || 0; const product = data.products.find(p => p.id === productId);
  // اقتراح 47: حذف الوحدة مع زر تراجع في الإشعار
  async function removeUnit(unit: ProductUnit) {
    const result = await perform("deleteProductUnit", { id: unit.id });
    if (result) toast("تم حذف الوحدة", "info", { label: "تراجع", onClick: () => { perform("saveProductUnit", { productId: unit.productId, name: unit.name, factor: unit.factor, barcode: unit.barcode, price: unit.price }, "تمت استعادة الوحدة"); } });
  }
  async function submit(e: React.FormEvent<HTMLFormElement>) { const v = formValues(e); const result = await perform("saveProductUnit", { productId, name: v.name, factor: Number(v.factor), barcode: v.barcode, price: v.price ? Number(v.price) : null }, "تمت إضافة وحدة القياس"); if (result) closeModal(); }
  return <Modal title={`وحدات القياس — ${product?.name || ""}`} subtitle={`الوحدة الأساسية: ${product?.unit || "قطعة"} · مثال: كرتونة = 12 قطعة`} icon={Ruler} onClose={closeModal}>
    <form onSubmit={submit}><div className="form-grid">
      <Field label="اسم الوحدة *"><input name="name" placeholder="كرتونة / علبة / كيلو" required maxLength={30} /></Field>
      <Field label="معامل التحويل (عدد الوحدات الأساسية) *" hint="مثال: 12 قطعة في الكرتونة"><input name="factor" type="number" min="2" step="1" required /></Field>
      <Field label="باركود الوحدة"><input name="barcode" dir="ltr" maxLength={40} /></Field>
      <Field label="سعر خاص (اختياري)"><input name="price" type="number" min="0" step="0.01" /></Field>
    </div>
    {data.productUnits.filter(u => u.productId === productId).length > 0 && <ul className="unit-list">{data.productUnits.filter(u => u.productId === productId).map(u => <li key={u.id}><span>{u.name} × {u.factor}</span><span dir="ltr">{u.barcode}</span><button type="button" className="icon-button" aria-label={`حذف ${u.name}`} onClick={() => removeUnit(u)}><Trash2 size={13} /></button></li>)}</ul>}
    <div className="modal-footer"><button type="button" className="button button-white" onClick={closeModal}>إغلاق</button><button type="submit" className="button button-primary"><Ruler size={16} />إضافة الوحدة</button></div></form>
  </Modal>;
}

export function PurchaseOrderForm({ payload }: { payload: ModalPayload }) {
  const { data, closeModal, perform, pending } = useApp(); const order = payload.purchaseOrder;
  const [lines, setLines] = useState<LineDraft[]>([{ productId: "", quantity: "1", price: "" }]);
  const [supplierId, setSupplierId] = useState("");
  const supplier = data.parties.find(p => String(p.id) === supplierId);
  async function submit(e: React.FormEvent<HTMLFormElement>) { const v = formValues(e); const result = await perform("savePurchaseOrder", { supplierPartyId: supplierId ? Number(supplierId) : null, supplierName: supplier?.name || v.supplierName || "", note: v.note || "", items: toItems(lines) }, "تم إنشاء أمر الشراء"); if (result) closeModal(); }
  return <Modal wide title="أمر شراء جديد" subtitle="أنشئ أمر شراء لمورد، ثم استلمه لتتحدث المخزون تلقائياً" icon={ClipboardList} onClose={closeModal}>
    <form onSubmit={submit}><div className="form-grid">
      <Field label="المورد"><select value={supplierId} onChange={e => setSupplierId(e.target.value)}><option value="">مورد نقدي / غير مسجل</option>{data.parties.filter(p => p.type === "supplier" || p.type === "both").map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
      {!supplierId && <Field label="اسم المورد"><input name="supplierName" maxLength={120} /></Field>}
      <LineEditor lines={lines} setLines={setLines} mode="purchase" />
      <Field label="ملاحظات" className="full-width"><input name="note" maxLength={300} /></Field>
    </div>
    <div className="modal-footer"><span className="footer-hint">الإجمالي: {formatMoney(lineTotal(lines))} ج.م</span><button type="button" className="button button-white" onClick={closeModal}>إلغاء</button><button type="submit" className="button button-primary" disabled={pending}>حفظ أمر الشراء</button></div></form>
    {order && <p className="backup-note">أمر شراء #{order.number}</p>}
  </Modal>;
}

export function QuotationForm({ payload }: { payload: ModalPayload }) {
  const { data, closeModal, perform, pending } = useApp();
  const [lines, setLines] = useState<LineDraft[]>([{ productId: "", quantity: "1", price: "" }]);
  const [partyId, setPartyId] = useState("");
  async function submit(e: React.FormEvent<HTMLFormElement>) { const v = formValues(e); const result = await perform("saveQuotation", { partyId: partyId ? Number(partyId) : null, validUntil: v.validUntil || null, note: v.note || "", items: toItems(lines) }, "تم إنشاء عرض السعر"); if (result) closeModal(); }
  return <Modal wide title="عرض سعر جديد" subtitle="أرسل عرض السعر للعميل، وحوّله لفاتورة بيع عند الموافقة" icon={FileText} onClose={closeModal}>
    <form onSubmit={submit}><div className="form-grid">
      <Field label="العميل"><select value={partyId} onChange={e => setPartyId(e.target.value)}><option value="">عميل نقدي</option>{data.parties.filter(p => p.type === "customer" || p.type === "both").map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
      <Field label="صالح حتى"><input name="validUntil" type="date" dir="ltr" /></Field>
      <LineEditor lines={lines} setLines={setLines} mode="sale" />
      <Field label="ملاحظات" className="full-width"><input name="note" maxLength={300} /></Field>
    </div>
    <div className="modal-footer"><span className="footer-hint">الإجمالي: {formatMoney(lineTotal(lines))} ج.م</span><button type="button" className="button button-white" onClick={closeModal}>إلغاء</button><button type="submit" className="button button-primary" disabled={pending}>حفظ العرض</button></div></form>
  </Modal>;
}

export function ReservationForm({ payload }: { payload: ModalPayload }) {
  const { data, closeModal, perform, pending } = useApp();
  async function submit(e: React.FormEvent<HTMLFormElement>) { const v = formValues(e); const result = await perform("createReservation", { productId: Number(v.productId), partyId: v.partyId ? Number(v.partyId) : null, quantity: Number(v.quantity), expiresAt: v.expiresAt ? new Date(`${v.expiresAt}T23:59:59Z`).toISOString() : null }, "تم حجز الكمية"); if (result) closeModal(); }
  return <Modal title="حجز مخزون لعميل" subtitle="الكمية المحجوزة لا تُباع لعميل آخر حتى تنتهي أو تُلغى" icon={Bookmark} onClose={closeModal}>
    <form onSubmit={submit}><div className="form-grid">
      <Field label="الصنف *" className="full-width"><select name="productId" defaultValue={payload.product?.id || ""} required><option value="">اختر صنفاً</option>{data.products.filter(p => p.active).map(p => <option key={p.id} value={p.id}>{p.name} — متاح {p.stock}</option>)}</select></Field>
      <Field label="العميل"><select name="partyId"><option value="">بدون عميل محدد</option>{data.parties.filter(p => p.type !== "supplier").map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
      <Field label="الكمية *"><input name="quantity" type="number" min="1" step="1" defaultValue={1} required /></Field>
      <Field label="ينتهي الحجز في"><input name="expiresAt" type="date" dir="ltr" /></Field>
    </div><div className="modal-footer"><button type="button" className="button button-white" onClick={closeModal}>إلغاء</button><button type="submit" className="button button-primary" disabled={pending}>تأكيد الحجز</button></div></form>
  </Modal>;
}

export function NotificationForm({ payload }: { payload: ModalPayload }) {
  const { data, closeModal, perform, pending } = useApp();
  const [partyId, setPartyId] = useState(""); const [phone, setPhone] = useState(""); const [channel, setChannel] = useState("whatsapp");
  const party = data.parties.find(p => String(p.id) === partyId);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    const v = formValues(e); const recipient = normalizePhone(party?.phone || phone);
    const result = await perform("queueNotification", { channel, recipient, kind: "custom", message: v.message }, "تمت إضافة الرسالة إلى قائمة الإرسال");
    if (result) closeModal();
  }
  return <Modal title="رسالة واتساب / SMS" subtitle="ترسل الرسائل من قائمة الإرسال عبر مزوّد الخدمة المُعدّ في الخادم" icon={MessageSquare} onClose={closeModal}>
    <form onSubmit={submit}><div className="form-grid">
      <Field label="القناة"><select value={channel} onChange={e => setChannel(e.target.value)}><option value="whatsapp">واتساب</option><option value="sms">رسالة SMS</option></select></Field>
      <Field label="العميل / المورد"><select value={partyId} onChange={e => setPartyId(e.target.value)}><option value="">إدخال رقم يدوي</option>{data.parties.filter(p => p.phone).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
      {!partyId && <Field label="رقم الهاتف *" className="full-width"><input dir="ltr" value={phone} onChange={e => setPhone(e.target.value)} placeholder="01xxxxxxxxx" required /></Field>}
      <Field label="نص الرسالة *" className="full-width"><textarea name="message" rows={4} maxLength={1000} required /></Field>
    </div><div className="modal-footer"><button type="button" className="button button-white" onClick={closeModal}>إلغاء</button><button type="submit" className="button button-primary" disabled={pending}>إضافة للإرسال</button></div></form>
  </Modal>;
}

