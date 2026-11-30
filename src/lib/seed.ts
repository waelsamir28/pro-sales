import { db } from "@/db";
import * as s from "@/db/schema";
import { eq, sql } from "drizzle-orm";
import { defaultSettings, round } from "./types";
import { hashPassword } from "./auth";

let ready: Promise<void> | undefined;
export function ensureSeed() {
  if (!ready) ready = seed().catch(error => { ready = undefined; throw error; });
  return ready;
}
async function seed() {
  await db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(73015941)`);
    const [existing] = await tx.select().from(s.settings).where(eq(s.settings.id, 1)); if (existing) return;
    await tx.insert(s.settings).values({ id: 1, data: { ...defaultSettings } });
    await tx.insert(s.users).values([
      { username: "admin", name: "م. وائل الجمال", passwordHash: hashPassword("1234"), role: "admin", permissions: ["all"] },
      { username: "cashier", name: "أحمد محمد", passwordHash: hashPassword("cash1234"), role: "cashier", permissions: ["sale", "sale-return", "customers"] },
      { username: "accountant", name: "سارة محمود", passwordHash: hashPassword("acc1234"), role: "accountant", permissions: ["reports", "treasury", "installments", "customers", "suppliers"] },
    ]);
    const catalog: [string, string, string, number, number, number, string?][] = [
      ["شاي العروسة 250 جم", "مشروبات", "علبة", 48, 65, 120], ["سكر أبيض 1 كجم", "مواد غذائية", "كيس", 24, 32, 85],
      ["زيت عباد الشمس 1 لتر", "مواد غذائية", "زجاجة", 65, 85, 64], ["أرز الضحى 1 كجم", "مواد غذائية", "كيس", 29, 42, 96],
      ["حليب جهينة كامل الدسم", "ألبان وأجبان", "عبوة", 31, 42, 6], ["قهوة أبو عوف 250 جم", "مشروبات", "علبة", 110, 155, 7],
      ["مكرونة الملكة 400 جم", "مواد غذائية", "كيس", 12, 18, 140], ["جبنة فيتا دومتي 500 جم", "ألبان وأجبان", "عبوة", 38, 55, 42],
      ["مياه معدنية 1.5 لتر", "مشروبات", "زجاجة", 6, 10, 240], ["عصير بيتي برتقال 1 لتر", "مشروبات", "عبوة", 24, 35, 68],
      ["بسكويت دايجستف", "حلويات وسناكس", "علبة", 25, 38, 52], ["شوكولاتة جالاكسي", "حلويات وسناكس", "قطعة", 20, 30, 88],
      ["مسحوق أريال 2.5 كجم", "منظفات", "كيس", 145, 195, 32], ["سائل فيري ليمون 650 مل", "منظفات", "زجاجة", 38, 55, 48],
      ["مناديل فاين 550 منديل", "عناية شخصية", "عبوة", 24, 35, 72], ["صابون دوف 135 جم", "عناية شخصية", "قطعة", 28, 42, 4],
      ["دقيق فاخر 1 كجم", "مواد غذائية", "كيس", 19, 28, 66], ["عدس أصفر 500 جم", "مواد غذائية", "كيس", 29, 42, 48],
      ["تونة صن شاين 185 جم", "معلبات", "علبة", 45, 65, 36], ["صلصة هاينز 300 جم", "معلبات", "علبة", 18, 28, 84],
      ["شيبسي ملح عائلي", "حلويات وسناكس", "كيس", 14, 20, 98], ["نسكافيه كلاسيك 100 جم", "مشروبات", "علبة", 98, 135, 24],
      ["زبدة لورباك 200 جم", "ألبان وأجبان", "عبوة", 85, 115, 28], ["عسل نحل امتنان 450 جم", "مواد غذائية", "عبوة", 95, 135, 34],
    ];
    const prods = await tx.insert(s.products).values(catalog.map((p, i) => ({ sku: `${622100100100 + i}`, name: p[0], category: p[1], unit: p[2], cost: p[3], price: p[4], wholesalePrice: round(p[4] * .92), stock: p[5], minStock: 10, expiry: "2027-08-01", warehouse: i > 19 ? "مخزن الفرع" : "المخزن الرئيسي" }))).returning();
    const people = await tx.insert(s.parties).values([
      { name: "أحمد محمد علي", type: "customer", phone: "01012345678", address: "مدينة نصر، القاهرة", openingBalance: 500, balance: 500 },
      { name: "محمود عبد الرحمن", type: "customer", phone: "01123456789", address: "المعادي، القاهرة", openingBalance: 0, balance: 0 },
      { name: "فاطمة حسن", type: "customer", phone: "01234567890", address: "الدقي، الجيزة", openingBalance: 250, balance: 250 },
      { name: "محمد مصطفى", type: "customer", phone: "01098765432", address: "شبرا، القاهرة", openingBalance: 0, balance: 0 },
      { name: "شركة النور للتوريدات", type: "supplier", phone: "0223456789", address: "العبور، القاهرة", openingBalance: 3500, balance: 3500 },
      { name: "شركة الأمل للمواد الغذائية", type: "supplier", phone: "0234567890", address: "السادس من أكتوبر", openingBalance: 5200, balance: 5200 },
      { name: "مؤسسة البركة التجارية", type: "supplier", phone: "0245678901", address: "العاشر من رمضان", openingBalance: 1800, balance: 1800 },
      { name: "سارة أحمد", type: "customer", phone: "01555667788", address: "التجمع الخامس", openingBalance: 0, balance: 0 },
    ]).returning();
    for (const person of people) if (person.openingBalance) await tx.insert(s.ledger).values({ partyId: person.id, description: "الرصيد الافتتاحي", debit: person.openingBalance, credit: 0, createdAt: new Date(Date.now() - 30 * 86400000) });
    for (let day = 6; day >= 0; day--) {
      for (let j = 0; j < 6; j++) {
        const index = (6 - day) * 6 + j;
        const at = new Date(); at.setDate(at.getDate() - day); at.setHours(9 + j * 2, 12 + j * 6, 0, 0);
        const items = [0, 1, 2, 3].map((_, k) => { const p = prods[(index * 3 + k * 5) % prods.length]; return { productId: p.id, name: p.name, sku: p.sku, unit: p.unit, quantity: 2 + ((index + k) % 8), price: p.price, cost: p.cost }; });
        const total = round(items.reduce((a, b) => a + b.quantity * b.price, 0)); const cost = round(items.reduce((a, b) => a + b.quantity * b.cost, 0));
        const person = people[j % 4]; const paid = j === 2 ? round(total * .4) : total;
        const [inv] = await tx.insert(s.invoices).values({ number: 4959 + index, type: "sale", partyId: person.id, partyName: person.name, total, paid, cost, paymentMethod: j === 2 ? "آجل / تقسيط" : j % 3 === 0 ? "فيزا / شبكة" : "نقدي", userName: j % 2 ? "أحمد محمد" : "م. وائل الجمال", createdAt: at }).returning();
        await tx.insert(s.invoiceItems).values(items.map(i => ({ ...i, invoiceId: inv.id })));
        await tx.insert(s.ledger).values([{ partyId: person.id, invoiceId: inv.id, description: `فاتورة بيع #${inv.number}`, debit: total, credit: 0, createdAt: at }, { partyId: person.id, invoiceId: inv.id, description: `سداد فاتورة #${inv.number}`, debit: 0, credit: paid, createdAt: at }]);
        await tx.update(s.parties).set({ balance: sql`${s.parties.balance} + ${round(total - paid)}` }).where(eq(s.parties.id, person.id));
        await tx.insert(s.cashEntries).values({ type: "in", category: "مبيعات", description: `تحصيل فاتورة #${inv.number}`, amount: paid, paymentMethod: inv.paymentMethod, invoiceId: inv.id, userName: inv.userName, createdAt: at });
        if (j === 2 && day <= 2) {
          const remain = round(total - paid); for (let m = 0; m < 3; m++) { const due = new Date(); due.setDate(due.getDate() + m * 30 - (day === 2 ? 5 : -3)); await tx.insert(s.installments).values({ invoiceId: inv.id, partyId: person.id, amount: m === 2 ? round(remain - round(remain / 3) * 2) : round(remain / 3), paid: 0, dueDate: due.toISOString().slice(0, 10) }); }
        }
      }
    }
    for (let i = 0; i < 3; i++) {
      const p = prods[i]; const total = p.cost * 40; const person = people[4 + i]; const at = new Date(Date.now() - (i + 1) * 86400000);
      const [inv] = await tx.insert(s.invoices).values({ number: 4901 + i, type: "purchase", partyId: person.id, partyName: person.name, total, paid: total, cost: total, paymentMethod: "نقدي", userName: "م. وائل الجمال", createdAt: at }).returning();
      await tx.insert(s.invoiceItems).values({ invoiceId: inv.id, productId: p.id, name: p.name, sku: p.sku, unit: p.unit, quantity: 40, price: p.cost, cost: p.cost });
      await tx.insert(s.ledger).values([{ partyId: person.id, invoiceId: inv.id, description: `فاتورة مشتريات #${inv.number}`, debit: total, credit: 0, createdAt: at }, { partyId: person.id, invoiceId: inv.id, description: `سداد مشتريات #${inv.number}`, debit: 0, credit: total, createdAt: at }]);
      await tx.insert(s.cashEntries).values({ type: "out", category: "مشتريات", description: `فاتورة مشتريات #${inv.number}`, amount: total, invoiceId: inv.id, userName: inv.userName, createdAt: at });
    }
    await tx.insert(s.cashEntries).values([
      { type: "out", category: "كهرباء", description: "سداد فاتورة الكهرباء", amount: 450, userName: "م. وائل الجمال" },
      { type: "out", category: "نثريات", description: "مستلزمات تغليف وأكياس", amount: 200, userName: "أحمد محمد" },
      { type: "out", category: "إيجار", description: "إيجار المتجر الشهري", amount: 3500, userName: "م. وائل الجمال", createdAt: new Date(Date.now() - 5 * 86400000) },
    ]);
    await tx.insert(s.shifts).values({ userName: "م. وائل الجمال", opening: 1500 });
  });
}
