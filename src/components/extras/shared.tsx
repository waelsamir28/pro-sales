"use client";
import { useCallback, useEffect, useState } from "react";
import type { PromotionRule } from "@/lib/promotions";
import type { PricedLine } from "@/lib/promotions";

// شكل البيانات التي يعيدها الخادم من ?view=extras
export interface HeldInvoice { id: number; label: string; createdAt: string; createdBy: string; data: { items: { productId: number; quantity: number; price: number; name: string; sku: string; unit: string; unitFactor?: number; unitId?: number | null; cost: number }[]; partyId: number | null; paymentMethod: string; paid: number } }
export interface AttendanceRow { id: number; userName: string; checkIn: string; checkOut: string | null }
export interface RecurringRow { id: number; description: string; category: string; amount: number; dayOfMonth: number; active: boolean; lastRunMonth: string | null }
export interface DeliveryRow { id: number; invoiceId: number; status: string; driverName: string; address: string; invoiceNumber: number; partyName: string; total: number; updatedAt: string }
export interface LateFeeRow { id: number; installmentId: number; amount: number; months: number; createdAt: string }
export type SegmentValue = "vip" | "regular" | "inactive";
export interface SupplierDue { id: number; name: string; balance: number; nextDueDate: string; nextDueAmount: number }
export interface ExtrasData { segments?: Record<string, SegmentValue>; supplierDues?: SupplierDue[]; held: HeldInvoice[]; attendance: AttendanceRow[]; recurring: RecurringRow[]; deliveries: DeliveryRow[]; promotions: PromotionRule[]; lateFees: LateFeeRow[] }
export type { PricedLine };

export async function fetchExtra<T>(view: string, query = ""): Promise<T> {
  const response = await fetch(`/api/erp?view=${encodeURIComponent(view)}${query}`, { cache: "no-store" });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "تعذّر تحميل البيانات");
  return result as T;
}

// تحميل بيانات من الخادم مع زر إعادة التحميل
export function useExtra<T>(view: string, query = "") {
  const [state, setState] = useState<{ data: T | null; error: string }>({ data: null, error: "" });
  const load = useCallback(() => {
    fetchExtra<T>(view, query).then(data => setState({ data, error: "" })).catch(error => setState({ data: null, error: error instanceof Error ? error.message : "تعذّر التحميل" }));
  }, [view, query]);
  useEffect(() => { load(); }, [load]);
  return { data: state.data, error: state.error, reload: load };
}

export const todayText = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(new Date());

// جلب عند الطلب فقط: لا يبدأ الطلب إلا إذا كان العرض مفعّلاً (view ليس null)
export function useLazyExtra<T>(view: string | null, query = "") {
  const [state, setState] = useState<{ key: string; data: T | null; error: string }>({ key: "", data: null, error: "" });
  const key = `${view}?${query}`;
  useEffect(() => {
    if (!view) return;
    let cancelled = false;
    fetchExtra<T>(view, query)
      .then(data => { if (!cancelled) setState({ key, data, error: "" }); })
      .catch(error => { if (!cancelled) setState({ key, data: null, error: error instanceof Error ? error.message : "تعذّر التحميل" }); });
    return () => { cancelled = true; };
  }, [view, query, key]);
  const current = state.key === key;
  return { data: current ? state.data : null, error: current ? state.error : "", loading: !!view && !current };
}
