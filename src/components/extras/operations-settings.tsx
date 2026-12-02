"use client";
import { useState } from "react";
import { Target, Lock, ShieldAlert, MessageCircle, GraduationCap, Plus, Undo2, Crown } from "lucide-react";
import type { Settings, AppData } from "@/lib/types";

type Setter = <K extends keyof Settings>(key: K, value: Settings[K]) => void;

// بطاقة الإعدادات الجديدة: أهداف، ميزانيات، قفل الشاشة، غرامة التأخير، كشوف واتساب، وضع التدريب
export function OperationsSettings({ draft, set, data }: { draft: Settings; set: Setter; data: AppData }) {
  const budgets = draft.expenseBudgets || {};
  const [newCategory, setNewCategory] = useState("");
  const known = [...new Set([...data.cashEntries.filter(e => e.type === "out" && e.category).map(e => e.category), ...Object.keys(budgets)])];
  const num = (value: string, min: number, max: number) => Math.min(max, Math.max(min, Number(value) || 0));
  function setBudget(category: string, value: number) { set("expenseBudgets", { ...budgets, [category]: Math.max(0, value) }); }
  function addCategory() { const name = newCategory.trim(); if (!name) return; if (!(name in budgets)) setBudget(name, 0); setNewCategory(""); }
  return <section className="panel settings-card operations-settings">
    <div className="settings-card-heading"><span><Target size={21}/></span><div><h2>الأهداف والميزانيات والتحكم</h2><p>أهداف المبيعات، ميزانية كل تصنيف مصروف، وقفل الشاشة عند الخمول</p></div></div>
    <div className="ops-fields">
      <label className="field"><span>هدف المبيعات اليومي (ج.م)</span><input type="number" min={0} value={draft.salesGoalDaily || 0} onChange={e => set("salesGoalDaily", Math.max(0, Number(e.target.value) || 0))}/></label>
      <label className="field"><span>هدف المبيعات الشهري (ج.م)</span><input type="number" min={0} value={draft.salesGoalMonthly || 0} onChange={e => set("salesGoalMonthly", Math.max(0, Number(e.target.value) || 0))}/></label>
      <label className="field"><span><Lock size={13}/> قفل الشاشة بعد خمول (دقيقة، 0 = بدون قفل)</span><input type="number" min={0} max={120} value={draft.lockMinutes || 0} onChange={e => set("lockMinutes", num(e.target.value, 0, 120))}/></label>
      <label className="field"><span><ShieldAlert size={13}/> غرامة تأخير القسط (% شهرياً، 0–20)</span><input type="number" min={0} max={20} step={0.5} value={draft.lateFeePercent || 0} onChange={e => set("lateFeePercent", num(e.target.value, 0, 20))}/></label>
      <label className="field"><span><Undo2 size={13}/> مدة الإرجاع بالأيام (0 = بدون حد، وبعدها يلزم موافقة مدير)</span><input type="number" min={0} max={365} value={draft.returnDays ?? 14} onChange={e => set("returnDays", num(e.target.value, 0, 365))}/></label>
      <label className="field"><span><Crown size={13}/> حد VIP: صافي مشتريات العميل في آخر سنة (ج.م، 0 = بدون VIP)</span><input type="number" min={0} value={draft.vipThreshold ?? 0} onChange={e => set("vipThreshold", Math.max(0, Number(e.target.value) || 0))}/></label>
      <label className="field"><span>يعتبر العميل متوقفاً بعد (يوم بدون شراء)</span><input type="number" min={1} max={730} value={draft.customerInactiveDays ?? 90} onChange={e => set("customerInactiveDays", num(e.target.value, 1, 730))}/></label>
      <label className="field"><span><MessageCircle size={13}/> يوم إرسال كشف الحساب الشهري عبر واتساب (0 = إيقاف)</span><input type="number" min={0} max={28} value={draft.statementDay || 0} onChange={e => set("statementDay", num(e.target.value, 0, 28))}/></label>
    </div>
    <div className="budget-editor">
      <h3>ميزانية المصروفات الشهرية لكل تصنيف (ج.م)</h3>
      {known.length === 0 && <p className="muted-note">لا توجد تصنيفات مصروفات بعد. أضف تصنيفاً من الحقل بالأسفل.</p>}
      {known.map(category => <label key={category} className="budget-row"><span>{category}</span><input type="number" min={0} aria-label={`ميزانية ${category}`} value={budgets[category] || 0} onChange={e => setBudget(category, Number(e.target.value) || 0)}/></label>)}
      <div className="budget-add"><input placeholder="تصنيف جديد، مثل: كهرباء" value={newCategory} maxLength={60} onChange={e => setNewCategory(e.target.value)} aria-label="اسم تصنيف جديد"/><button type="button" className="button button-white button-small" onClick={addCategory}><Plus size={14}/>إضافة تصنيف</button></div>
    </div>
    <label className="toggle-row training-toggle"><div><strong><GraduationCap size={14}/> وضع التدريب</strong><small>لتجربة البرنامج مع الموظفين: الفواتير والمدفوعات لا تُحفظ فعلياً</small></div><input type="checkbox" checked={!!draft.trainingMode} onChange={e => set("trainingMode", e.target.checked)}/><span className="switch-track"/></label>
  </section>;
}
