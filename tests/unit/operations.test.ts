import { describe, expect, it } from "vitest";
import { applyScan, buildDiffs, normalizeCountLines, MAX_SESSION_LINES } from "@/lib/stocktake";
import { parseCsv, mapRows, validateImportRows, toLatinNumber, MAX_IMPORT_ROWS } from "@/lib/product-import";
import { verifyBackupShape, compareCounts } from "@/lib/backup-verify";
import { contrastRatio } from "@/lib/contrast";

describe("stocktake session (27)", () => {
  const lookup = new Map([["1001", { productId: 1, factor: 1 }], ["CART-1", { productId: 1, factor: 12 }], ["2002", { productId: 2, factor: 1 }]]);

  it("يضيف المسحات ويحسب الكرتونة كاثنتي عشرة قطعة", () => {
    let counts: Record<number, number> = {};
    counts = applyScan(counts, "1001", lookup).counts;
    counts = applyScan(counts, "CART-1", lookup).counts;
    expect(counts[1]).toBe(13);
  });

  it("يعيد unmatched للباركود غير المعروف", () => {
    const result = applyScan({}, "nope", lookup);
    expect(result.matched).toBe(false);
    expect(result.counts).toEqual({});
  });

  it("يحسب الفروق الأكبر أولاً ويتجاهل الأصناف غير المعدودة", () => {
    const products = [
      { id: 1, name: "شاي", sku: "1001", stock: 10 },
      { id: 2, name: "سكر", sku: "2002", stock: 50 },
      { id: 3, name: "أرز", sku: "3003", stock: 7 },
    ];
    const diffs = buildDiffs(products, { 1: 13, 2: 40 });
    expect(diffs.map(d => d.productId)).toEqual([2, 1]);
    expect(diffs[0].diff).toBe(-10);
    expect(diffs[1].diff).toBe(3);
  });

  it("يرفض الكميات السالبة والمكررة والجلسة الفارغة", () => {
    expect("error" in normalizeCountLines([])).toBe(true);
    expect("error" in normalizeCountLines([{ productId: 1, counted: -1 }])).toBe(true);
    expect("error" in normalizeCountLines([{ productId: 1, counted: 2 }, { productId: 1, counted: 3 }])).toBe(true);
    expect("error" in normalizeCountLines([{ productId: 1.5, counted: 2 }])).toBe(true);
    expect(normalizeCountLines([{ productId: 1, counted: 0 }])).toEqual({ lines: [{ productId: 1, counted: 0 }] });
    expect(MAX_SESSION_LINES).toBe(500);
  });
});

describe("product import (28)", () => {
  it("يقرأ CSV مع الاقتباس وأسطر CRLF و BOM", () => {
    const table = parseCsv('\uFEFFالكود,اسم الصنف,سعر البيع\r\n1001,"شاي, العروسة",35\r\n');
    expect(table[1]).toEqual(["1001", "شاي, العروسة", "35"]);
  });

  it("يكتشف الفاصلة المنقوطة (Excel العربي)", () => {
    const table = parseCsv("sku;name;price\n1;سكر;42,5");
    expect(table[0]).toEqual(["sku", "name", "price"]);
    expect(table[1][2]).toBe("42,5");
  });

  it("يحوّل الأرقام العربية-الهندية", () => {
    expect(toLatinNumber("٣٥٫٥٠")).toBe("35.50");
  });

  it("يبلغ عن الحقول الإلزامية الناقصة", () => {
    const { missing } = mapRows([["الاسم"], ["شاي"]]);
    expect(missing).toEqual(expect.arrayContaining(["sku", "price"]));
  });

  it("يتحقق من الصفوف: الإلزامي والتكرار والإنشاء مقابل التحديث", () => {
    const { rows } = mapRows([
      ["الكود", "اسم الصنف", "سعر البيع", "المخزون"],
      ["1001", "شاي", "35", "10"],
      ["1001", "شاي مكرر", "36", ""],
      ["", "بدون كود", "10", ""],
      ["3003", "أرز", "abc", ""],
      ["4004", "سكر", "42", "-5"],
      ["5005", "ملح", "5", "٣"],
    ]);
    const report = validateImportRows(rows, new Set(["1001"]));
    expect(report.rows.map(r => r.sku)).toEqual(["1001", "5005"]);
    expect(report.updates).toBe(1);
    expect(report.creates).toBe(1);
    const messages = report.errors.map(e => e.message).join(" | ");
    expect(messages).toContain("مكرر");
    expect(messages).toContain("الكود مطلوب");
    expect(messages).toContain("سعر البيع");
    expect(messages).toContain("المخزون");
    expect(report.rows[1].stock).toBe(3);
  });

  it("يرفض الملفات الأكبر من الحد", () => {
    const rows = Array.from({ length: MAX_IMPORT_ROWS + 1 }, (_, i) => ({ line: i + 2, values: { sku: `S${i}`, name: "x", price: "1" } }));
    expect(validateImportRows(rows, new Set()).errors[0].message).toContain("الحد الأقصى");
  });
});

describe("backup verification (35)", () => {
  const base = () => ({
    version: "CASHYOU-1", products: [{ id: 1, sku: "A" }], parties: [], invoices: [{ id: 10 }], invoiceItems: [{ invoiceId: 10, productId: 1 }], ledger: [], installments: [], cashEntries: [], stockMoves: [], shifts: [], productUnits: [], batches: [], purchaseOrders: [], purchaseOrderItems: [], quotations: [], quotationItems: [], reservations: [],
  });

  it("يقبل نسخة سليمة", () => {
    expect(verifyBackupShape(base())).toEqual([]);
  });

  it("يكتشف الجداول المفقودة والمراجع المكسورة والأكواد المكررة", () => {
    const missing = { ...base(), ledger: undefined } as unknown;
    expect(verifyBackupShape(missing).join(" ")).toContain("ledger");
    const broken = { ...base(), invoiceItems: [{ invoiceId: 99, productId: 1 }] };
    expect(verifyBackupShape(broken).join(" ")).toContain("فاتورة");
    const duplicate = { ...base(), products: [{ id: 1, sku: "A" }, { id: 2, sku: "A" }] };
    expect(verifyBackupShape(duplicate).join(" ")).toContain("مكررة");
  });

  it("يقارن الأعداد", () => {
    expect(compareCounts({ products: 3, invoices: 2 }, { products: 3, invoices: 1 })).toEqual(["invoices: متوقع 2 وفعلي 1"]);
  });
});

describe("contrast (42)", () => {
  // أزواج الألوان الفعلية للثيم الداكن في globals.css وfeatures.css
  const darkPairs: [string, string, string][] = [
    ["النص على السطح", "#e2e8f0", "#1b2b37"],
    ["النص الثانوي على الخلفية", "#91a1b1", "#111e28"],
    ["نص التمييز على السطح", "#5eead4", "#1b2b37"],
    ["نص أبيض على زر أساسي", "#ffffff", "#0f766e"],
  ];
  for (const [label, fg, bg] of darkPairs) {
    it(`${label} يحقق 4.5:1 على الأقل`, () => {
      expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(4.5);
    });
  }
  it("اللون الأساسي تيال على السطح الداكن لا يحقق المعيار (ولذلك نستخدم لوناً فاتحاً للنص)", () => {
    expect(contrastRatio("#0f766e", "#1b2b37")).toBeLessThan(4.5);
  });
});

import { buildOpsAlerts } from "@/lib/ops-alerts";
describe("ops alerts (35)", () => {
  const now = new Date("2026-12-01T12:00:00Z");
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();

  it("لا تنبيه عند نسخة حديثة وناجحة ورسائل سليمة", () => {
    expect(buildOpsAlerts({ backupRuns: [{ status: "success", createdAt: hoursAgo(5) }], notifications: [{ status: "sent", channel: "sms", createdAt: hoursAgo(2) }], now })).toEqual([]);
  });

  it("ينبه عند فشل آخر نسخة مع رسالة الخطأ", () => {
    const alerts = buildOpsAlerts({ backupRuns: [{ status: "partial", createdAt: hoursAgo(1), error: "Webhook HTTP 500" }], notifications: [], now });
    expect(alerts[0]).toMatchObject({ id: "backup-failed", tone: "danger", target: "settings" });
    expect(alerts[0].detail).toContain("Webhook");
  });

  it("ينبه عند تجاوز 36 ساعة دون نسخة ناجحة جديدة", () => {
    const alerts = buildOpsAlerts({ backupRuns: [{ status: "success", createdAt: hoursAgo(50) }], notifications: [], now });
    expect(alerts.map(a => a.id)).toEqual(["backup-stale"]);
  });

  it("يعدّ الرسائل الفاشلة خلال 7 أيام فقط ويتجاهل الأقدم", () => {
    const alerts = buildOpsAlerts({
      backupRuns: [],
      notifications: [
        { status: "failed", channel: "whatsapp", createdAt: hoursAgo(3), error: "Invalid token" },
        { status: "failed", channel: "sms", createdAt: hoursAgo(24) },
        { status: "failed", channel: "sms", createdAt: hoursAgo(24 * 10) },
        { status: "skipped", channel: "sms", createdAt: hoursAgo(1) },
      ],
      now,
    });
    expect(alerts).toHaveLength(1);
    expect(alerts[0].title).toContain("2 رسائل");
    expect(alerts[0].detail).toContain("Invalid token");
    expect(alerts[0].target).toBe("orders");
  });
});
