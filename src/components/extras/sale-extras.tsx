"use client";
import { useState } from "react";
import { PauseCircle, PlayCircle, Star, Truck, X, StickyNote, Gauge } from "lucide-react";
import { useApp } from "../app-context";
import { formatMoney, round, type Party, type Product } from "@/lib/types";
import { favoritesStore, useLocalStore } from "./store";
import { useExtra, type ExtrasData, type HeldInvoice } from "./shared";

// تعليق الفاتورة واستعادتها لاحقاً
export function HeldInvoicesBar({ cart, partyId, method, paidText, onRestore, onClear }: {
  cart: { productId: number }[]; partyId: string; method: string; paidText: string;
  onRestore: (data: HeldInvoice["data"]) => boolean; onClear: () => void;
}) {
  const { perform } = useApp();
  const held = useExtra<ExtrasData>("extras");
  const [open, setOpen] = useState(false);
  const list = held.data?.held || [];
  async function hold() {
    const result = await perform<HeldInvoice>("saveHeldInvoice", { items: cart, partyId: partyId ? Number(partyId) : null, paymentMethod: method, paid: paidText === "" ? 0 : Number(paidText) }, "تم تعليق الفاتورة. يمكنك استعادتها من زر المعلقة");
    if (result) { held.reload(); onClear(); }
  }
  async function restore(item: HeldInvoice) {
    if (!onRestore(item.data)) return;
    const result = await perform("deleteHeldInvoice", { id: item.id });
    if (result) held.reload();
    setOpen(false);
  }
  async function remove(item: HeldInvoice) {
    if (await perform("deleteHeldInvoice", { id: item.id }, "تم حذف الفاتورة المعلقة")) held.reload();
  }
  return <div className="held-bar">
    <button className="text-button" disabled={!cart.length} onClick={hold}><PauseCircle size={14}/>تعليق الفاتورة</button>
    {list.length > 0 && <button className="text-button" onClick={() => setOpen(!open)} aria-expanded={open}><PlayCircle size={14}/>المعلقة ({list.length})</button>}
    {open && <div className="held-list" role="list">{list.map(item => <div key={item.id} className="held-item" role="listitem">
      <div><strong>{item.label}</strong><small>{item.data.items.length} أصناف · {new Date(item.createdAt).toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Cairo" })} · {item.createdBy}</small></div>
      <div className="held-actions"><button className="button button-primary button-small" onClick={() => restore(item)}>استعادة</button><button className="button button-white button-small" onClick={() => remove(item)} aria-label="حذف"><X size={13}/></button></div>
    </div>)}</div>}
  </div>;
}

// أصناف مفضلة على هذا الجهاز تظهر أعلى شاشة البيع
export function FavoritesStrip({ products, onPick }: { products: Product[]; onPick: (product: Product) => void }) {
  const ids = useLocalStore(favoritesStore);
  const favorites = ids.map(id => products.find(p => p.id === id)).filter((p): p is Product => Boolean(p));
  return <div className="fav-strip">
    <span className="fav-title"><Star size={13}/>المفضلة</span>
    <div className="fav-chips">
      {favorites.map(p => <span key={p.id} className="fav-chip"><button onClick={() => onPick(p)}>{p.name}</button><button aria-label={`إزالة ${p.name} من المفضلة`} onClick={() => favoritesStore.write(ids.filter(x => x !== p.id))}><X size={11}/></button></span>)}
      {!favorites.length && <small>أضف أصنافك الأكثر طلباً ليسهل الوصول إليها</small>}
    </div>
    <select aria-label="إضافة صنف للمفضلة" value="" onChange={e => { const id = Number(e.target.value); if (id) favoritesStore.write([...ids, id].slice(0, 16)); }}>
      <option value="">+ إضافة</option>
      {products.filter(p => !ids.includes(p.id)).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
    </select>
  </div>;
}

// معلومات العميل (الحد الائتماني والملاحظات) وخيارات الفاتورة (توصيل، رقم عملية الفيزا)
export interface SaleOptions { deliveryOn: boolean; deliveryAddress: string; driverName: string; paymentRef: string; redeemPoints?: number; originalInvoiceNumber?: string; managerUsername?: string; managerPassword?: string }
export function SaleExtrasRow({ party, isSale, method, options, onChange }: {
  party?: Party; isSale: boolean; method: string; options: SaleOptions; onChange: (patch: Partial<SaleOptions>) => void;
}) {
  const available = party ? round(Math.max(0, party.creditLimit - party.balance)) : null;
  return <div className="sale-extras-row">
    {party?.notes && <span className="party-note" title={party.notes}><StickyNote size={12}/>{party.notes}</span>}
    {party && isSale && <span className={`credit-hint ${available === 0 ? "low" : ""}`}><Gauge size={12}/>المتاح من الحد الائتماني: {formatMoney(available || 0)} ج.م</span>}
    {isSale && <label className="delivery-check"><input type="checkbox" checked={options.deliveryOn} onChange={e => onChange({ deliveryOn: e.target.checked })}/><Truck size={13}/>توصيل</label>}
    {isSale && options.deliveryOn && <><input className="payment-ref" aria-label="عنوان التوصيل" placeholder="عنوان التوصيل" maxLength={200} value={options.deliveryAddress} onChange={e => onChange({ deliveryAddress: e.target.value })}/><input className="payment-ref" aria-label="اسم السائق" placeholder="اسم السائق" maxLength={80} value={options.driverName} onChange={e => onChange({ driverName: e.target.value })}/></>}
    {method === "فيزا / شبكة" && <input className="payment-ref" aria-label="رقم عملية الفيزا" placeholder="رقم العملية أو الإيصال" value={options.paymentRef} maxLength={120} onChange={e => onChange({ paymentRef: e.target.value })}/>}
  </div>;
}
