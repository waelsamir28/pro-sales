"use client";
import { DeliveriesTab } from "./extras/deliveries";
import { useMemo, useState } from "react";
import { ClipboardList, Plus, PackageCheck, XCircle, ArrowRightCircle, Bookmark, CalendarClock, Ruler, MessageSquare, Send, Bell, Database, Download } from "lucide-react";
import { useApp } from "./app-context";
import { PageHeading, EmptyState, downloadCSV, money } from "./ui";
import { dateLabel } from "@/lib/types";
import { daysUntilExpiry } from "@/lib/batches";

type Tab = "orders" | "quotes" | "reservations" | "batches" | "units" | "notifications" | "delivery";
const tabs: { id: Tab; label: string }[] = [
  { id: "orders", label: "أوامر الشراء" }, { id: "quotes", label: "عروض الأسعار" }, { id: "reservations", label: "الحجوزات" },
  { id: "batches", label: "التشغيلات والصلاحية" }, { id: "units", label: "وحدات القياس" }, { id: "notifications", label: "واتساب / SMS" }, { id: "delivery", label: "التوصيل" },
];
const statusLabel: Record<string, string> = { draft: "مسودة", received: "مستلم", cancelled: "ملغى", sent: "مُرسل", converted: "تم تحويله لفاتورة", active: "نشط", released: "أُلغي", fulfilled: "تم تنفيذه", expired: "منتهٍ", queued: "في الانتظار", failed: "فشل", skipped: "متخطى" };

export default function OrdersWorkspace() {
  const { data, navigate, openModal, perform, pending } = useApp();
  const [tab, setTab] = useState<Tab>("orders");
  const productName = (id: number) => data.products.find(p => p.id === id)?.name || "—";
  const counts: Record<Tab, number> = { delivery: 0, orders: data.purchaseOrders.filter(o => o.status === "draft").length, quotes: data.quotations.filter(q => q.status === "draft").length, reservations: data.reservations.filter(r => r.status === "active").length, batches: data.batches.filter(b => b.quantity > 0).length, units: data.productUnits.length, notifications: data.notifications.filter(n => n.status === "queued" || n.status === "failed").length };

  return <main className="management-page orders-page screen-enter">
    <PageHeading title="أوامر الشراء والعروض" description="أوامر شراء، عروض أسعار، حجوزات، وصلاحية التشغيلات — في مكان واحد" icon={ClipboardList} onHome={() => navigate("home")}>
      {tab === "orders" && <button className="button button-primary" onClick={() => openModal("purchaseOrder")}><Plus size={16} />أمر شراء جديد</button>}
      {tab === "quotes" && <button className="button button-primary" onClick={() => openModal("quotation")}><Plus size={16} />عرض سعر جديد</button>}
      {tab === "reservations" && <button className="button button-primary" onClick={() => openModal("reservation")}><Plus size={16} />حجز جديد</button>}
      {tab === "batches" && <button className="button button-primary" onClick={() => openModal("batch")}><Plus size={16} />تشغيلة جديدة</button>}
      {tab === "notifications" && <><button className="button button-white" disabled={pending} onClick={() => perform("processNotifications", { limit: 100 }, "تم تشغيل قائمة الإرسال")}><Send size={16} />إرسال المعلّق</button><button className="button button-primary" onClick={() => openModal("notifications")}><MessageSquare size={16} />رسالة جديدة</button></>}
    </PageHeading>

    <nav className="orders-tabs" role="tablist">{tabs.map(t => <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? "active" : ""} onClick={() => setTab(t.id)}>{t.label}{counts[t.id] > 0 && <b>{counts[t.id]}</b>}</button>)}</nav>

    {tab === "orders" && <section className="panel orders-panel">
      {data.purchaseOrders.length === 0 ? <EmptyState icon={ClipboardList} title="لا توجد أوامر شراء" description="أنشئ أمر شراء لمورد، ثم استلمه لتُضاف الكميات للمخزون تلقائياً" /> :
      <div className="table-wrap"><table className="data-table"><thead><tr><th>الرقم</th><th>المورد</th><th>التاريخ</th><th>الإجمالي</th><th>الحالة</th><th>إجراءات</th></tr></thead><tbody>
        {data.purchaseOrders.map(order => <tr key={order.id}><td>#{order.number}</td><td>{order.supplierName}</td><td>{dateLabel(order.createdAt)}</td><td>{money(order.total)}</td><td><span className={`status-pill status-${order.status}`}>{statusLabel[order.status] || order.status}</span></td><td className="row-actions">
          {order.status === "draft" && <><button className="button button-primary button-small" disabled={pending} onClick={() => perform("receivePurchaseOrder", { id: order.id }, "تم استلام الطلب وتحديث المخزون")}><PackageCheck size={14} />استلام</button><button className="button button-white button-small" disabled={pending} onClick={() => perform("cancelPurchaseOrder", { id: order.id }, "تم إلغاء أمر الشراء")}><XCircle size={14} />إلغاء</button></>}
        </td></tr>)}
      </tbody></table></div>}
    </section>}

    {tab === "quotes" && <section className="panel orders-panel">
      {data.quotations.length === 0 ? <EmptyState icon={ClipboardList} title="لا توجد عروض أسعار" description="أنشئ عرض سعر للعميل وحوّله إلى فاتورة بيع عند الموافقة" /> :
      <div className="table-wrap"><table className="data-table"><thead><tr><th>الرقم</th><th>العميل</th><th>التاريخ</th><th>صالح حتى</th><th>الإجمالي</th><th>الحالة</th><th>إجراءات</th></tr></thead><tbody>
        {data.quotations.map(q => <tr key={q.id}><td>#{q.number}</td><td>{q.partyName}</td><td>{dateLabel(q.createdAt)}</td><td>{q.validUntil || "—"}</td><td>{money(q.total)}</td><td><span className={`status-pill status-${q.status}`}>{statusLabel[q.status] || q.status}</span></td><td className="row-actions">
          {q.status === "draft" && <><button className="button button-primary button-small" disabled={pending} onClick={() => perform("convertQuotation", { id: q.id }, "تم تحويل عرض السعر إلى فاتورة بيع")}><ArrowRightCircle size={14} />تحويل لفاتورة</button><button className="button button-white button-small" disabled={pending} onClick={() => perform("cancelQuotation", { id: q.id }, "تم إلغاء عرض السعر")}><XCircle size={14} />إلغاء</button></>}
        </td></tr>)}
      </tbody></table></div>}
    </section>}

    {tab === "reservations" && <section className="panel orders-panel">
      {data.reservations.length === 0 ? <EmptyState icon={Bookmark} title="لا توجد حجوزات" description="احجز كمية من صنف لعميل ليُباع له لاحقاً" /> :
      <div className="table-wrap"><table className="data-table"><thead><tr><th>الصنف</th><th>العميل</th><th>الكمية</th><th>تاريخ الحجز</th><th>ينتهي</th><th>الحالة</th><th>إجراءات</th></tr></thead><tbody>
        {data.reservations.map(r => <tr key={r.id}><td>{productName(r.productId)}</td><td>{r.partyName}</td><td>{r.quantity}</td><td>{dateLabel(r.createdAt)}</td><td>{r.expiresAt ? dateLabel(r.expiresAt) : "—"}</td><td><span className={`status-pill status-${r.status}`}>{statusLabel[r.status] || r.status}</span></td><td className="row-actions">
          {r.status === "active" && <><button className="button button-primary button-small" disabled={pending} onClick={() => perform("fulfillReservation", { id: r.id }, "تم تنفيذ الحجز")}><PackageCheck size={14} />تنفيذ</button><button className="button button-white button-small" disabled={pending} onClick={() => perform("releaseReservation", { id: r.id }, "تم إلغاء الحجز وتحرير الكمية")}><XCircle size={14} />إلغاء</button></>}
        </td></tr>)}
      </tbody></table></div>}
    </section>}

    {tab === "batches" && <BatchesTab />}{tab === "delivery" && <DeliveriesTab />}

    {tab === "units" && <section className="panel orders-panel">
      <p className="backup-note">عرّف وحدات أكبر (كرتونة، علبة...) مع معامل التحويل للوحدة الأساسية. المخزون يُخزَّن دائماً بالوحدة الأساسية.</p>
      <div className="table-wrap"><table className="data-table"><thead><tr><th>الصنف</th><th>الوحدة الأساسية</th><th>وحدات إضافية</th><th>إجراءات</th></tr></thead><tbody>
        {data.products.filter(p => p.active).map(p => { const units = data.productUnits.filter(u => u.productId === p.id); return <tr key={p.id}><td>{p.name}</td><td>{p.unit}</td><td>{units.length ? units.map(u => `${u.name} ×${u.factor}`).join(" · ") : "—"}</td><td className="row-actions"><button className="button button-white button-small" onClick={() => openModal("unit", { product: p })}><Ruler size={14} />إدارة الوحدات</button></td></tr>; })}
      </tbody></table></div>
    </section>}

    {tab === "notifications" && <section className="panel orders-panel">
      <p className="backup-note">التذكيرات التلقائية للأقساط ونقص المخزون والصلاحية تُضاف هنا تلقائياً عبر المهام المجدولة. الرسائل تُرسل فقط عند ضبط مزوّد واتساب/SMS في الخادم.</p>
      {data.notifications.length === 0 ? <EmptyState icon={Bell} title="لا توجد رسائل" description="ستظهر هنا كل الرسائل المُجدولة والمُرسلة" /> :
      <div className="table-wrap"><table className="data-table"><thead><tr><th>التاريخ</th><th>القناة</th><th>المستلم</th><th>الرسالة</th><th>الحالة</th></tr></thead><tbody>
        {data.notifications.slice(0, 200).map(n => <tr key={n.id}><td>{dateLabel(n.createdAt)}</td><td>{n.channel === "sms" ? "SMS" : "واتساب"}</td><td dir="ltr">{n.recipient}</td><td className="notif-message">{n.message}{n.error && <small className="form-error">{n.error}</small>}</td><td><span className={`status-pill status-${n.status}`}>{statusLabel[n.status] || n.status}</span></td></tr>)}
      </tbody></table></div>}
      {data.backupRuns.length > 0 && <div className="backup-history"><h3><Database size={15} /> آخر النسخ الاحتياطية</h3><ul>{data.backupRuns.slice(0, 5).map(b => <li key={b.id}>{dateLabel(b.createdAt)} · {b.status === "success" ? "ناجحة" : "فاشلة"} · {(b.sizeBytes / 1024).toFixed(1)} KB {b.encrypted && "· مشفّرة"} {b.error && <small className="form-error">{b.error}</small>}</li>)}</ul></div>}
    </section>}
  </main>;
}

function BatchesTab() {
  const { data, perform, pending, openModal, toast } = useApp();
  const [days, setDays] = useState(90);
  // اقتراح 47: حذف التشغيلة مع زر تراجع يعيدها بنفس البيانات
  async function removeBatch(r: { id: number; productId: number; batchNumber: string; expiryDate: string | null; quantity: number }) {
    const result = await perform("deleteBatch", { id: r.id });
    if (result) toast("تم حذف التشغيلة", "info", { label: "تراجع", onClick: () => { perform("saveBatch", { productId: r.productId, batchNumber: r.batchNumber, expiryDate: r.expiryDate, quantity: r.quantity }, "تمت استعادة التشغيلة"); } });
  }
  const rows = useMemo(() => data.batches.filter(b => b.quantity > 0).map(b => ({ ...b, daysLeft: daysUntilExpiry(b.expiryDate) })).filter(b => b.daysLeft === null || b.daysLeft <= days).sort((a, b) => (a.daysLeft ?? 99999) - (b.daysLeft ?? 99999)), [data.batches, days]);
  const productName = (id: number) => data.products.find(p => p.id === id)?.name || "—";
  return <section className="panel orders-panel">
    <div className="expiry-filter"><span>عرض التشغيلات التي تنتهي خلال:</span>{[30, 90, 180].map(d => <button key={d} className={days === d ? "active" : ""} onClick={() => setDays(d)}>{d} يوم</button>)}<button className="button button-white button-small" onClick={() => downloadCSV("التشغيلات", ["الصنف", "رقم التشغيلة", "الكمية", "الصلاحية", "أيام متبقية"], rows.map(r => [productName(r.productId), r.batchNumber, r.quantity, r.expiryDate || "", r.daysLeft ?? ""]))}><Download size={14} />CSV</button></div>
    {rows.length === 0 ? <EmptyState icon={CalendarClock} title="لا توجد تشغيلات قريبة الانتهاء" description="كل التشغيلات بعيدة عن تاريخ الصلاحية" /> :
    <div className="table-wrap"><table className="data-table"><thead><tr><th>الصنف</th><th>رقم التشغيلة</th><th>الكمية</th><th>الصلاحية</th><th>المتبقي</th><th>إجراءات</th></tr></thead><tbody>
      {rows.map(r => <tr key={r.id} className={r.daysLeft !== null && r.daysLeft <= 30 ? "expiry-danger" : ""}><td>{productName(r.productId)}</td><td dir="ltr">{r.batchNumber}</td><td>{r.quantity}</td><td dir="ltr">{r.expiryDate || "—"}</td><td>{r.daysLeft === null ? "—" : r.daysLeft < 0 ? "منتهية" : `${r.daysLeft} يوم`}</td><td className="row-actions"><button className="button button-white button-small" onClick={() => openModal("batch", { batch: r })}>تعديل</button><button className="button button-white button-small" disabled={pending} onClick={() => removeBatch(r)}>حذف</button></td></tr>)}
    </tbody></table></div>}
  </section>;
}
