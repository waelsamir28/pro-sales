// اقتراح 16: تقارير متقدمة — ربحية، تحليل ABC، توقع نفاد المخزون (منطق نقي)
export interface SaleItemLike { productId: number; name: string; quantity: number; price: number; cost: number }
export interface SaleInvoiceLike { id: number; type: string; partyId: number | null; partyName: string; userName: string; total: number; cost: number; createdAt: string }
export interface ProductLike { id: number; name: string; stock: number; minStock: number }

const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

export function profitabilityByProduct(invoices: SaleInvoiceLike[], items: SaleItemLike[], invoiceItems: { invoiceId: number; productId: number; quantity: number; price: number; cost: number }[]) {
  const saleIds = new Map(invoices.filter(i => i.type === "sale" || i.type === "sale-return").map(i => [i.id, i.type === "sale-return" ? -1 : 1]));
  const map = new Map<number, { productId: number; name: string; quantity: number; revenue: number; profit: number }>();
  for (const item of invoiceItems) {
    const sign = saleIds.get(item.invoiceId);
    if (!sign) continue;
    const name = items.find(i => i.productId === item.productId)?.name || "";
    const old = map.get(item.productId) || { productId: item.productId, name, quantity: 0, revenue: 0, profit: 0 };
    map.set(item.productId, {
      productId: item.productId, name: old.name || name,
      quantity: old.quantity + item.quantity * sign,
      revenue: round2(old.revenue + item.quantity * item.price * sign),
      profit: round2(old.profit + (item.price - item.cost) * item.quantity * sign),
    });
  }
  return [...map.values()].sort((a, b) => b.profit - a.profit);
}

export function profitabilityByParty(invoices: SaleInvoiceLike[]) {
  const map = new Map<string, { partyId: number | null; partyName: string; sales: number; returns: number; profit: number; invoices: number }>();
  for (const inv of invoices) {
    if (inv.type !== "sale" && inv.type !== "sale-return") continue;
    const key = inv.partyName;
    const old = map.get(key) || { partyId: inv.partyId, partyName: inv.partyName, sales: 0, returns: 0, profit: 0, invoices: 0 };
    const sign = inv.type === "sale-return" ? -1 : 1;
    map.set(key, {
      ...old,
      sales: round2(old.sales + (inv.type === "sale" ? inv.total : 0)),
      returns: round2(old.returns + (inv.type === "sale-return" ? inv.total : 0)),
      profit: round2(old.profit + (inv.total - inv.cost) * sign),
      invoices: old.invoices + 1,
    });
  }
  return [...map.values()].sort((a, b) => b.profit - a.profit);
}

export function profitabilityByCashier(invoices: SaleInvoiceLike[]) {
  const map = new Map<string, { userName: string; sales: number; profit: number; invoices: number }>();
  for (const inv of invoices) {
    if (inv.type !== "sale" && inv.type !== "sale-return") continue;
    const old = map.get(inv.userName) || { userName: inv.userName, sales: 0, profit: 0, invoices: 0 };
    const sign = inv.type === "sale-return" ? -1 : 1;
    map.set(inv.userName, { ...old, sales: round2(old.sales + inv.total * sign), profit: round2(old.profit + (inv.total - inv.cost) * sign), invoices: old.invoices + 1 });
  }
  return [...map.values()].sort((a, b) => b.profit - a.profit);
}

export interface AbcRow { productId: number; name: string; revenue: number; share: number; cumulativeShare: number; class: "A" | "B" | "C" }

export function abcAnalysis(rows: { productId: number; name: string; revenue: number }[]): AbcRow[] {
  const sorted = [...rows].filter(r => r.revenue > 0).sort((a, b) => b.revenue - a.revenue);
  const total = sorted.reduce((a, r) => a + r.revenue, 0) || 1;
  let cumulative = 0;
  return sorted.map(r => {
    cumulative += r.revenue;
    const cumulativeShare = cumulative / total;
    return { productId: r.productId, name: r.name, revenue: round2(r.revenue), share: round2((r.revenue / total) * 100), cumulativeShare: round2(cumulativeShare * 100), class: cumulativeShare <= 0.8 ? "A" : cumulativeShare <= 0.95 ? "B" : "C" };
  });
}

export interface ForecastRow { productId: number; name: string; stock: number; avgDailySales: number; daysUntilStockout: number | null; suggestedOrder: number }

export function stockForecast(products: ProductLike[], invoices: SaleInvoiceLike[], items: { invoiceId: number; productId: number; quantity: number }[], days = 30, today = new Date()): ForecastRow[] {
  const from = new Date(today.getTime() - days * 86400000);
  const saleIds = new Set(invoices.filter(i => i.type === "sale" && new Date(i.createdAt) >= from).map(i => i.id));
  const sold = new Map<number, number>();
  for (const item of items) if (saleIds.has(item.invoiceId)) sold.set(item.productId, (sold.get(item.productId) || 0) + item.quantity);
  return products.map(p => {
    const avgDailySales = round2((sold.get(p.id) || 0) / days);
    const daysUntilStockout = avgDailySales > 0 ? Math.floor(p.stock / avgDailySales) : null;
    const suggestedOrder = avgDailySales > 0 ? Math.max(0, Math.ceil(avgDailySales * 30) - p.stock) : 0;
    return { productId: p.id, name: p.name, stock: p.stock, avgDailySales, daysUntilStockout, suggestedOrder };
  }).sort((a, b) => (a.daysUntilStockout ?? 9999) - (b.daysUntilStockout ?? 9999));
}
