"use client";
import { useEffect, useRef, useState } from "react";
import { Maximize, ShoppingBag } from "lucide-react";
import { formatMoney, type CartItem } from "@/lib/types";

// اقتراح 50: شاشة العميل — الأصناف والإجمالي والباقي، ورسائل ترويجية تتبدل تلقائياً
interface View { cart: CartItem[]; total: number; paid: number; remaining: number; storeName: string; logo?: string; promos?: string[] }
const EMPTY: View = { cart: [], total: 0, paid: 0, remaining: 0, storeName: "PRO SALES" };
const DEFAULT_PROMO = "شكراً لثقتكم بنا، سعداء بخدمتكم دائماً";

export default function CustomerDisplay() {
  const [view, setView] = useState<View>(EMPTY);
  const [tick, setTick] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const channel = new BroadcastChannel("cashyou-display");
    channel.onmessage = event => { if (Array.isArray(event.data?.cart)) setView({ ...EMPTY, ...event.data }); };
    channel.postMessage({ type: "ready" });
    return () => channel.close();
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setTick(t => t + 1), 6000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: reduce ? "auto" : "smooth" });
  }, [view.cart.length]);

  const promos = view.promos && view.promos.length ? view.promos : [DEFAULT_PROMO];
  const promo = promos[tick % promos.length];
  const idle = view.cart.length === 0;
  const pieces = view.cart.reduce((sum, item) => sum + item.quantity, 0);
  const change = view.paid - view.total;

  return <main className="cd-root" dir="rtl">
    <header className="cd-header">
      <div className="cd-store">{view.logo ? (
          // eslint-disable-next-line @next/next/no-img-element -- الشعار data URL من الإعدادات، و next/image لا يدعمه
          <img src={view.logo} alt="" />
        ) : <ShoppingBag size={28} />}<strong>{view.storeName}</strong></div>
      <button type="button" className="cd-fullscreen" onClick={() => { document.documentElement.requestFullscreen?.().catch(() => undefined); }} aria-label="ملء الشاشة"><Maximize size={18} />ملء الشاشة</button>
    </header>
    {idle ? <section className="cd-idle">
      <h1>أهلاً بكم في {view.storeName}</h1>
      <p key={promo} className="cd-promo">{promo}</p>
    </section> : <section className="cd-body">
      <div className="cd-items" ref={listRef} aria-live="polite">
        <div className="cd-items-head"><span>الصنف</span><span>الكمية</span><span>السعر</span><span>الإجمالي</span></div>
        {view.cart.map((item, index) => <div key={item.productId} className={`cd-item ${index === view.cart.length - 1 ? "latest" : ""}`}>
          <strong>{item.name}</strong><span>{item.quantity} {item.unit}</span><span>{formatMoney(item.price)}</span><b>{formatMoney(item.price * item.quantity)}</b>
        </div>)}
      </div>
      <aside className="cd-totals">
        <span className="cd-pieces">عدد القطع: {pieces}</span>
        <div className="cd-total-main"><span>الإجمالي</span><strong>{formatMoney(view.total)} <small>ج.م</small></strong></div>
        <div className="cd-sub"><span>المدفوع</span><b>{formatMoney(view.paid)} ج.م</b></div>
        <div className={`cd-sub ${change >= 0 ? "change" : "due"}`}><span>{change >= 0 ? "الباقي للعميل" : "المتبقي"}</span><b>{formatMoney(Math.abs(change))} ج.م</b></div>
      </aside>
    </section>}
    {!idle && <footer className="cd-footer"><p key={`f-${promo}`}>{promo}</p></footer>}
  </main>;
}
