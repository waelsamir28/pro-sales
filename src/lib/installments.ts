// اقتراح 5/10: توليد جدول الأقساط — منطق نقي قابل للاختبار (مستخرج من الـ API)
export interface InstallmentRow { amount: number; dueDate: string }

const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

export function generateSchedule(remaining: number, months: number, startDate: string): InstallmentRow[] {
  if (!Number.isInteger(months) || months < 1 || months > 60) throw new Error("عدد الشهور يجب أن يكون بين 1 و 60");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) throw new Error("تاريخ الاستحقاق غير صحيح");
  const total = round2(remaining);
  if (total <= 0) throw new Error("المبلغ المتبقي يجب أن يكون موجبًا");
  const amount = Math.floor(Math.round(total * 100) / months) / 100;
  if (amount < 0.01) throw new Error("قيمة القسط أقل من قرش واحد. قلّل عدد الشهور");
  const start = new Date(startDate);
  if (!Number.isFinite(start.getTime())) throw new Error("تاريخ غير صحيح");
  const rows: InstallmentRow[] = [];
  for (let i = 0; i < months; i++) {
    const date = new Date(start);
    const day = date.getUTCDate();
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() + i);
    const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
    date.setUTCDate(Math.min(day, last));
    rows.push({ amount: i === months - 1 ? round2(total - amount * (months - 1)) : amount, dueDate: date.toISOString().slice(0, 10) });
  }
  return rows;
}
