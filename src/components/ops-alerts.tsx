"use client";
import { useMemo } from "react";
import { AlertTriangle, ArrowLeft } from "lucide-react";
import { useApp } from "./app-context";
import { buildOpsAlerts } from "@/lib/ops-alerts";

// اقتراح 35: شريط تنبيهات التشغيل على لوحة التحكم، يظهر فقط عند وجود مشكلة
export function OpsAlertsBanner() {
  const { data, navigate } = useApp();
  const alerts = useMemo(() => buildOpsAlerts({ backupRuns: data.backupRuns, notifications: data.notifications, now: new Date() }), [data.backupRuns, data.notifications]);
  if (!alerts.length) return null;
  return <section className="ops-alerts" aria-label="تنبيهات التشغيل">
    {alerts.map(alert => <div key={alert.id} className={`ops-alert ${alert.tone}`} role={alert.tone === "danger" ? "alert" : "status"}>
      <AlertTriangle size={18} />
      <div><strong>{alert.title}</strong><span>{alert.detail}</span></div>
      <button type="button" className="button button-white button-small" onClick={() => navigate(alert.target)}>فتح<ArrowLeft size={14} /></button>
    </div>)}
  </section>;
}
