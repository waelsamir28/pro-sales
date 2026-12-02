import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./fonts.css";
import "./globals.css";
import "./home-cards.css";
import "./comfort.css";
import "./features.css";
import "./operations.css";
import "./themes.css";
import "./design.css";
import "./extras.css";
export const metadata: Metadata = { title: "PRO SALES | شريك نجاحك", description: "مساحة عمل عربية ذكية للمبيعات والمخزون والحسابات. كل أعمالك، في مكان واحد.", applicationName: "PRO SALES", icons: { icon: "/icon.svg" } };
export default function RootLayout({ children }: { children: ReactNode }) { return <html lang="ar" dir="rtl"><body>{children}</body></html>; }
