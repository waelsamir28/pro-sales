"use client";
import { useSyncExternalStore } from "react";

// مخزن صغير داخل المتصفح (localStorage) يتحدث الواجهة تلقائياً عند التغيير
export interface LocalStore<T> { read: () => T; write: (value: T) => void; subscribe: (listener: () => void) => () => void; fallback: T }
export function createLocalStore<T>(key: string, fallback: T): LocalStore<T> {
  const listeners = new Set<() => void>();
  let cacheRaw: string | null | undefined;
  let cacheValue = fallback;
  return {
    fallback,
    read: () => {
      if (typeof window === "undefined") return fallback;
      const raw = window.localStorage.getItem(key);
      if (raw === cacheRaw) return cacheValue;
      cacheRaw = raw;
      try { cacheValue = raw ? (JSON.parse(raw) as T) : fallback; } catch { cacheValue = fallback; }
      return cacheValue;
    },
    write: value => { window.localStorage.setItem(key, JSON.stringify(value)); listeners.forEach(listener => listener()); },
    subscribe: listener => { listeners.add(listener); const onStorage = () => listener(); window.addEventListener("storage", onStorage); return () => { listeners.delete(listener); window.removeEventListener("storage", onStorage); }; },
  };
}
export function useLocalStore<T>(store: LocalStore<T>): T { return useSyncExternalStore(store.subscribe, store.read, () => store.fallback); }

// المفضلة: أرقام الأصناف المختارة على هذا الجهاز
export const favoritesStore = createLocalStore<number[]>("cy-favorites", []);
// ترتيب بطاقات الرئيسية الذي يسحبه المستخدم على هذا الجهاز
export const homeOrderStore = createLocalStore<string[]>("cy-home-order", []);

export function applyHomeOrder<T extends { id: string }>(list: T[], order: string[]): T[] {
  if (!order.length) return list;
  const rank = new Map(order.map((id, index) => [id, index]));
  return [...list].sort((a, b) => (rank.get(a.id) ?? 999) - (rank.get(b.id) ?? 999));
}
// ينقل العنصر "from" إلى موضع العنصر "to"
export function moveId(ids: string[], from: string, to: string): string[] {
  const next = ids.filter(id => id !== from);
  const at = next.indexOf(to);
  next.splice(at < 0 ? next.length : at, 0, from);
  return next;
}
