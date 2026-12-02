"use client";
import { createContext, useContext } from "react";
import type { AppData, Screen, ModalKind, Product, Party, User, Invoice, Installment, Batch, PurchaseOrder, Quotation, Reservation } from "@/lib/types";
export interface ReceiptData { label?: string; partyName?: string; amount?: number; id?: number; description?: string; createdAt?: string; invoice?: Invoice }
export interface ModalPayload { product?: Product; party?: Party; user?: User; invoice?: Invoice; installment?: Installment; partyType?: string; mode?: string; receipt?: ReceiptData; title?: string; message?: string; onConfirm?: () => void | Promise<void>; save?: (resolution: string) => void | Promise<void>; total?: number; paid?: number; previousBalance?: number; batch?: Batch; purchaseOrder?: PurchaseOrder; quotation?: Quotation; reservation?: Reservation; onScan?: (code: string) => void }
export interface AppContextType {
  data: AppData; screen: Screen; navigate: (screen: string) => void;
  openModal: (kind: ModalKind, payload?: ModalPayload) => void; closeModal: () => void;
  toast: (message: string, type?: "success" | "error" | "info", action?: { label: string; onClick: () => void }) => void;
  perform: <T = unknown>(action: string, payload: Record<string, unknown>, success?: string) => Promise<{ result: T } | null>;
  refresh: () => Promise<void>; pending: boolean;
}
export const AppContext = createContext<AppContextType | null>(null);
export function useApp() { const context = useContext(AppContext); if (!context) throw new Error("PRO SALES context missing"); return context; }
export async function apiRequest<T = unknown>(action: string, payload: Record<string, unknown> = {}) { const response = await fetch("/api/erp", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...payload, action }) }); const result = await response.json(); if (!response.ok) throw new Error(result.error || "تعذّر الاتصال بالخادم"); return result as { ok: boolean; result: T }; }
