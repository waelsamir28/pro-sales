"use client";
import { useReducer } from "react";
import { BadgeCheck, X } from "lucide-react";
import { useApp } from "@/components/app-context";

// نافذة صغيرة عائمة بعد التفعيل مباشرة. تظهر مرة واحدة لكل تفعيل، ثم تُغلق نهائياً على هذا الجهاز
export function ActivationWelcome() {
  const { data } = useApp();
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const at = data?.settings.licenseActivatedAt;
  if (!at || typeof window === "undefined") return null;
  const storageKey = `ps-welcome:${at}`;
  if (window.localStorage.getItem(storageKey)) return null;
  const close = () => { window.localStorage.setItem(storageKey, "1"); bump(); };
  return (
    <aside className="activation-welcome" role="status" aria-live="polite">
      <div className="activation-welcome-icon"><BadgeCheck size={20} /></div>
      <p>تم تفعيل PRO SALES بنجاح. شكراً لثقتك بنا، نتمنى لك تجربة ممتعة.</p>
      <button type="button" className="activation-welcome-close" onClick={close} aria-label="إغلاق"><X size={14} /></button>
    </aside>
  );
}
