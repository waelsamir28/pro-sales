"use client";
import { useEffect, useState } from "react";
import { DownloadCloud, LoaderCircle, X } from "lucide-react";
import type { DesktopUpdateInfo, DesktopUpdateProgress } from "@/types/pro-sales-desktop";

// إشعار تحديث عائم في تطبيق سطح المكتب فقط: يظهر عند صدور إصدار أحدث، وفيه "تحديث الآن" و"لاحقاً"
export function DesktopUpdateBanner() {
  const [update, setUpdate] = useState<DesktopUpdateInfo | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [progress, setProgress] = useState<DesktopUpdateProgress | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const bridge = window.proSalesDesktop;
    if (!bridge?.onUpdateAvailable) return;
    const offAvailable = bridge.onUpdateAvailable(info => { setUpdate(info); setDismissed(false); setError(""); });
    const offProgress = bridge.onUpdateProgress?.(value => setProgress(value)) ?? (() => undefined);
    bridge.currentUpdate?.().then(info => { if (info) setUpdate(info); }).catch(() => undefined);
    return () => { offAvailable(); offProgress(); };
  }, []);

  if (!update || dismissed) return null;

  async function install() {
    const bridge = window.proSalesDesktop;
    if (!bridge?.installUpdate) return;
    setBusy(true); setError(""); setProgress({ percent: 0, stage: "download" });
    const result = await bridge.installUpdate();
    setBusy(false);
    if (!result.ok) { setError(result.message || "تعذّر تنزيل التحديث"); setProgress(null); }
  }

  return <aside className="update-banner" role="status" aria-live="polite">
    <span className="update-banner-icon"><DownloadCloud size={20}/></span>
    <div className="update-banner-text">
      <strong>يتوفر تحديث جديد: الإصدار {update.version}</strong>
      {busy && progress?.stage === "launch" ? <small>جاري تشغيل المثبّت، سيُغلق البرنامج الآن…</small>
        : busy ? <small>جاري التنزيل {progress?.percent ?? 0}%</small>
        : <small>يُغلق البرنامج أثناء التثبيت، وبياناتك تبقى محفوظة.</small>}
      {error && <small className="update-banner-error">{error}</small>}
    </div>
    <div className="update-banner-actions">
      <button type="button" className="button button-primary button-small" onClick={install} disabled={busy}>
        {busy ? <LoaderCircle size={14} className="spin"/> : <DownloadCloud size={14}/>}تحديث الآن
      </button>
      <button type="button" className="button button-white button-small" onClick={() => setDismissed(true)} disabled={busy}><X size={14}/>لاحقاً</button>
    </div>
  </aside>;
}
