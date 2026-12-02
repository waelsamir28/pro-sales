// قواعد نقية (بدون قاعدة بيانات) لتصنيف العملاء، ومدة المرتجع، واستحقاقات الموردين
export const DAY_MS = 86400000;

export type CustomerSegment = "vip" | "regular" | "inactive";

// يُصنَّف العميل: متوقف إذا لم يشترِ منذ مدة طويلة، وVIP إذا تجاوز صافي مشترياته السنوية الحد، وإلا عادي. بدون أي بيع = بلا تصنيف
export function classifyCustomer(input: { yearNet: number; lastSale: Date | null }, cfg: { vipThreshold: number; inactiveDays: number }, now: Date): CustomerSegment | null {
  if (!input.lastSale) return null;
  const inactiveDays = cfg.inactiveDays > 0 ? cfg.inactiveDays : 90;
  if (now.getTime() - input.lastSale.getTime() > inactiveDays * DAY_MS) return "inactive";
  if (cfg.vipThreshold > 0 && input.yearNet >= cfg.vipThreshold) return "vip";
  return "regular";
}

// مدة الإرجاع: 0 أو أقل = بدون حد، وإلا لازم المرتجع يكون خلال عدد الأيام من تاريخ البيع
export function returnWithinPolicy(soldAt: Date, returnDays: number, now: Date): boolean {
  if (!(returnDays > 0)) return true;
  return now.getTime() - soldAt.getTime() <= returnDays * DAY_MS;
}

export function ageInDays(soldAt: Date, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - soldAt.getTime()) / DAY_MS));
}

// استحقاق المورد يظهر إذا كان تاريخه (YYYY-MM-DD) قبل نهاية الأفق أو عنده
export function isDueBy(dueDate: string, horizonKey: string): boolean {
  return !!dueDate && dueDate <= horizonKey;
}
