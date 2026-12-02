"use client";
import { useState } from "react";
import { Truck } from "lucide-react";
import { useApp } from "../app-context";
import { formatMoney, dateLabel } from "@/lib/types";
import { EmptyState } from "../ui";
import { useExtra, type ExtrasData } from "./shared";

const STATUS: Record<string, string> = { new: "جديد", preparing: "جاري التجهيز", out: "في الطريق", delivered: "تم التسليم" };

// تتبع التوصيل: حالة كل فاتورة توصيل، وتغييرها من هنا
export function DeliveriesTab() {
  const { perform } = useApp();
  const extras = useExtra<ExtrasData>("extras");
  const [filter, setFilter] = useState("active");
  const rows = (extras.data?.deliveries || []).filter(d => filter === "all" || (filter === "active" ? d.status !== "delivered" : d.status === "delivered"));
  async function update(row: ExtrasData["deliveries"][number], status: string) {
    if (await perform("setDelivery", { invoiceId: row.invoiceId, status, address: row.address, driverName: row.driverName }, "تم تحديث حالة التوصيل")) extras.reload();
  }
  return <section className="panel orders-panel delivery-panel">
    <div className="panel-heading"><div><h3><Truck size={17}/> تتبع التوصيل</h3><p>الفواتير التي اختير لها التوصيل عند البيع</p></div>
      <select aria-label="عرض التوصيلات" value={filter} onChange={e => setFilter(e.target.value)}><option value="active">الجارية</option><option value="delivered">المسلّمة</option><option value="all">الكل</option></select></div>
    {rows.length ? <table className="data-table compact-table"><thead><tr><th>الفاتورة</th><th>العميل</th><th>العنوان</th><th>السائق</th><th>الإجمالي</th><th>الحالة</th></tr></thead><tbody>
      {rows.map(row => <tr key={row.id}><td dir="ltr">#{row.invoiceNumber}</td><td>{row.partyName}</td><td>{row.address || "—"}</td><td>{row.driverName || "—"}</td><td>{formatMoney(row.total)}</td>
        <td><select aria-label={`حالة التوصيل #${row.invoiceNumber}`} value={row.status} onChange={e => update(row, e.target.value)}>{Object.entries(STATUS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select><small className="cell-subtext">{dateLabel(row.updatedAt)}</small></td></tr>)}
    </tbody></table> : <EmptyState icon={Truck} title="لا توجد توصيلات" description="فعّل خيار التوصيل من شاشة البيع ليظهر هنا"/>}
  </section>;
}
