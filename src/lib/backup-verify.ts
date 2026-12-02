// اقتراح 35: التحقق من سلامة النسخة الاحتياطية (بنية، مراجع، أعداد)
export const BACKUP_ARRAYS = ["products", "parties", "invoices", "invoiceItems", "ledger", "installments", "cashEntries", "stockMoves", "shifts", "productUnits", "batches", "purchaseOrders", "purchaseOrderItems", "quotations", "quotationItems", "reservations"] as const;

type Row = Record<string, unknown>;

export function verifyBackupShape(data: unknown): string[] {
  const problems: string[] = [];
  const backup = data as Record<string, unknown>;
  if (!backup || backup.version !== "CASHYOU-1") { problems.push("إصدار النسخة غير معروف"); return problems; }
  for (const key of BACKUP_ARRAYS) if (!Array.isArray(backup[key])) problems.push(`الجدول ${key} مفقود`);
  if (problems.length) return problems;
  const ids = (key: string) => new Set((backup[key] as Row[]).map(r => r.id));
  const productIds = ids("products"); const invoiceIds = ids("invoices"); const orderIds = ids("purchaseOrders"); const quotationIds = ids("quotations");
  const check = (key: string, column: string, valid: Set<number | unknown>, label: string) => {
    const bad = (backup[key] as Row[]).filter(r => r[column] !== null && r[column] !== undefined && !valid.has(r[column])).length;
    if (bad) problems.push(`${bad} صف في ${key} يشير إلى ${label} غير موجود`);
  };
  check("invoiceItems", "invoiceId", invoiceIds, "فاتورة");
  check("invoiceItems", "productId", productIds, "صنف");
  check("productUnits", "productId", productIds, "صنف");
  check("batches", "productId", productIds, "صنف");
  check("stockMoves", "productId", productIds, "صنف");
  check("reservations", "productId", productIds, "صنف");
  check("purchaseOrderItems", "orderId", orderIds, "أمر شراء");
  check("quotationItems", "quotationId", quotationIds, "عرض سعر");
  const skus = (backup.products as Row[]).map(p => p.sku);
  if (new Set(skus).size !== skus.length) problems.push("يوجد أكواد أصناف مكررة");
  return problems;
}

/** يقارن أعداد الصفوف المتوقعة مع الفعلية بعد الاستعادة التجريبية. */
export function compareCounts(expected: Record<string, number>, actual: Record<string, number>): string[] {
  return Object.keys(expected).filter(k => expected[k] !== actual[k]).map(k => `${k}: متوقع ${expected[k]} وفعلي ${actual[k] ?? 0}`);
}
