// اقتراح 35: تنبيهات التشغيل — فشل النسخ الاحتياطي وفشل إرسال الرسائل
export interface OpsBackupRun { status: string; createdAt: string; error?: string | null }
export interface OpsNotification { status: string; channel: string; createdAt: string; error?: string | null }
export interface OpsAlert { id: string; tone: "danger" | "warning"; title: string; detail: string; target: "settings" | "orders" }

export const STALE_BACKUP_HOURS = 36;
export const MESSAGE_FAILURE_WINDOW_DAYS = 7;

export function buildOpsAlerts(input: { backupRuns: OpsBackupRun[]; notifications: OpsNotification[]; now: Date }): OpsAlert[] {
  const alerts: OpsAlert[] = [];
  const hour = 3_600_000;
  const runs = [...input.backupRuns].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const latest = runs[0];
  if (latest && latest.status !== "success") {
    alerts.push({
      id: "backup-failed", tone: "danger", target: "settings",
      title: latest.status === "partial" ? "آخر نسخة احتياطية لم تكتمل" : "فشلت آخر نسخة احتياطية",
      detail: latest.error ? latest.error.slice(0, 160) : "راجع إعدادات النسخ الاحتياطي وتأكد من الاتصال بوجهة الرفع",
    });
  } else if (latest) {
    const lastSuccess = Date.parse(latest.createdAt);
    const ageHours = (input.now.getTime() - lastSuccess) / hour;
    if (ageHours > STALE_BACKUP_HOURS) {
      alerts.push({ id: "backup-stale", tone: "warning", target: "settings", title: "لم تُنفَّذ نسخة احتياطية منذ أكثر من 36 ساعة", detail: `آخر نسخة ناجحة قبل ${Math.floor(ageHours)} ساعة` });
    }
  }
  const windowStart = input.now.getTime() - MESSAGE_FAILURE_WINDOW_DAYS * 24 * hour;
  const failed = input.notifications.filter(n => n.status === "failed" && Date.parse(n.createdAt) >= windowStart);
  if (failed.length) {
    const channels = [...new Set(failed.map(n => (n.channel === "sms" ? "SMS" : "واتساب")))].join(" و ");
    const reason = failed.find(n => n.error)?.error;
    alerts.push({
      id: "messages-failed", tone: "danger", target: "orders",
      title: `فشل إرسال ${failed.length} ${failed.length === 1 ? "رسالة" : "رسائل"} (${channels})`,
      detail: reason ? reason.slice(0, 160) : `آخر ${MESSAGE_FAILURE_WINDOW_DAYS} أيام. راجع تبويب واتساب / SMS لإعادة المحاولة`,
    });
  }
  return alerts;
}
