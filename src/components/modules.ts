import { ShoppingCart, ShoppingBag, Undo2, RotateCcw, Package, UsersRound, Truck, CalendarClock, Wallet, ChartNoAxesCombined, ShieldCheck, Settings2, Database, BadgeCheck, ClipboardList } from "lucide-react";
import type { LucideIcon } from "lucide-react";
export interface AppModule { id: string; title: string; description: string; icon: LucideIcon; color: string; tint: string; shortcut?: string; group: string }
export const modules: AppModule[] = [
  { id: "sale", title: "فاتورة بيع سريع", description: "بيع أسرع، تجربة أسهل", icon: ShoppingCart, color: "#0f8779", tint: "#edf8f5", shortcut: "F2", group: "الفواتير" },
  { id: "purchase", title: "فاتورة مشتريات", description: "توريد وتنظيم مشترياتك", icon: ShoppingBag, color: "#3977d5", tint: "#f0f5fd", group: "الفواتير" },
  { id: "sale-return", title: "مرتجع مبيعات", description: "إدارة مرتجعات العملاء", icon: Undo2, color: "#dd8a2f", tint: "#fff7ec", group: "الفواتير" },
  { id: "purchase-return", title: "مرتجع مشتريات", description: "إرجاع الأصناف للموردين", icon: RotateCcw, color: "#d87171", tint: "#fdf1f1", group: "الفواتير" },
  { id: "inventory", title: "المخازن والأصناف", description: "المخزون والجرد والباركود", icon: Package, color: "#8270ce", tint: "#f4f1fc", group: "الإدارة" },
  { id: "customers", title: "العملاء وكشوف الحساب", description: "عملاؤك، في مكان واحد", icon: UsersRound, color: "#349ca9", tint: "#edf8fa", group: "الحسابات" },
  { id: "suppliers", title: "الموردين وحساباتهم", description: "شراكاتك تحت السيطرة", icon: Truck, color: "#5d83b9", tint: "#eff4fa", group: "الحسابات" },
  { id: "installments", title: "الأقساط والدفعات", description: "متابعة مواعيد التحصيل", icon: CalendarClock, color: "#d59131", tint: "#fdf7ec", group: "الحسابات" },
  { id: "treasury", title: "الخزينة والمصروفات", description: "راقب كل حركة مالية", icon: Wallet, color: "#45977c", tint: "#eef8f3", group: "الحسابات" },
  { id: "reports", title: "التقارير والأرباح", description: "قرارات أذكى برؤية أوضح", icon: ChartNoAxesCombined, color: "#5776c7", tint: "#eff2fc", group: "الإدارة" },
  { id: "users", title: "المستخدمين والصلاحيات", description: "فريق منظم، بيانات آمنة", icon: ShieldCheck, color: "#9e73b3", tint: "#f8f1fa", group: "النظام" },
  { id: "settings", title: "الإعدادات الشاملة", description: "مساحة عمل على ذوقك", icon: Settings2, color: "#6a8296", tint: "#f0f4f7", group: "النظام" },
  { id: "database", title: "ربط قاعدة البيانات", description: "اتصال آمن ونسخ احتياطي", icon: Database, color: "#499c96", tint: "#eef8f6", group: "النظام" },
  { id: "license", title: "تفعيل البرنامج", description: "خطوتك نحو نمو مستمر", icon: BadgeCheck, color: "#b59645", tint: "#fbf8ed", group: "النظام" },
];
