"use client";
import { useEffect, useState } from "react";
import { LogOut, DatabaseBackup } from "lucide-react";
import { Modal } from "./ui";
import { apiRequest, useApp } from "./app-context";

// عند الإغلاق من نافذة البرنامج على الكمبيوتر فقط: سؤالان قبل الخروج
// 1) هل تريد الخروج؟  2) هل تريد عمل نسخ احتياطي الآن قبل الخروج؟
export function ExitPrompt() {
  const { toast } = useApp();
  const [step, setStep] = useState<"quit" | "backup" | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const bridge = window.proSalesDesktop;
    if (!bridge?.onCloseRequest) return;
    return bridge.onCloseRequest(() => { setBusy(false); setStep("quit"); });
  }, []);

  async function quitNow() {
    setStep(null);
    await window.proSalesDesktop?.quitConfirmed?.();
  }

  async function backupThenQuit() {
    setBusy(true);
    try {
      const response = await apiRequest<{ status: string; error?: string }>("createBackup");
      if (response.result.status === "success") { await quitNow(); return; }
      toast(response.result.error || "تعذّر عمل النسخة الاحتياطية، لم يُغلق البرنامج", "error");
      setStep(null);
    } catch (error) {
      toast(error instanceof Error ? error.message : "تعذّر عمل النسخة الاحتياطية، لم يُغلق البرنامج", "error");
      setStep(null);
    } finally {
      setBusy(false);
    }
  }

  if (!step) return null;
  if (step === "quit") {
    return <Modal title="الخروج من البرنامج" icon={LogOut} onClose={() => setStep(null)} className="exit-prompt">
      <p className="exit-prompt-text">هل تريد الخروج ؟</p>
      <div className="exit-prompt-actions">
        <button className="button button-primary" onClick={() => setStep("backup")}>نعم</button>
        <button className="button button-white" onClick={() => setStep(null)}>لا</button>
      </div>
    </Modal>;
  }
  return <Modal title="نسخة احتياطية" icon={DatabaseBackup} onClose={() => !busy && setStep(null)} className="exit-prompt">
    <p className="exit-prompt-text">هل تريد عمل نسخ احتياطى الان قبل الخروج ؟</p>
    <div className="exit-prompt-actions">
      <button className="button button-primary" disabled={busy} onClick={backupThenQuit}>{busy ? "جارٍ عمل النسخة…" : "نعم"}</button>
      <button className="button button-white" disabled={busy} onClick={quitNow}>لا</button>
    </div>
  </Modal>;
}
