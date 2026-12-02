import { pgTable, serial, text, integer, numeric, timestamp, boolean, jsonb, index } from "drizzle-orm/pg-core";

const money = (name: string) => numeric(name, { precision: 14, scale: 2, mode: "number" });
export const products = pgTable("cy_products", {
  id: serial("id").primaryKey(), sku: text("sku").notNull().unique(), name: text("name").notNull(),
  category: text("category").notNull(), unit: text("unit").notNull().default("قطعة"),
  cost: money("cost").notNull().default(0), price: money("price").notNull(), wholesalePrice: money("wholesale_price").notNull().default(0),
  stock: integer("stock").notNull().default(0), minStock: integer("min_stock").notNull().default(10),
  expiry: text("expiry"), warehouse: text("warehouse").notNull().default("المخزن الرئيسي"), active: boolean("active").notNull().default(true),
}, t => [index("cy_products_sku_idx").on(t.sku), index("cy_products_category_idx").on(t.category), index("cy_products_active_idx").on(t.active)]);
export const parties = pgTable("cy_parties", {
  id: serial("id").primaryKey(), name: text("name").notNull(), type: text("type").notNull(), phone: text("phone").notNull().default(""),
  address: text("address").notNull().default(""), notes: text("notes").notNull().default(""), openingBalance: money("opening_balance").notNull().default(0),
  balance: money("balance").notNull().default(0), creditLimit: money("credit_limit").notNull().default(10000), active: boolean("active").notNull().default(true), nextDueDate: text("next_due_date").notNull().default(""), nextDueAmount: money("next_due_amount").notNull().default(0),
  addresses: jsonb("addresses").$type<string[]>().notNull().default([]), points: integer("points").notNull().default(0), publicToken: text("public_token").notNull().default(""),
}, t => [index("cy_parties_type_idx").on(t.type), index("cy_parties_active_idx").on(t.active)]);
export const invoices = pgTable("cy_invoices", {
  id: serial("id").primaryKey(), number: integer("number").notNull().unique(), type: text("type").notNull(),
  partyId: integer("party_id").references(() => parties.id), partyName: text("party_name").notNull(),
  total: money("total").notNull(), paid: money("paid").notNull(), cost: money("cost").notNull().default(0),
  paymentMethod: text("payment_method").notNull().default("نقدي"), paymentRef: text("payment_ref").notNull().default(""), userName: text("user_name").notNull(),
  discount: money("discount").notNull().default(0), loyaltyEarned: integer("loyalty_earned").notNull().default(0), loyaltyRedeemed: integer("loyalty_redeemed").notNull().default(0), originalInvoiceId: integer("original_invoice_id"),
  note: text("note").notNull().default(""), createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [index("cy_invoices_created_idx").on(t.createdAt), index("cy_invoices_party_idx").on(t.partyId), index("cy_invoices_type_idx").on(t.type)]);
export const invoiceItems = pgTable("cy_invoice_items", {
  id: serial("id").primaryKey(), invoiceId: integer("invoice_id").notNull().references(() => invoices.id, { onDelete: "cascade" }),
  productId: integer("product_id").notNull().references(() => products.id), name: text("name").notNull(), sku: text("sku").notNull(),
  quantity: integer("quantity").notNull(), price: money("price").notNull(), cost: money("cost").notNull(), unit: text("unit").notNull(),
}, t => [index("cy_invoice_items_invoice_idx").on(t.invoiceId), index("cy_invoice_items_product_idx").on(t.productId)]);
export const ledger = pgTable("cy_ledger", {
  id: serial("id").primaryKey(), partyId: integer("party_id").notNull().references(() => parties.id),
  invoiceId: integer("invoice_id").references(() => invoices.id), description: text("description").notNull(),
  debit: money("debit").notNull().default(0), credit: money("credit").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [index("cy_ledger_party_idx").on(t.partyId), index("cy_ledger_created_idx").on(t.createdAt)]);
export const installments = pgTable("cy_installments", {
  id: serial("id").primaryKey(), invoiceId: integer("invoice_id").notNull().references(() => invoices.id),
  partyId: integer("party_id").notNull().references(() => parties.id), amount: money("amount").notNull(),
  paid: money("paid").notNull().default(0), dueDate: text("due_date").notNull(),
}, t => [index("cy_installments_due_idx").on(t.dueDate), index("cy_installments_party_idx").on(t.partyId)]);
export const cashEntries = pgTable("cy_cash_entries", {
  id: serial("id").primaryKey(), type: text("type").notNull(), category: text("category").notNull(), description: text("description").notNull(),
  amount: money("amount").notNull(), paymentMethod: text("payment_method").notNull().default("نقدي"),
  invoiceId: integer("invoice_id").references(() => invoices.id), userName: text("user_name").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [index("cy_cash_entries_created_idx").on(t.createdAt), index("cy_cash_entries_type_idx").on(t.type)]);
export const stockMoves = pgTable("cy_stock_moves", {
  id: serial("id").primaryKey(), productId: integer("product_id").notNull().references(() => products.id),
  quantity: integer("quantity").notNull(), reason: text("reason").notNull(), createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [index("cy_stock_moves_product_idx").on(t.productId), index("cy_stock_moves_created_idx").on(t.createdAt)]);
export const users = pgTable("cy_users", {
  id: serial("id").primaryKey(), username: text("username").notNull().unique(), name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(), pinHash: text("pin_hash"),
  role: text("role").notNull().default("cashier"),
  permissions: jsonb("permissions").$type<string[]>().notNull().default([]), active: boolean("active").notNull().default(true),
});
export const sessions = pgTable("cy_sessions", {
  id: serial("id").primaryKey(), tokenHash: text("token_hash").notNull().unique(), userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, t => [index("cy_sessions_user_idx").on(t.userId)]);
export const settings = pgTable("cy_settings", { id: integer("id").primaryKey().default(1), data: jsonb("data").$type<Record<string, unknown>>().notNull() });
export const shifts = pgTable("cy_shifts", {
  id: serial("id").primaryKey(), userName: text("user_name").notNull(), opening: money("opening").notNull(),
  closing: money("closing"), openedAt: timestamp("opened_at", { withTimezone: true }).notNull().defaultNow(), closedAt: timestamp("closed_at", { withTimezone: true }),
});

// --- اقتراح 2: محاولات الدخول في قاعدة البيانات (Rate Limiting دائم) ---
export const loginAttempts = pgTable("cy_login_attempts", {
  id: serial("id").primaryKey(), keyHash: text("key_hash").notNull().unique(),
  attempts: integer("attempts").notNull().default(0), lockedUntil: timestamp("locked_until", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// --- اقتراح 8: وحدات متعددة لكل صنف مع معامل تحويل للوحدة الأساسية ---
export const productUnits = pgTable("cy_product_units", {
  id: serial("id").primaryKey(), productId: integer("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
  name: text("name").notNull(), factor: integer("factor").notNull(), barcode: text("barcode").notNull().default(""),
  price: money("price"), // سعر اختياري لهذه الوحدة، null = سعر الصنف الأساسي
}, t => [index("cy_product_units_product_idx").on(t.productId)]);

// --- اقتراح 9: تشغيلات (Batches) وتتبع الصلاحية ---
export const batches = pgTable("cy_batches", {
  id: serial("id").primaryKey(), productId: integer("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
  batchNumber: text("batch_number").notNull(), expiryDate: text("expiry_date"),
  quantity: integer("quantity").notNull().default(0), receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  invoiceId: integer("invoice_id").references(() => invoices.id),
}, t => [index("cy_batches_product_idx").on(t.productId), index("cy_batches_expiry_idx").on(t.expiryDate)]);

// --- اقتراح 10: أوامر الشراء ---
export const purchaseOrders = pgTable("cy_purchase_orders", {
  id: serial("id").primaryKey(), number: integer("number").notNull().unique(),
  supplierPartyId: integer("supplier_party_id").references(() => parties.id), supplierName: text("supplier_name").notNull(),
  status: text("status").notNull().default("draft"), total: money("total").notNull().default(0),
  note: text("note").notNull().default(""), createdBy: text("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(), receivedAt: timestamp("received_at", { withTimezone: true }),
}, t => [index("cy_purchase_orders_status_idx").on(t.status), index("cy_purchase_orders_created_idx").on(t.createdAt)]);
export const purchaseOrderItems = pgTable("cy_purchase_order_items", {
  id: serial("id").primaryKey(), orderId: integer("order_id").notNull().references(() => purchaseOrders.id, { onDelete: "cascade" }),
  productId: integer("product_id").notNull().references(() => products.id), name: text("name").notNull(), sku: text("sku").notNull(),
  quantity: integer("quantity").notNull(), price: money("price").notNull(), receivedQty: integer("received_qty").notNull().default(0),
}, t => [index("cy_purchase_order_items_order_idx").on(t.orderId)]);

// --- اقتراح 10: عروض الأسعار ---
export const quotations = pgTable("cy_quotations", {
  id: serial("id").primaryKey(), number: integer("number").notNull().unique(),
  partyId: integer("party_id").references(() => parties.id), partyName: text("party_name").notNull(),
  status: text("status").notNull().default("draft"), total: money("total").notNull().default(0),
  validUntil: text("valid_until"), note: text("note").notNull().default(""), createdBy: text("created_by").notNull(),
  convertedInvoiceId: integer("converted_invoice_id").references(() => invoices.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [index("cy_quotations_status_idx").on(t.status), index("cy_quotations_created_idx").on(t.createdAt)]);
export const quotationItems = pgTable("cy_quotation_items", {
  id: serial("id").primaryKey(), quotationId: integer("quotation_id").notNull().references(() => quotations.id, { onDelete: "cascade" }),
  productId: integer("product_id").notNull().references(() => products.id), name: text("name").notNull(), sku: text("sku").notNull(),
  quantity: integer("quantity").notNull(), price: money("price").notNull(), unit: text("unit").notNull().default("قطعة"),
}, t => [index("cy_quotation_items_quotation_idx").on(t.quotationId)]);

// --- اقتراح 10: حجوزات مخزون للعملاء ---
export const reservations = pgTable("cy_reservations", {
  id: serial("id").primaryKey(), productId: integer("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
  partyId: integer("party_id").references(() => parties.id), partyName: text("party_name").notNull(),
  quantity: integer("quantity").notNull(), status: text("status").notNull().default("active"),
  invoiceId: integer("invoice_id").references(() => invoices.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(), expiresAt: timestamp("expires_at", { withTimezone: true }),
}, t => [index("cy_reservations_product_idx").on(t.productId), index("cy_reservations_status_idx").on(t.status)]);

// --- اقتراح 13: صندوق إشعارات (Outbox) لواتساب/SMS ---
export const notifications = pgTable("cy_notifications", {
  id: serial("id").primaryKey(), channel: text("channel").notNull().default("whatsapp"), recipient: text("recipient").notNull(),
  message: text("message").notNull(), status: text("status").notNull().default("queued"),
  providerRef: text("provider_ref").notNull().default(""), error: text("error").notNull().default(""),
  relatedType: text("related_type").notNull().default(""), relatedId: integer("related_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(), sentAt: timestamp("sent_at", { withTimezone: true }),
}, t => [index("cy_notifications_status_idx").on(t.status), index("cy_notifications_created_idx").on(t.createdAt)]);

// --- اقتراح 4: سجل تشغيل النسخ الاحتياطي التلقائي ---
export const backupRuns = pgTable("cy_backup_runs", {
  id: serial("id").primaryKey(), status: text("status").notNull(), sizeBytes: integer("size_bytes").notNull().default(0),
  checksum: text("checksum").notNull().default(""), encrypted: boolean("encrypted").notNull().default(false),
  storage: text("storage").notNull().default("local"), error: text("error").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [index("cy_backup_runs_created_idx").on(t.createdAt)]);

// --- اقتراح 28: سجل عمليات استيراد الأصناف (لإمكانية التراجع) ---
export const importRuns = pgTable("cy_import_runs", {
  id: serial("id").primaryKey(), kind: text("kind").notNull(), status: text("status").notNull().default("applied"),
  createdBy: text("created_by").notNull(), createdIds: jsonb("created_ids").$type<number[]>().notNull().default([]),
  snapshots: jsonb("snapshots").$type<Record<string, unknown>[]>().notNull().default([]),
  summary: jsonb("summary").$type<Record<string, number>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [index("cy_import_runs_created_idx").on(t.createdAt)]);

// --- الميزات الجديدة: الفواتير المعلّقة، الحضور، المصروفات المتكررة، التوصيل، العروض، غرامات التأخير ---
export const heldInvoices = pgTable("cy_held_invoices", {
  id: serial("id").primaryKey(), label: text("label").notNull().default(""),
  data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}), createdBy: text("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
export const attendance = pgTable("cy_attendance", {
  id: serial("id").primaryKey(), userName: text("user_name").notNull(),
  checkIn: timestamp("check_in", { withTimezone: true }).notNull().defaultNow(), checkOut: timestamp("check_out", { withTimezone: true }),
}, t => [index("cy_attendance_user_idx").on(t.userName)]);
export const recurringExpenses = pgTable("cy_recurring_expenses", {
  id: serial("id").primaryKey(), description: text("description").notNull(), category: text("category").notNull(),
  amount: money("amount").notNull(), dayOfMonth: integer("day_of_month").notNull().default(1),
  active: boolean("active").notNull().default(true), lastRunMonth: text("last_run_month"),
});
export const deliveries = pgTable("cy_deliveries", {
  id: serial("id").primaryKey(), invoiceId: integer("invoice_id").notNull().unique().references(() => invoices.id, { onDelete: "cascade" }),
  status: text("status").notNull().default("new"), driverName: text("driver_name").notNull().default(""), address: text("address").notNull().default(""),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
export const promotions = pgTable("cy_promotions", {
  id: serial("id").primaryKey(), name: text("name").notNull(), productId: integer("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
  kind: text("kind").notNull().default("buy_free"), buyQty: integer("buy_qty").notNull().default(1), freeQty: integer("free_qty").notNull().default(0),
  bundlePrice: money("bundle_price").notNull().default(0), active: boolean("active").notNull().default(true),
});
export const lateFees = pgTable("cy_late_fees", {
  id: serial("id").primaryKey(), installmentId: integer("installment_id").notNull().unique().references(() => installments.id, { onDelete: "cascade" }),
  partyId: integer("party_id").notNull().references(() => parties.id), amount: money("amount").notNull(), months: integer("months").notNull().default(1),
  appliedBy: text("applied_by").notNull(), createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
// معاملات جهاز الفيزا الواردة من جسر الجهاز (تُستخدم مرة واحدة)
export const cardTransactions = pgTable("cy_card_transactions", {
  id: serial("id").primaryKey(), amount: money("amount").notNull(), reference: text("reference").notNull(),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(), usedAt: timestamp("used_at", { withTimezone: true }),
}, t => [index("cy_card_transactions_received_idx").on(t.receivedAt)]);
