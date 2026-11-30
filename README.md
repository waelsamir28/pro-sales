# CASH YOU | كاش يو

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

## Checks

From the project root:

1. `npx next typegen`
2. `npm exec tsc -- --noEmit --pretty false`
3. `npm run build`

The platform-managed build/start tool initializes the database and checks `/api/health`. Apply tables with `npx drizzle-kit push` after database bootstrap.

For browser/integration tests, install Chromium and its OS libraries using Playwright, then run `node tests/smoke.mjs` against a running preview. `TEST_BASE_URL` defaults to `http://127.0.0.1:3000`. Tests exercise all four invoice types, inventory rollback, party balances, installment collection, permissions, backup restoration and the desktop/mobile UI. Screenshots are written to `artifacts/`. The test restores its starting business-data snapshot in a `finally` block. Run it only on an isolated test database, never while cashiers are using production data.

Keyboard shortcuts: **F2** sale, **F3** scanner, **F4** new invoice, **F5** save, **F10** save/print preview, **F12** pay in full, **Ctrl/Cmd+K** global search, **Escape** close overlays.
