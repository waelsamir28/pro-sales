// اقتراح 4: سكربت النسخ الاحتياطي للاستضافة الذاتية (Cron على السيرفر)
// الاستخدام: APP_URL=https://example.com CRON_SECRET=... node scripts/backup.mjs
const base = (process.env.APP_URL || "http://127.0.0.1:3000").replace(/\/$/, "");
const secret = process.env.CRON_SECRET || "";
const response = await fetch(`${base}/api/cron/backup`, {
  headers: secret ? { Authorization: `Bearer ${secret}` } : {},
  signal: AbortSignal.timeout(120000),
});
const data = await response.json().catch(() => ({}));
console.log(JSON.stringify(data, null, 2));
process.exit(response.ok && data.ok ? 0 : 1);
