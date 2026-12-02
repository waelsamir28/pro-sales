# PRO SALES | كاش يو

Arabic-first, RTL enterprise point of sale, inventory and account-management web application, built with Next.js App Router, TypeScript, React, PostgreSQL and Drizzle ORM. Cairo fonts are hosted locally.

## Platform scope

This project is a working **web implementation**, not a VB.NET/WPF executable. PostgreSQL is the authoritative database; no local SQLite file is created. Native Windows window controls, access to a hardware identifier, silent printing and positioning a customer display on a physical second monitor require a native desktop host and are not supplied by a browser. The UI exposes browser fullscreen, workspace minimization, session termination, standard print dialogs and a separate customer-display window instead.

## Included workflows

- Four invoice types, barcode/name search, categories, a live cart, partial/full payments, customer/supplier balances, overpayment decisions and receipt previews.
- Transactional stock and cash/account updates, stock availability checks and persisted stocktake adjustments. Saved invoices are immutable.
- Product and party creation/editing/archiving; multi-warehouse product locations and low-stock monitoring.
- Detailed running-balance statements, receipt/payment vouchers and UTF-8 CSV export.
- Credit invoice installment schedules, extra down payments, due-date clamping and partial/full collection.
- Cash movements, categorized operating expenses, opening/closing shifts, sales/purchase/return/profit/best-seller/cash-audit reports.
- Users, role/module permissions checked server-side, salted scrypt password hashes, expiring HTTP-only sessions and login rate limiting.
- Theme/menu/financial-box/receipt/visibility settings, logo upload and reduced-motion support.
- Code128/EAN13 label generation and browser printing.
- JSON business-data backup and transactional restore, including remote HTTPS JSON import when the remote server enables CORS. This is a snapshot import, **not** continuous bidirectional sync.

## Demo access

Login is disabled initially, as requested; the application opens the home dashboard after the two-second splash. Enable login in Settings to enforce authentication. The default administrator is `admin` / `1234`. Change this password and enable login before exposing the application to real users. Seed users `cashier` / `cash1234` and `accountant` / `acc1234` are also available for role testing.

Demo inventory and invoices are inserted once, guarded by a PostgreSQL advisory lock. Financial values are stored using fixed-precision database numeric columns, with currency rounding at transaction boundaries. This is an operational POS/subledger, not a statutory general ledger, tax-filing engine, fiscal-printer certification or payment-gateway integration.

## Configuration

- `DATABASE_URL`: server-only PostgreSQL connection string, already configured by the runtime.
- `CASHYOU_LICENSE_KEY`: optional server-provided activation key. Activation is unavailable until the distributor/operator configures a key; no key is embedded in source.
- `CASHYOU_LICENSE_PLAN`: optional license description shown after activation.
- `APP_HTTPS=true`: set when serving through HTTPS to mark session cookies Secure. Production deployments must use HTTPS.

The licensing screen displays plan information and a distributor contact link. It does not charge a card or pretend to provision a paid subscription. Its installation ID is a random browser installation identifier, not a hardware fingerprint.

Backups contain business data and public user metadata, not password hashes or sessions. Restore preserves existing login accounts, login-enforcement state and licensing. Store backups securely; they contain personal and financial data.

## Operations: backups, notifications, printing

Additional environment variables (all optional, all server-side):

- `CRON_SECRET`: required to protect `/api/cron/backup` and `/api/cron/reminders` (sent as `Authorization: Bearer <secret>`). Without it the cron endpoints accept any caller, so set it in production.
- `BACKUP_ENCRYPTION_KEY`: enables AES-256-GCM encrypted backups (`/api/erp?view=backup&encrypted=1` and scheduled runs). Keep it outside the database.
- `BACKUP_WEBHOOK_URL`: scheduled backups are POSTed to this URL (for example a pre-signed S3 upload endpoint or an automation webhook).
- `WHATSAPP_CLOUD_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID`: WhatsApp Cloud API credentials for invoice, receipt, installment and stock reminders.
- `SMS_API_URL` and `SMS_API_KEY`: generic SMS gateway (the API key is sent as a Bearer token).
- `DRILL_DATABASE_URL`: a separate, disposable Postgres database used by the weekly restore drill (`/api/cron/backup-drill`, Sundays 03:00 UTC). The drill restores the latest backup into it, compares row counts, and records the result in the backup history. It refuses to run if the URL equals `DATABASE_URL` or the database name does not contain `drill`, `test`, or `staging`. The drill wipes that database on every run.

Scheduled jobs are defined in `vercel.json` (daily backup at 02:00, reminders at 08:00, and the restore drill on Sundays at 03:00 UTC). On self-hosted servers, call the same endpoints from cron, or run `npm run backup` with `APP_URL` and `CRON_SECRET` set.

Notifications are written to an outbox table first and sent by the reminders job, so a provider outage never blocks a sale. Without provider credentials, messages are marked `skipped` in the outbox and shown in the Orders → واتساب / SMS tab.

The dashboard shows an alert when the last backup failed or was partial, when no successful backup has run for 36 hours, or when messages failed to send in the last 7 days.

## Stocktake sessions and product import

- **Stocktake session** (Inventory → جلسة جرد بالماسح): scan barcodes to count items, review the differences against system stock, then approve them in one step. A carton barcode adds its unit factor (for example 12 pieces). Every adjustment is recorded in stock moves.
- **Product import** (Inventory → استيراد Excel/CSV): accepts `.csv` (comma or semicolon separated) and `.xlsx`. The file is previewed row by row first, and nothing is saved until you confirm. A file with any error is rejected as a whole. Existing SKUs are updated, new SKUs are created. After saving, the notification offers an Undo that restores previous values and archives the created products. The import log is stored in `cy_import_runs`.

Silent printing and the cash drawer use a small local print agent that you run on the cashier machine. Set its address in Settings → printing (for example `http://localhost:9100`). The agent must implement `POST /print` with `{ text }` and `POST /drawer`.

## Schema changes

The schema lives in `src/db/schema.ts`. Generate a migration with `npm run db:generate` (output in `drizzle/`), then apply it with `npm run db:push`. The first migration (`drizzle/0000_*.sql`) creates all 22 tables, including the purchasing, batch, quotation, reservation, notification and backup tables.

## Checks

From the project root:

1. `npm run typecheck`
2. `npm test`: unit tests for the financial logic (installments, FEFO batches, unit conversion, reports), password and PIN policy, backup encryption, pagination, notifications, stocktake sessions, product import validation, backup verification, operations alerts and WCAG contrast.
3. `npm run build`

On a running server with a clean database: `node tests/api-e2e.mjs` (45 API checks) and `node tests/api-ops.mjs` (stocktake sessions, product import preview, commit, undo, and archive restore). Set `TEST_BASE_URL` for a non-default host. `DRILL_DATABASE_URL` is needed to exercise the weekly restore drill.

CI (`.github/workflows/ci.yml`) runs these three steps on every push and pull request.

The platform-managed build/start tool initializes the database and checks `/api/health`. Apply tables with `npx drizzle-kit push` after database bootstrap.

For browser/integration tests, install Chromium and its OS libraries using Playwright, then run `node tests/smoke.mjs` against a running preview. `TEST_BASE_URL` defaults to `http://127.0.0.1:3000`. Tests exercise all four invoice types, inventory rollback, party balances, installment collection, permissions, backup restoration and the desktop/mobile UI. Screenshots are written to `artifacts/`. The test restores its starting business-data snapshot in a `finally` block. Run it only on an isolated test database, never while cashiers are using production data.

Keyboard shortcuts: **F2** sale, **F3** scanner, **F4** new invoice, **F5** save, **F10** save/print preview, **F12** pay in full, **Ctrl/Cmd+K** global search, **Escape** close overlays.
