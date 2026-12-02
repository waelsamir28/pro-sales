"use client";
import { Clock3, LogIn, LogOut } from "lucide-react";
import { useApp } from "../app-context";
import { useExtra, type ExtrasData } from "./shared";

// تسجيل الحضور والانصراف للمستخدم الحالي من الرئيسية
export function AttendanceCard() {
  const { data, perform } = useApp();
  const extras = useExtra<ExtrasData>("extras");
  const mine = (extras.data?.attendance || []).filter(row => row.userName === data.currentUser.name);
  const open = mine.find(row => !row.checkOut);
  const fmt = (iso: string) => new Date(iso).toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Cairo" });
  async function toggle() {
    const ok = await perform(open ? "checkOut" : "checkIn", {}, open ? "تم تسجيل الانصراف" : "تم تسجيل الحضور. نتمنى لك يوماً موفقاً");
    if (ok) extras.reload();
  }
  return <section className="attendance-card" aria-label="الحضور والانصراف">
    <span className="attendance-icon"><Clock3 size={20}/></span>
    <div>
      <strong>{open ? `حاضر منذ ${fmt(open.checkIn)}` : "لم تسجّل حضورك بعد"}</strong>
      <small>{mine[0] && !open ? `آخر انصراف: ${mine[0].checkOut ? fmt(mine[0].checkOut) : "—"}` : "سجّل الحضور عند بدء يومك والانصراف عند الخروج"}</small>
    </div>
    <button className={`button ${open ? "button-white" : "button-primary"}`} onClick={toggle} disabled={extras.data === null && !extras.error}>
      {open ? <><LogOut size={16}/>تسجيل الانصراف</> : <><LogIn size={16}/>تسجيل الحضور</>}
    </button>
  </section>;
}
