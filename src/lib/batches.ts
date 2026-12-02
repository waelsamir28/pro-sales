// اقتراح 9: تخصيص التشغيلات بأسلوب FEFO (الأقرب لانتهاء الصلاحية أولًا)
export interface BatchLike { id: number; batchNumber: string; expiryDate: string | null; quantity: number }
export interface Allocation { batchId: number; batchNumber: string; quantity: number }

export function allocateFEFO(batches: BatchLike[], needed: number): Allocation[] {
  if (!Number.isInteger(needed) || needed < 0) throw new Error("الكمية المطلوبة غير صحيحة");
  const sorted = [...batches]
    .filter(b => b.quantity > 0)
    .sort((a, b) => {
      const ea = a.expiryDate || "9999-12-31";
      const eb = b.expiryDate || "9999-12-31";
      if (ea !== eb) return ea < eb ? -1 : 1;
      return a.id - b.id;
    });
  const result: Allocation[] = [];
  let remaining = needed;
  for (const batch of sorted) {
    if (remaining <= 0) break;
    const take = Math.min(batch.quantity, remaining);
    if (take > 0) { result.push({ batchId: batch.id, batchNumber: batch.batchNumber, quantity: take }); remaining -= take; }
  }
  if (remaining > 0) throw new Error(`الكمية غير كافية في التشغيلات (المتبقي ${remaining})`);
  return result;
}

export function daysUntilExpiry(expiryDate: string | null, today = new Date()): number | null {
  if (!expiryDate) return null;
  const expiry = new Date(`${expiryDate}T00:00:00Z`);
  if (!Number.isFinite(expiry.getTime())) return null;
  const start = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()));
  return Math.round((expiry.getTime() - start.getTime()) / 86400000);
}

export function isExpiringSoon(expiryDate: string | null, withinDays = 90, today = new Date()): boolean {
  const days = daysUntilExpiry(expiryDate, today);
  return days !== null && days >= 0 && days <= withinDays;
}
