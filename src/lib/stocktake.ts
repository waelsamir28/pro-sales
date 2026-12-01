// اقتراح 27: جلسة جرد بالماسح — منطق خالص يُستخدم في الواجهة وفي الخادم
export interface ScanTarget { productId: number; factor: number }
export interface StockRow { id: number; name: string; sku: string; stock: number }
export interface StocktakeDiff { productId: number; name: string; sku: string; expected: number; counted: number; diff: number }

export const MAX_SESSION_LINES = 500;

/** يضيف مسحة واحدة للعدّاد. الباركود قد يكون للصنف (factor=1) أو لوحدة كبيرة (كرتونة = 12 قطعة). */
export function applyScan(counts: Record<number, number>, code: string, lookup: Map<string, ScanTarget>): { counts: Record<number, number>; matched: boolean } {
  const value = code.trim();
  const target = lookup.get(value);
  if (!target) return { counts, matched: false };
  const current = counts[target.productId] || 0;
  return { counts: { ...counts, [target.productId]: current + target.factor }, matched: true };
}

/** يحسب الفروق لكل صنف تم عدّه فقط. الأكبر فرقاً أولاً. */
export function buildDiffs(products: StockRow[], counts: Record<number, number>): StocktakeDiff[] {
  return products
    .filter(p => Object.prototype.hasOwnProperty.call(counts, p.id))
    .map(p => ({ productId: p.id, name: p.name, sku: p.sku, expected: p.stock, counted: counts[p.id], diff: counts[p.id] - p.stock }))
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff) || a.name.localeCompare(b.name, "ar"));
}

export interface CountLine { productId: number; counted: number }

/** يتحقق من بيانات الجلسة القادمة من العميل قبل تطبيقها على قاعدة البيانات. */
export function normalizeCountLines(input: unknown): { lines: CountLine[] } | { error: string } {
  if (!Array.isArray(input) || input.length === 0) return { error: "لا توجد أصناف في جلسة الجرد" };
  if (input.length > MAX_SESSION_LINES) return { error: `الحد الأقصى ${MAX_SESSION_LINES} صنفاً في الجلسة الواحدة` };
  const seen = new Set<number>();
  const lines: CountLine[] = [];
  for (const raw of input as Array<{ productId?: unknown; counted?: unknown }>) {
    const productId = Number(raw?.productId);
    const counted = Number(raw?.counted);
    if (!Number.isInteger(productId) || productId < 1) return { error: "معرّف صنف غير صحيح في الجلسة" };
    if (!Number.isInteger(counted) || counted < 0 || counted > 1e9) return { error: "الكمية المعدودة يجب أن تكون عددًا صحيحًا موجبًا أو صفرًا" };
    if (seen.has(productId)) return { error: "الصنف مكرر في الجلسة" };
    seen.add(productId);
    lines.push({ productId, counted });
  }
  return { lines };
}
