// صفحة عامة للعميل (من QR): الاسم والرصيد والنقاط فقط، ولا تظهر إلا بالرمز العشوائي للحساب
import { eq } from "drizzle-orm";
import { db } from "@/db";
import * as s from "@/db/schema";
import { defaultSettings, formatMoney } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function PublicBalance({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [party] = /^[a-f0-9]{32}$/.test(token) ? await db.select().from(s.parties).where(eq(s.parties.publicToken, token)).limit(1) : [];
  const [cfgRow] = await db.select().from(s.settings).where(eq(s.settings.id, 1));
  const storeName = String((cfgRow?.data as { storeName?: string } | undefined)?.storeName || defaultSettings.storeName || "PRO SALES");
  return (
    <main dir="rtl" style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: "#f4f6fb", fontFamily: "Cairo, sans-serif", padding: 16 }}>
      <section style={{ width: "min(420px, 100%)", background: "#fff", borderRadius: 16, padding: 24, boxShadow: "0 10px 30px rgba(0,0,0,.08)", textAlign: "center" }}>
        <h1 style={{ fontSize: 18, margin: "0 0 4px" }}>{storeName}</h1>
        {party ? (
          <>
            <p style={{ margin: "0 0 16px", color: "#555" }}>{party.name}</p>
            <div style={{ fontSize: 14, color: "#555" }}>الرصيد</div>
            <div style={{ fontSize: 26, fontWeight: 700 }}>{formatMoney(party.balance)} ج.م</div>
            <div style={{ fontSize: 14, color: "#555", marginTop: 14 }}>نقاط الولاء</div>
            <div style={{ fontSize: 22, fontWeight: 700 }}>{party.points}</div>
          </>
        ) : (
          <p style={{ color: "#b00020" }}>الرابط غير صحيح أو منتهي.</p>
        )}
      </section>
    </main>
  );
}
