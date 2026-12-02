import { describe, expect, it } from "vitest";
import { generateSchedule } from "@/lib/installments";
import { allocateFEFO, daysUntilExpiry, isExpiringSoon } from "@/lib/batches";
import { toBaseQuantity, fromBaseQuantity, validateUnit, resolveUnitPrice } from "@/lib/units";
import { abcAnalysis, profitabilityByProduct, stockForecast } from "@/lib/reports";

describe("installments.generateSchedule", () => {
  it("يوزّع المبلغ بالكامل دون فقد أو زيادة عن أقساط الشهور", () => {
    const rows = generateSchedule(1000, 3, "2026-01-15");
    expect(rows).toHaveLength(3);
    const total = rows.reduce((sum, r) => sum + r.amount, 0);
    expect(Math.round(total * 100) / 100).toBe(1000);
  });

  it("يضع تواريخ الاستحقاق شهراً بعد شهر بدءاً من شهر البداية", () => {
    const rows = generateSchedule(300, 3, "2026-01-01");
    expect(rows.map(r => r.dueDate.slice(0, 7))).toEqual(["2026-01", "2026-02", "2026-03"]);
  });

  it("يرفض الجدولة عند عدم وجود متبقٍ", () => {
    expect(() => generateSchedule(0, 3, "2026-01-01")).toThrow();
  });
});

describe("batches FEFO", () => {
  const batches = [
    { id: 1, batchNumber: "A", expiryDate: "2026-12-31", quantity: 5 },
    { id: 2, batchNumber: "B", expiryDate: "2026-03-01", quantity: 4 },
    { id: 3, batchNumber: "C", expiryDate: null, quantity: 10 },
  ];

  it("يبيع من الأقرب انتهاءً أولاً", () => {
    const alloc = allocateFEFO(batches, 6);
    expect(alloc).toEqual([
      { batchId: 2, batchNumber: "B", quantity: 4 },
      { batchId: 1, batchNumber: "A", quantity: 2 },
    ]);
  });

  it("يرفض الكمية الأكبر من المخزون المتاح", () => {
    expect(() => allocateFEFO(batches, 100)).toThrow();
  });

  it("يحسب الأيام المتبقية والتنبيه", () => {
    const today = new Date("2026-12-01T00:00:00Z");
    expect(daysUntilExpiry("2026-12-31", today)).toBe(30);
    expect(daysUntilExpiry(null, today)).toBeNull();
    expect(isExpiringSoon("2026-12-31", 30, today)).toBe(true);
    expect(isExpiringSoon("2027-06-01", 30, today)).toBe(false);
  });
});

describe("units conversion", () => {
  it("يحوّل الكرتونة إلى قطع والعكس", () => {
    expect(toBaseQuantity(3, 12)).toBe(36);
    expect(fromBaseQuantity(36, 12)).toBe(3);
  });

  it("يرفض معامل تحويل غير صحيح أو اسماً مكرراً", () => {
    expect(validateUnit("كرتونة", 0, [])).not.toBeNull();
    expect(validateUnit("كرتونة", 12, [])).toBeNull();
    expect(validateUnit("كرتونة", 12, [{ name: "كرتونة", factor: 12 }])).not.toBeNull();
    expect(validateUnit("علبة", 6, [{ name: "كرتونة", factor: 12 }])).toBeNull();
  });

  it("يستخدم سعر الوحدة الخاص أو سعر الصنف الأساسي", () => {
    expect(resolveUnitPrice(10, null)).toBe(10);
    expect(resolveUnitPrice(10, 110)).toBe(110);
  });
});

describe("advanced reports", () => {
  it("يصنّف ABC حسب الإيراد التراكمي", () => {
    const rows = abcAnalysis([
      { productId: 1, name: "أ", revenue: 800 },
      { productId: 2, name: "ب", revenue: 150 },
      { productId: 3, name: "ج", revenue: 50 },
    ]);
    expect(rows[0].class).toBe("A");
    expect(rows[rows.length - 1].class).toBe("C");
    expect(rows[rows.length - 1].cumulativeShare).toBeCloseTo(100, 1);
  });

  it("يحسب ربح الصنف = (السعر - التكلفة) × الكمية", () => {
    const invoices = [{ id: 1, type: "sale", partyId: null, partyName: "", userName: "", total: 0, cost: 0, createdAt: "2026-11-01T10:00:00Z" }];
    const items = [{ invoiceId: 1, productId: 7, name: "شاي", quantity: 2, price: 30, cost: 20 }];
    const [row] = profitabilityByProduct(invoices, items, items);
    expect(row.profit).toBe(20);
  });

  it("يتوقع نفاد المخزون ويقترح كمية شراء", () => {
    const today = new Date("2026-12-01T00:00:00Z");
    const invoices = [{ id: 1, type: "sale", partyId: null, partyName: "", userName: "", total: 0, cost: 0, createdAt: "2026-11-30T10:00:00Z" }];
    const items = [{ invoiceId: 1, productId: 1, quantity: 30 }];
    const [row] = stockForecast([{ id: 1, name: "سكر", stock: 15, minStock: 5 }], invoices, items, 30, today);
    expect(row.avgDailySales).toBeGreaterThan(0);
    expect(row.daysUntilStockout).not.toBeNull();
  });
});
