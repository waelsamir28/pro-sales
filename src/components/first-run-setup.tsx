"use client";
import { useState, type FormEvent } from "react";
import { AlertCircle, LoaderCircle, ShieldCheck } from "lucide-react";

// أول تشغيل: إنشاء حساب المدير من نفس شاشة الدخول (لا يوجد مستخدم افتراضي)
export function FirstRunSetup({ onDone }: { onDone: () => Promise<void> }) {
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (password !== confirm) { setError("كلمتا المرور غير متطابقتين"); return; }
    setPending(true);
    try {
      const response = await fetch("/api/erp", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "setupFirstUser", name, username, password }) });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(json.error || "تعذّر إنشاء الحساب");
      await onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "تعذّر إنشاء الحساب");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <div className="login-title-icon"><ShieldCheck size={28} /></div>
      <h1>مرحباً بك في PRO SALES</h1>
      <p>أنشئ حساب مدير النظام للبدء. هذا الحساب يملك كل الصلاحيات.</p>
      <form onSubmit={submit}>
        <label className="field"><span>الاسم الكامل</span><input value={name} onChange={e => setName(e.target.value)} placeholder="مثال: م. أحمد علي" required /></label>
        <label className="field"><span>اسم الدخول</span><input dir="ltr" value={username} onChange={e => setUsername(e.target.value)} placeholder="admin" autoComplete="username" required /></label>
        <label className="field"><span>كلمة المرور</span><input type="password" dir="ltr" value={password} onChange={e => setPassword(e.target.value)} placeholder="8 أحرف على الأقل، فيها حرف ورقم" autoComplete="new-password" required /></label>
        <label className="field"><span>تأكيد كلمة المرور</span><input type="password" dir="ltr" value={confirm} onChange={e => setConfirm(e.target.value)} autoComplete="new-password" required /></label>
        {error && <div className="form-error"><AlertCircle size={15} />{error}</div>}
        <button type="submit" className="button button-primary login-button" disabled={pending}>{pending ? <LoaderCircle className="spin" size={18} /> : <ShieldCheck size={18} />}إنشاء الحساب والدخول</button>
      </form>
    </>
  );
}
