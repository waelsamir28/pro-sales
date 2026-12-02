"use client";
import { useEffect, useState, type FormEvent } from "react";
import { Lock } from "lucide-react";
import { apiRequest, useApp } from "../app-context";

// قفل الشاشة بعد خمول محدد: يطلب الرقم السري للمستخدم الحالي
export function IdleLock() {
  const { data } = useApp();
  const minutes = data?.settings.lockMinutes || 0;
  const [locked, setLocked] = useState(false);
  const [pin, setPin] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    if (!minutes || locked) return;
    let timer: ReturnType<typeof setTimeout>;
    const reset = () => { clearTimeout(timer); timer = setTimeout(() => setLocked(true), minutes * 60000); };
    const events = ["mousemove", "keydown", "mousedown", "touchstart"];
    events.forEach(name => window.addEventListener(name, reset, { passive: true }));
    reset();
    return () => { clearTimeout(timer); events.forEach(name => window.removeEventListener(name, reset)); };
  }, [minutes, locked]);
  async function unlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const user = data.currentUser;
      if (user.hasPin) await apiRequest("pinLogin", { username: user.username, pin });
      else await apiRequest("login", { username: user.username, password });
      setLocked(false); setPin(""); setPassword(""); setError("");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "الرقم السري غير صحيح");
    }
  }
  if (!locked || !data) return null;
  return <div className="idle-lock-overlay" role="dialog" aria-modal="true" aria-label="الشاشة مقفولة">
    <form className="idle-lock-card" onSubmit={unlock}>
      <span className="idle-lock-icon"><Lock size={26}/></span>
      <h2>الشاشة مقفولة</h2>
      <p>أدخل الرقم السري لحسابك ({data.currentUser.name}) للمتابعة</p>
      {data.currentUser.hasPin
        ? <input type="password" inputMode="numeric" autoFocus aria-label="الرقم السري" value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="••••"/>
        : <input type="password" autoFocus aria-label="كلمة المرور" value={password} onChange={e => setPassword(e.target.value)} placeholder="كلمة المرور"/>}
      {error && <p className="idle-lock-error">{error}</p>}
      <button className="button button-primary" disabled={data.currentUser.hasPin ? pin.length < 4 : !password}>فتح الشاشة</button>
    </form>
  </div>;
}

// شريط تنبيه عند تفعيل وضع التدريب
export function TrainingBanner() {
  const { data } = useApp();
  if (!data?.settings.trainingMode) return null;
  return <div className="training-banner" role="status">وضع التدريب مفعّل: العمليات لا تُحفظ فعلياً</div>;
}
