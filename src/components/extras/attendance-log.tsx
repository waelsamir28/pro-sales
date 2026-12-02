"use client";
import { Clock3 } from "lucide-react";
import { useExtra, type ExtrasData } from "./shared";
import { EmptyState } from "../ui";

// سجل الحضور والانصراف (يظهر في شاشة المستخدمين؛ المدير والمحاسب يرون الكل، والباقون صفوفهم فقط)
export function AttendanceLog() {
  const extras = useExtra<ExtrasData>("extras");
  const rows = extras.data?.attendance || [];
  const fmt = (iso: string) => new Date(iso).toLocaleString("ar-EG", { dateStyle: "short", timeStyle: "short", timeZone: "Africa/Cairo" });
  const hours = (a: string, b: string | null) => b ? `${Math.max(0, (new Date(b).getTime() - new Date(a).getTime()) / 3600000).toFixed(1)} ساعة` : "لم ينصرف بعد";
  return <section className="panel extras-panel attendance-log">
    <div className="panel-heading"><div><h3><Clock3 size={17}/> سجل الحضور والانصراف</h3><p>آخر 300 تسجيل</p></div></div>
    {rows.length ? <table className="data-table compact-table"><thead><tr><th>المستخدم</th><th>الحضور</th><th>الانصراف</th><th>المدة</th></tr></thead><tbody>
      {rows.map(row => <tr key={row.id}><td>{row.userName}</td><td dir="ltr">{fmt(row.checkIn)}</td><td dir="ltr">{row.checkOut ? fmt(row.checkOut) : "—"}</td><td>{hours(row.checkIn, row.checkOut)}</td></tr>)}
    </tbody></table> : <EmptyState icon={Clock3} title="لا يوجد تسجيل حضور بعد" description="يسجّل كل مستخدم حضوره من الرئيسية"/>}
  </section>;
}
