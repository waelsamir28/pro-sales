"use client";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Gift, Info } from "lucide-react";

// بطاقة الولاء للعميل: نقاطه وQR يفتح صفحة رصيده العامة (لا تظهر إلا بعد ضبط رابط الاستعلام في الإعدادات)
export function PartyLoyaltyCard({ baseUrl, token, points }: { baseUrl: string; token: string; points: number }) {
  const url = baseUrl && token ? `${baseUrl.replace(/\/+$/, "")}/balance/${token}` : "";
  // نحفظ الرابط مع الصورة، فلا تظهر صورة قديمة إذا تغيّر الرابط
  const [qr, setQr] = useState<{ url: string; src: string }>({ url: "", src: "" });
  useEffect(() => {
    let alive = true;
    if (!url) return;
    QRCode.toDataURL(url, { width: 150, margin: 1 }).then(value => { if (alive) setQr({ url, src: value }); }).catch(() => undefined);
    return () => { alive = false; };
  }, [url]);
  const src = qr.url === url ? qr.src : "";
  return <div className="party-loyalty">
    <div className="party-loyalty-points"><Gift size={16}/><span>نقاط الولاء</span><strong>{points}</strong></div>
    {url ? <div className="party-loyalty-qr">{src && <img src={src} alt="QR رصيد العميل" width={150} height={150}/>}<small dir="ltr">{url}</small></div>
      : <div className="form-info" style={{ marginBottom: 0 }}><Info size={16}/>حدد رابط الاستعلام العام في الإعدادات ليظهر QR للعميل.</div>}
  </div>;
}
