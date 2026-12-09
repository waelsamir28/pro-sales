"use client";
import { useState } from "react";
import { AlertTriangle, Trash2 } from "lucide-react";
import { useApp } from "../app-context";

const CONFIRM_PHRASE = "حذف كل البيانات";

// مسح كل البيانات للبدء من جديد: للمدير فقط، بكلمة مروره وعبارة تأكيد مكتوبة بالضبط
export function DangerZone() {
  const { perform, pending } = useApp();
  const [password, setPassword] = useState(""); const [phrase, setPhrase] = useState("");
  const [askingSure, setAskingSure] = useState(false);
  const ready = !!password && phrase.trim() === CONFIRM_PHRASE;
  async function wipe() {
    if (!ready) return;
    const result = await perform("wipeData", { password, confirm: phrase.trim() }, "تم مسح كل البيانات. أنشئ مدير النظام للبدء من جديد");
    setAskingSure(false);
    if (result) { setPassword(""); setPhrase(""); }
  }
  return <section className="panel settings-card danger-zone">
    <div className="settings-card-heading"><span><AlertTriangle size={21}/></span><div><h2>مسح كل البيانات</h2><p>يحذف الأصناف والعملاء والموردين والفواتير والحركات والمستخدمين، ويعيد التطبيق كأنه جديد. الترخيص والإعدادات الفنية تبقى.</p></div></div>
    <div className="form-grid">
      <label className="field"><span>كلمة مرور المدير</span><input type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)}/></label>
      <label className="field"><span>اكتب «{CONFIRM_PHRASE}» للتأكيد</span><input value={phrase} onChange={e => setPhrase(e.target.value)} placeholder={CONFIRM_PHRASE}/></label>
    </div>
    {askingSure ? <div className="danger-zone-confirm" role="alertdialog" aria-label="تأكيد المسح"><p>هل أنت متأكد من مسح كل البيانات؟ لا يمكن التراجع عن هذا.</p><div className="danger-zone-actions"><button className="button button-danger" disabled={pending} onClick={wipe}><Trash2 size={16}/>نعم</button><button className="button button-white" disabled={pending} onClick={() => setAskingSure(false)}>إلغاء</button></div></div> : <div className="danger-zone-actions"><button className="button button-danger" disabled={!ready || pending} onClick={() => setAskingSure(true)}><Trash2 size={16}/>مسح كل البيانات نهائياً</button></div>}
  </section>;
}
