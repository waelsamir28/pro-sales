// يعمل عند بدء خادم Next.js. في نسخة سطح المكتب (CASHYOU_AUTO_MIGRATE=1) يطبّق الترحيلات قبل استقبال الطلبات.
// في النشر العادي على الخادم أو Vercel لا يفعل شيئاً، والترحيل يبقى عبر `npm run db:push` كما هو.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.CASHYOU_AUTO_MIGRATE !== "1") return;
  const { runMigrations } = await import("@/lib/migrate");
  await runMigrations();
  console.log("PRO SALES: قاعدة البيانات جاهزة");
}
