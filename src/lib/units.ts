// اقتراح 8: تحويل الوحدات — المخزون يُخزن دائمًا بالوحدة الأساسية (factor = 1)
export interface UnitDef { id?: number; name: string; factor: number; barcode?: string; price?: number | null }

export function toBaseQuantity(quantity: number, factor: number): number {
  if (!Number.isFinite(quantity) || quantity <= 0) throw new Error("الكمية يجب أن تكون موجبة");
  if (!Number.isInteger(factor) || factor < 1) throw new Error("معامل التحويل يجب أن يكون عددًا صحيحًا أكبر من صفر");
  return Math.round(quantity * factor);
}

export function fromBaseQuantity(baseQuantity: number, factor: number): number {
  if (!Number.isInteger(factor) || factor < 1) throw new Error("معامل التحويل غير صحيح");
  return baseQuantity / factor;
}

export function validateUnit(name: string, factor: number, existing: UnitDef[], selfId?: number): string | null {
  if (!name.trim()) return "اسم الوحدة مطلوب";
  if (!Number.isInteger(factor) || factor < 1 || factor > 100000) return "معامل التحويل يجب أن يكون عددًا صحيحًا بين 1 و 100000";
  if (existing.some(u => (u.id === undefined || u.id !== selfId) && u.name.trim() === name.trim())) return "اسم الوحدة مستخدم بالفعل لهذا الصنف";
  if (existing.some(u => (u.id === undefined || u.id !== selfId) && u.factor === factor)) return "معامل التحويل مستخدم بالفعل لوحدة أخرى لهذا الصنف";
  return null;
}

export function resolveUnitPrice(basePrice: number, unitPrice: number | null | undefined): number {
  return unitPrice != null && unitPrice > 0 ? unitPrice : basePrice;
}
