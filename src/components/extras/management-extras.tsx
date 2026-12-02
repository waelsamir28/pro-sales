"use client";
import { useMemo, useState } from "react";
import { Repeat, Plus, Trash2, Wallet, AlertTriangle, Percent, Tag, Calculator, Download, PackageX, Truck, Clock3 } from "lucide-react";
import { useApp } from "../app-context";
import { formatMoney, round, dateLabel, type Product } from "@/lib/types";
import { EmptyState } from "../ui";
import { useExtra, todayText, type ExtrasData, type RecurringRow } from "./shared";
import type { PromotionRule } from "@/lib/promotions";

const monthOf = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo", year: "numeric", month: "2-digit" }).format(new Date(iso));

// ===== الخزينة: مصروفات متكررة + مقارنة بالميزانية =====
export function TreasuryExtras() {
  const { data, perform } = useApp();
  const extras = useExtra<ExtrasData>("extras");
  const [draft, setDraft] = useState({ description: "", category: "", amount: "", dayOfMonth: "1" });
  const month = todayText().slice(0, 7);
  const budgets = data.settings.expenseBudgets || {};
  const spent = useMemo(() => {
    const map: Record<string, number> = {};
    for (const e of data.cashEntries) if (e.type === "out" && !e.invoiceId && e.category && monthOf(e.createdAt) === month) map[e.category] = round((map[e.category] || 0) + e.amount);
    return map;
  }, [data.cashEntries, month]);
  const budgetRows = Object.keys(budgets).filter(c => budgets[c] > 0);
  async function add() {
    const ok = await perform("saveRecurringExpense", { description: draft.description, category: draft.category || "مصروفات متكررة", amount: Number(draft.amount), dayOfMonth: Number(draft.dayOfMonth) }, "تمت إضافة المصروف المتكرر");
    if (ok) { setDraft({ description: "", category: "", amount: "", dayOfMonth: "1" }); extras.reload(); }
  }
  async function toggle(row: RecurringRow) { if (await perform("saveRecurringExpense", { ...row, active: !row.active }, row.active ? "تم إيقاف المصروف" : "تم تفعيل المصروف")) extras.reload(); }
  async function remove(row: RecurringRow) { if (await perform("deleteRecurringExpense", { id: row.id }, "تم حذف المصروف المتكرر")) extras.reload(); }
  return <div className="extras-grid">
    <section className="panel extras-panel">
      <div className="panel-heading"><div><h3><Repeat size={17}/> المصروفات المتكررة</h3><p>إيجار، اشتراكات، رواتب… تُسجَّل تلقائياً في يومها كل شهر</p></div></div>
      <div className="inline-form">
        <input aria-label="بيان المصروف" placeholder="البيان، مثل: إيجار المحل" value={draft.description} maxLength={120} onChange={e => setDraft({ ...draft, description: e.target.value })}/>
        <input aria-label="التصنيف" placeholder="التصنيف" value={draft.category} maxLength={60} onChange={e => setDraft({ ...draft, category: e.target.value })}/>
        <input aria-label="المبلغ" type="number" min="0.01" step="0.01" placeholder="المبلغ" value={draft.amount} onChange={e => setDraft({ ...draft, amount: e.target.value })}/>
        <select aria-label="يوم الاستحقاق" value={draft.dayOfMonth} onChange={e => setDraft({ ...draft, dayOfMonth: e.target.value })}>{Array.from({ length: 28 }, (_, i) => <option key={i + 1} value={i + 1}>يوم {i + 1}</option>)}</select>
        <button className="button button-primary button-small" disabled={!draft.description || !Number(draft.amount)} onClick={add}><Plus size={14}/>إضافة</button>
      </div>
      {extras.data?.recurring.length ? <table className="data-table compact-table"><thead><tr><th>البيان</th><th>التصنيف</th><th>المبلغ</th><th>يوم الشهر</th><th>آخر تسجيل</th><th/></tr></thead><tbody>
        {extras.data.recurring.map(row => <tr key={row.id}><td>{row.description}</td><td>{row.category}</td><td>{formatMoney(row.amount)}</td><td>{row.dayOfMonth}</td><td>{row.lastRunMonth || "—"}</td><td><div className="row-actions">
          <button className="text-button" onClick={() => toggle(row)}>{row.active ? "إيقاف" : "تفعيل"}</button>
          <button className="row-action danger" aria-label={`حذف ${row.description}`} onClick={() => remove(row)}><Trash2 size={15}/></button></div></td></tr>)}
      </tbody></table> : <EmptyState icon={Repeat} title="لا توجد مصروفات متكررة" description="أضف الإيجار أو الاشتراكات لتُسجَّل تلقائياً"/>}
    </section>
    <section className="panel extras-panel">
      <div className="panel-heading"><div><h3><Wallet size={17}/> ميزانية الشهر</h3><p>المصروف الفعلي لشهر {dateLabel(todayText())} مقارنة بالميزانية</p></div></div>
      {budgetRows.length ? budgetRows.map(category => { const used = spent[category] || 0; const limit = budgets[category]; const pct = Math.min(100, Math.round(used / limit * 100)); return <div key={category} className={`budget-line ${used > limit ? "over" : ""}`}>
        <div><strong>{category}</strong><small>{formatMoney(used)} من {formatMoney(limit)} ج.م</small></div>
        <div className="goal-bar"><span style={{ width: `${pct}%` }}/></div>
        {used > limit && <small className="budget-warning"><AlertTriangle size={12}/> تجاوزت الميزانية</small>}
      </div>; }) : <EmptyState icon={Wallet} title="لا توجد ميزانيات محددة" description="حدّد ميزانية كل تصنيف من الإعدادات، بند «الأهداف والميزانيات»"/>}
    </section>
  </div>;
}

// ===== الأقساط: غرامة التأخير =====
export function LateFeePanel() {
  const { data, perform } = useApp();
  const extras = useExtra<ExtrasData>("extras");
  const today = todayText();
  const late = data.installments.filter(i => i.dueDate < today && i.paid < i.amount);
  const feesByInstallment = new Map((extras.data?.lateFees || []).map(f => [f.installmentId, f]));
  async function apply(id: number) { if (await perform("applyLateFee", { installmentId: id }, "تم تطبيق غرامة التأخير على الحساب")) extras.reload(); }
  return <section className="panel extras-panel late-fee-panel">
    <div className="panel-heading"><div><h3><Percent size={17}/> غرامات التأخير</h3><p>تُحسب بنسبة الغرامة من الإعدادات × عدد الشهور المتأخرة، ولكل قسط غرامة واحدة</p></div></div>
    {late.length ? <table className="data-table compact-table"><thead><tr><th>العميل</th><th>المتبقي</th><th>تاريخ الاستحقاق</th><th>الغرامة</th><th/></tr></thead><tbody>
      {late.map(i => { const party = data.parties.find(p => p.id === i.partyId); const fee = feesByInstallment.get(i.id); return <tr key={i.id}><td>{party?.name || "—"}</td><td>{formatMoney(round(i.amount - i.paid))}</td><td>{dateLabel(i.dueDate)}</td><td>{fee ? `${formatMoney(fee.amount)} (مطبّقة)` : "—"}</td><td>{!fee && <button className="button button-white button-small" disabled={!data.settings.lateFeePercent} onClick={() => apply(i.id)}>تطبيق الغرامة</button>}</td></tr>; })}
    </tbody></table> : <EmptyState icon={Clock3} title="لا توجد أقساط متأخرة" description="كل الأقساط في موعدها"/>}
    {!data.settings.lateFeePercent && late.length > 0 && <small className="muted-note">نسبة الغرامة صفر. حدّدها من الإعدادات أولاً.</small>}
  </section>;
}

// ===== المخزون: العروض، حاسبة التسعير، أمر الشراء التلقائي، والنسخ السريع =====
export async function cloneProduct(perform: ReturnType<typeof useApp>["perform"], p: Product) {
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  return perform("saveProduct", { sku: `${p.sku}-${suffix}`, name: `${p.name} (نسخة)`, category: p.category, unit: p.unit, cost: p.cost, price: p.price, wholesalePrice: p.wholesalePrice, stock: 0, minStock: p.minStock, expiry: null, warehouse: p.warehouse }, "تم نسخ الصنف بدون مخزون. عدّل الاسم والكود ثم احفظ");
}

export function InventoryExtras() {
  const { data, perform } = useApp();
  const extras = useExtra<ExtrasData>("extras");
  const [calc, setCalc] = useState({ cost: "", margin: "", price: "" });
  const [promo, setPromo] = useState({ productId: "", name: "", kind: "buy_free", buyQty: "2", freeQty: "1", bundlePrice: "" });
  const lowCount = data.products.filter(p => p.stock <= p.minStock).length;
  function fromCost(cost: string, margin: string) { const c = Number(cost), m = Number(margin); setCalc({ cost, margin, price: c && m >= 0 ? String(round(c * (1 + m / 100))) : "" }); }
  function fromPrice(price: string) { const c = Number(calc.cost), p = Number(price); setCalc({ ...calc, price, margin: c && p ? String(round((p / c - 1) * 100)) : "" }); }
  async function savePromo() {
    const ok = await perform("savePromotion", { productId: Number(promo.productId), name: promo.name, kind: promo.kind, buyQty: Number(promo.buyQty), freeQty: Number(promo.freeQty), bundlePrice: Number(promo.bundlePrice) }, "تم حفظ العرض");
    if (ok) { setPromo({ ...promo, name: "" }); extras.reload(); }
  }
  async function togglePromo(rule: PromotionRule) { if (await perform("savePromotion", { ...rule, active: !rule.active }, "تم تحديث العرض")) extras.reload(); }
  async function removePromo(rule: PromotionRule) { if (await perform("deletePromotion", { id: rule.id }, "تم حذف العرض")) extras.reload(); }
  async function autoOrder() { if (await perform("createAutoPurchaseOrder", {}, "تم إنشاء أمر شراء تلقائي للأصناف الناقصة (مسودة)")) extras.reload(); }
  const productName = (id: number) => data.products.find(p => p.id === id)?.name || "—";
  return <div className="extras-grid">
    <section className="panel extras-panel">
      <div className="panel-heading"><div><h3><Calculator size={17}/> حاسبة التسعير</h3><p>أدخل التكلفة والهامش لتعرف سعر البيع، أو السعر لتعرف الهامش</p></div></div>
      <div className="calc-grid">
        <label className="field"><span>التكلفة</span><input type="number" min="0" step="0.01" value={calc.cost} onChange={e => fromCost(e.target.value, calc.margin)}/></label>
        <label className="field"><span>هامش الربح %</span><input type="number" min="0" step="0.5" value={calc.margin} onChange={e => fromCost(calc.cost, e.target.value)}/></label>
        <label className="field"><span>سعر البيع</span><input type="number" min="0" step="0.01" value={calc.price} onChange={e => fromPrice(e.target.value)}/></label>
      </div>
      {calc.cost && calc.price && <p className="calc-result">الربح للقطعة: <strong>{formatMoney(round(Number(calc.price) - Number(calc.cost)))} ج.م</strong></p>}
    </section>
    <section className="panel extras-panel">
      <div className="panel-heading"><div><h3><Tag size={17}/> العروض الترويجية</h3><p>اشترِ وخذ مجاناً، أو باقة بسعر ثابت. يُطبَّق تلقائياً في شاشة البيع</p></div></div>
      <div className="promo-form">
        <select aria-label="الصنف" value={promo.productId} onChange={e => setPromo({ ...promo, productId: e.target.value })}><option value="">اختر الصنف</option>{data.products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        <input aria-label="اسم العرض" placeholder="اسم العرض" value={promo.name} maxLength={80} onChange={e => setPromo({ ...promo, name: e.target.value })}/>
        <select aria-label="نوع العرض" value={promo.kind} onChange={e => setPromo({ ...promo, kind: e.target.value })}><option value="buy_free">اشترِ واحصل على مجاني</option><option value="bundle">باقة بسعر ثابت</option></select>
        <input aria-label="الكمية المطلوبة" type="number" min="1" value={promo.buyQty} onChange={e => setPromo({ ...promo, buyQty: e.target.value })}/>
        {promo.kind === "buy_free" ? <input aria-label="الكمية المجانية" type="number" min="1" value={promo.freeQty} onChange={e => setPromo({ ...promo, freeQty: e.target.value })}/> : <input aria-label="سعر الباقة" type="number" min="0.01" step="0.01" placeholder="سعر الباقة" value={promo.bundlePrice} onChange={e => setPromo({ ...promo, bundlePrice: e.target.value })}/>}
        <button className="button button-primary button-small" disabled={!promo.productId || !promo.name} onClick={savePromo}><Plus size={14}/>حفظ العرض</button>
      </div>
      {extras.data?.promotions.length ? <ul className="promo-list">{extras.data.promotions.map(rule => <li key={rule.id} className={rule.active ? "" : "inactive"}>
        <div><strong>{rule.name}</strong><small>{productName(rule.productId)} · {rule.kind === "bundle" ? `${rule.buyQty} بسعر ${rule.bundlePrice}` : `اشترِ ${rule.buyQty} واحصل على ${rule.freeQty}`}</small></div>
        <div className="row-actions"><button className="text-button" onClick={() => togglePromo(rule)}>{rule.active ? "إيقاف" : "تفعيل"}</button><button className="row-action danger" aria-label={`حذف ${rule.name}`} onClick={() => removePromo(rule)}><Trash2 size={15}/></button></div>
      </li>)}</ul> : <small className="muted-note">لا توجد عروض بعد</small>}
    </section>
    <section className="panel extras-panel">
      <div className="panel-heading"><div><h3><Truck size={17}/> أمر شراء تلقائي</h3><p>ينشئ مسودة شراء للأصناف التي وصلت للحد الأدنى ({lowCount} صنف الآن)</p></div></div>
      <button className="button button-primary" disabled={lowCount === 0} onClick={autoOrder}><Truck size={16}/>إنشاء مسودة أمر شراء</button>
    </section>
  </div>;
}

// ===== التقارير: المخزون الراكد، أسعار الموردين، أرشيف السنة =====
export function ReportExtras() {
  const { data, toast } = useApp();
  const [days, setDays] = useState(60);
  const [productId, setProductId] = useState("");
  const [year, setYear] = useState(new Date().getFullYear());
  const dead = useExtra<{ id: number; name: string; sku: string; stock: number; value: number; lastSoldAt: string | null }[]>("deadStock", `&days=${days}`);
  const supplier = useExtra<{ supplier: string; price: number; date: string; number: number; times: number }[]>("supplierPrices", productId ? `&productId=${productId}` : "&productId=0");
  const [archiveBusy, setArchiveBusy] = useState(false);
  async function downloadArchive() {
    setArchiveBusy(true);
    try {
      const response = await fetch(`/api/erp?view=archive&year=${year}`, { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "تعذّر إنشاء الأرشيف");
      const blob = new Blob([JSON.stringify(body, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = `أرشيف-${year}.json`; link.click(); URL.revokeObjectURL(url);
    } catch (error) { toast(error instanceof Error ? error.message : "تعذّر إنشاء الأرشيف", "error"); }
    finally { setArchiveBusy(false); }
  }
  return <div className="extras-grid report-extras">
    <section className="panel extras-panel">
      <div className="panel-heading"><div><h3><PackageX size={17}/> المخزون الراكد</h3><p>أصناف لها مخزون ولم تُبع خلال الفترة المحددة</p></div>
        <label className="inline-select"><span>خلال</span><select aria-label="عدد الأيام" value={days} onChange={e => setDays(Number(e.target.value))}>{[30, 60, 90, 180, 365].map(d => <option key={d} value={d}>{d} يوم</option>)}</select></label></div>
      {dead.data?.length ? <table className="data-table compact-table"><thead><tr><th>الصنف</th><th>المخزون</th><th>القيمة (تكلفة)</th><th>آخر بيع</th></tr></thead><tbody>
        {dead.data.map(row => <tr key={row.id}><td>{row.name}</td><td>{row.stock}</td><td>{formatMoney(row.value)}</td><td>{row.lastSoldAt ? dateLabel(row.lastSoldAt) : "لم يُبع"}</td></tr>)}
      </tbody></table> : <EmptyState icon={PackageX} title="لا يوجد مخزون راكد" description="كل الأصناف بيعت خلال هذه الفترة"/>}
    </section>
    <section className="panel extras-panel">
      <div className="panel-heading"><div><h3><Tag size={17}/> مقارنة أسعار الموردين</h3><p>أقل سعر شراء لكل مورد للصنف المختار (من فواتير الشراء)</p></div></div>
      <select aria-label="الصنف للمقارنة" value={productId} onChange={e => setProductId(e.target.value)}><option value="">اختر صنفاً</option>{data.products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
      {productId && (supplier.data?.length ? <table className="data-table compact-table"><thead><tr><th>المورد</th><th>آخر سعر</th><th>تاريخ آخر شراء</th><th>عدد مرات الشراء</th></tr></thead><tbody>
        {supplier.data.map((row, i) => <tr key={row.supplier} className={i === 0 ? "best-price" : ""}><td>{row.supplier}{i === 0 && <span className="best-tag">الأفضل</span>}</td><td>{formatMoney(row.price)}</td><td>{dateLabel(row.date)}</td><td>{row.times}</td></tr>)}
      </tbody></table> : <small className="muted-note">لا توجد فواتير شراء لهذا الصنف بعد</small>)}
    </section>
    <section className="panel extras-panel">
      <div className="panel-heading"><div><h3><Download size={17}/> أرشيف السنة</h3><p>تنزيل نسخة كاملة من فواتير وحركات ومصروفات السنة (JSON)، للمحاسب أو للحفظ</p></div></div>
      <div className="inline-form"><label className="inline-select"><span>السنة</span><input type="number" min={2000} max={2100} value={year} onChange={e => setYear(Number(e.target.value))}/></label>
        <button className="button button-primary" disabled={archiveBusy} onClick={downloadArchive}><Download size={16}/>{archiveBusy ? "جارٍ التجهيز..." : "تنزيل الأرشيف"}</button></div>
      <small className="muted-note">للمدير والمحاسب فقط. عدد الفواتير في البيانات الحالية: {data.invoices.length}</small>
    </section>
  </div>;
}
