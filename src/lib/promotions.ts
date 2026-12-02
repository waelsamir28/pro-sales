// منطق العروض: مصدر واحد للحساب يستخدمه المتصفح للعرض، والخادم للحفظ (الخادم هو المرجع)
import { round } from "@/lib/types";

export interface PromotionRule { id: number; name: string; productId: number; kind: string; buyQty: number; freeQty: number; bundlePrice: number; active: boolean }
export interface PricedLine { total: number; label: string }

// إجمالي سطر واحد بعد تطبيق العرض. يعيد null إذا لا يوجد توفير
export function promoLineTotal(rule: PromotionRule, quantity: number, price: number): number | null {
  const full = round(quantity * price);
  if (rule.kind === "bundle") {
    const groups = Math.floor(quantity / rule.buyQty);
    if (!groups) return null;
    const total = round(groups * rule.bundlePrice + (quantity - groups * rule.buyQty) * price);
    return total < full ? total : null;
  }
  // اشترِ X واحصل على Y مجاناً: الكمية كاملة تخرج من المخزون، والمجاني لا يُحسب في الإجمالي
  const groups = Math.floor(quantity / (rule.buyQty + rule.freeQty));
  if (!groups) return null;
  return round((quantity - groups * rule.freeQty) * price);
}

// العرض الفعّال للصنف: أول عرض مفعّل (بنفس ترتيب الخادم حسب المعرّف)
export function activeRule(rules: PromotionRule[], productId: number): PromotionRule | undefined {
  return rules.find(r => r.active && r.productId === productId);
}

export function priceLines(cart: { productId: number; quantity: number; price: number; unitFactor?: number }[], rules: PromotionRule[]): Map<number, PricedLine> {
  const result = new Map<number, PricedLine>();
  for (const line of cart) {
    // العروض على القطعة فقط (مثل الخادم)
    if (line.unitFactor && line.unitFactor !== 1) continue;
    const rule = activeRule(rules, line.productId);
    if (!rule) continue;
    const total = promoLineTotal(rule, line.quantity, line.price);
    if (total === null) continue;
    const label = rule.kind === "bundle" ? `${rule.name}: ${rule.buyQty} بسعر ${rule.bundlePrice}` : `${rule.name}: اشترِ ${rule.buyQty} واحصل على ${rule.freeQty} مجاناً`;
    result.set(line.productId, { total, label });
  }
  return result;
}
