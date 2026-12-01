import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import "./comfort.css";
import "./features.css";
import "./operations.css";
export const metadata: Metadata = { title: "CASH YOU | كاش يو — شريك نجاحك", description: "مساحة عمل عربية ذكية للمبيعات والمخزون والحسابات. كل أعمالك، في مكان واحد.", applicationName: "CASH YOU", icons: { icon: "/icon.svg" } };
export default function RootLayout({ children }: { children: ReactNode }) { return <html lang="ar" dir="rtl"><body>{children}</body></html>; }
