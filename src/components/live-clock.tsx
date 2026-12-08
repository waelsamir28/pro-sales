"use client";
import { useEffect, useState } from "react";

// الساعة في التذييل تحدّث نفسها فقط. لو كانت في الجذر لأعادت رسم التطبيق كله كل ثانية
export function LiveClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  return <span className="live-clock" suppressHydrationWarning>{now.toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" })}<span>·</span>{now.toLocaleDateString("en-GB")}</span>;
}
