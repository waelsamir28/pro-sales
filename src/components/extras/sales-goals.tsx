"use client";
import { useApp } from "../app-context";
import { formatMoney } from "@/lib/types";
import { todayText } from "./shared";

const dayOf = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(new Date(iso));

// أهداف المبيعات اليومية والشهرية مع شريط تقدم (تظهر بعد تحديد الهدف من الإعدادات)
export function SalesGoals() {
  const { data } = useApp();
  if (!data) return null;
  const daily = data.settings.salesGoalDaily || 0;
  const monthly = data.settings.salesGoalMonthly || 0;
  if (!daily && !monthly) return null;
  const today = todayText(); const month = today.slice(0, 7);
  const sales = data.invoices.filter(i => i.type === "sale");
  const todaySales = sales.filter(i => dayOf(i.createdAt) === today).reduce((sum, i) => sum + i.total, 0);
  const monthSales = sales.filter(i => dayOf(i.createdAt).startsWith(month)).reduce((sum, i) => sum + i.total, 0);
  const goals = [{ label: "هدف اليوم", goal: daily, value: todaySales }, { label: "هدف الشهر", goal: monthly, value: monthSales }].filter(g => g.goal > 0);
  return <section className="sales-goals" aria-label="أهداف المبيعات">
    {goals.map(g => { const pct = Math.min(100, Math.round(g.value / g.goal * 100)); return <div key={g.label} className="goal-card">
      <div className="goal-head"><span>{g.label}</span><strong dir="ltr">{pct}%</strong></div>
      <div className="goal-bar"><span style={{ width: `${pct}%` }}/></div>
      <small>{formatMoney(g.value)} من {formatMoney(g.goal)} ج.م{pct >= 100 ? " · تم تحقيق الهدف 🎉" : ""}</small>
    </div>; })}
  </section>;
}
