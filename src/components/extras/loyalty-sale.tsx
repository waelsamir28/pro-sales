"use client";
import { CreditCard, Gift } from "lucide-react";
import { useApp } from "../app-context";
import { formatMoney, type Party } from "@/lib/types";
import type { SaleOptions } from "./sale-extras";

// صف الولاء وجهاز الفيزا في الفاتورة: استبدال نقاط العميل، وسحب آخر عملية فيزا من الجهاز
export function LoyaltySaleRow({ party, isSale, method, options, onChange, onCardPulled }: {
  party?: Party; isSale: boolean; method: string; options: SaleOptions;
  onChange: (patch: Partial<SaleOptions>) => void; onCardPulled: (amount: number, reference: string) => void;
}) {
  const { data, perform } = useApp();
  const value = Number(data.settings.loyaltyPointValue) || 0;
  if (!isSale) return null;
  const points = party?.points || 0;
  const canRedeem = !!party && value > 0 && points > 0;
  const redeem = Math.min(Math.max(0, Math.trunc(options.redeemPoints || 0)), points);
  async function pullCard() {
    const response = await perform<{ amount: number; reference: string }>("takeCardTransaction", {});
    if (response) onCardPulled(response.result.amount, response.result.reference);
  }
  if (!canRedeem && method !== "فيزا / شبكة") return null;
  return <div className="loyalty-sale-row">
    {canRedeem && <label className="loyalty-redeem"><Gift size={13}/>نقاط العميل: {points}
      <input type="number" min={0} max={points} aria-label="عدد نقاط الاستبدال" value={redeem || ""} placeholder="0"
        onChange={e => onChange({ redeemPoints: Math.min(points, Math.max(0, Math.trunc(Number(e.target.value) || 0))) })}/>
      {redeem > 0 && <span className="credit-hint"><small>خصم {formatMoney(redeem * value)} ج.م</small></span>}
    </label>}
    {method === "فيزا / شبكة" && <button type="button" className="button button-white button-small" onClick={pullCard}><CreditCard size={14}/>سحب عملية الفيزا من الجهاز</button>}
  </div>;
}
