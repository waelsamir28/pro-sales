"use client";
import { useState } from "react";
import { Copy, ExternalLink, LockKeyhole, LogOut, ShieldCheck } from "lucide-react";
import { apiRequest } from "@/components/app-context";
import { Brand } from "@/components/ui";
import { getInstallationId } from "@/lib/installation";

// شاشة القفل: تظهر عند انتهاء الاشتراك المفعّل. الدخول والتفعيل والخروج فقط متاحة
export function LicenseLockScreen({ plan, expires, onChanged }: { plan: string; expires: string; onChanged: () => void }) {
  // تُعرض هذه الشاشة فقط في المتصفح بعد تحميل البيانات، فقراءة معرّف التثبيت هنا آمنة
  const [installation] = useState(() => getInstallationId());
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function activate(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    try { await apiRequest("activate", { key, installation }); setKey(""); onChanged(); }
    catch (err) { setError(err instanceof Error ? err.message : "تعذّر التفعيل"); }
    finally { setBusy(false); }
  }
  async function signOut() {
    setBusy(true);
    try { await apiRequest("logout"); } catch { /* الجلسة قد تكون منتهية بالفعل */ }
    setBusy(false); onChanged();
  }

  return (
    <div className="login-screen">
      <div className="login-decoration one"/><div className="login-decoration two"/>
      <div className="login-card">
        <Brand/>
        <div className="login-title-icon"><LockKeyhole size={28}/></div>
        <h1>انتهى الاشتراك</h1>
        <p>{expires ? `انتهت صلاحية الاشتراك (${plan || "المفعّل"}) في ${expires}.` : "انتهت صلاحية الاشتراك."} لمتابعة العمل أدخل كود التفعيل الجديد.</p>
        <form onSubmit={activate}>
          <div className="hardware-id"><span>معرّف الجهاز</span><strong dir="ltr">{installation || "..."}</strong>
            <button type="button" className="icon-button" title="نسخ المعرّف" onClick={() => navigator.clipboard.writeText(installation).catch(() => {})}><Copy size={14}/></button>
          </div>
          <label className="field"><span>كود التفعيل</span>
            <input dir="ltr" value={key} onChange={e => setKey(e.target.value)} placeholder="الصق كود التفعيل الذي أرسله لك الدعم" autoComplete="off"/>
          </label>
          {error && <p className="form-error">{error}</p>}
          <button className="button button-primary" disabled={!key.trim() || busy || !installation}><ShieldCheck size={16}/>{busy ? "جارٍ التحقق" : "تفعيل الآن"}</button>
        </form>
        <div className="license-contact">
          <a target="_blank" rel="noopener noreferrer" href={`https://wa.me/201222355769?text=${encodeURIComponent(`أرغب في تجديد اشتراك PRO SALES — معرّف ${installation}`)}`}>تواصل مع فريق PRO SALES للتجديد<ExternalLink size={10} style={{ display: "inline", marginRight: 4 }}/></a>
        </div>
        <button type="button" className="button button-outline" disabled={busy} onClick={signOut}><LogOut size={15}/>تسجيل الخروج</button>
      </div>
      <div className="splash-footer">تصميم وتنفيذ م/وائل الجمال | 01222355769</div>
    </div>
  );
}

