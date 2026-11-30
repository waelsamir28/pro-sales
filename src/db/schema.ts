import { pgTable, serial, text, integer, numeric, timestamp, boolean, jsonb } from "drizzle-orm/pg-core";

const money = (name: string) => numeric(name, { precision: 14, scale: 2, mode: "number" });
export const products = pgTable("cy_products", {
  id: serial("id").primaryKey(), sku: text("sku").notNull().unique(), name: text("name").notNull(),
  category: text("category").notNull(), unit: text("unit").notNull().default("قطعة"),
  cost: money("cost").notNull().default(0), price: money("price").notNull(), wholesalePrice: money("wholesale_price").notNull().default(0),
  stock: integer("stock").notNull().default(0), minStock: integer("min_stock").notNull().default(10),
  expiry: text("expiry"), warehouse: text("warehouse").notNull().default("المخزن الرئيسي"), active: boolean("active").notNull().default(true),
});
export const parties = pgTable("cy_parties", {
  id: serial("id").primaryKey(), name: text("name").notNull(), type: text("type").notNull(), phone: text("phone").notNull().default(""),
  address: text("address").notNull().default(""), openingBalance: money("opening_balance").notNull().default(0),
  balance: money("balance").notNull().default(0), creditLimit: money("credit_limit").notNull().default(10000), active: boolean("active").notNull().default(true),
});
export const invoices = pgTable("cy_invoices", {
  id: serial("id").primaryKey(), number: integer("number").notNull().unique(), type: text("type").notNull(),
  partyId: integer("party_id").references(() => parties.id), partyName: text("party_name").notNull(),
  total: money("total").notNull(), paid: money("paid").notNull(), cost: money("cost").notNull().default(0),
  paymentMethod: text("payment_method").notNull().default("نقدي"), userName: text("user_name").notNull(),
  note: text("note").notNull().default(""), createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
export const invoiceItems = pgTable("cy_invoice_items", {
  id: serial("id").primaryKey(), invoiceId: integer("invoice_id").notNull().references(() => invoices.id, { onDelete: "cascade" }),
  productId: integer("product_id").notNull().references(() => products.id), name: text("name").notNull(), sku: text("sku").notNull(),
  quantity: integer("quantity").notNull(), price: money("price").notNull(), cost: money("cost").notNull(), unit: text("unit").notNull(),
});
export const ledger = pgTable("cy_ledger", {
  id: serial("id").primaryKey(), partyId: integer("party_id").notNull().references(() => parties.id),
  invoiceId: integer("invoice_id").references(() => invoices.id), description: text("description").notNull(),
  debit: money("debit").notNull().default(0), credit: money("credit").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
export const installments = pgTable("cy_installments", {
  id: serial("id").primaryKey(), invoiceId: integer("invoice_id").notNull().references(() => invoices.id),
  partyId: integer("party_id").notNull().references(() => parties.id), amount: money("amount").notNull(),
  paid: money("paid").notNull().default(0), dueDate: text("due_date").notNull(),
});
export const cashEntries = pgTable("cy_cash_entries", {
  id: serial("id").primaryKey(), type: text("type").notNull(), category: text("category").notNull(), description: text("description").notNull(),
  amount: money("amount").notNull(), paymentMethod: text("payment_method").notNull().default("نقدي"),
  invoiceId: integer("invoice_id").references(() => invoices.id), userName: text("user_name").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
export const stockMoves = pgTable("cy_stock_moves", {
  id: serial("id").primaryKey(), productId: integer("product_id").notNull().references(() => products.id),
  quantity: integer("quantity").notNull(), reason: text("reason").notNull(), createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
export const users = pgTable("cy_users", {
  id: serial("id").primaryKey(), username: text("username").notNull().unique(), name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(), role: text("role").notNull().default("cashier"),
  permissions: jsonb("permissions").$type<string[]>().notNull().default([]), active: boolean("active").notNull().default(true),
});
export const sessions = pgTable("cy_sessions", {
  id: serial("id").primaryKey(), tokenHash: text("token_hash").notNull().unique(), userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});
export const settings = pgTable("cy_settings", { id: integer("id").primaryKey().default(1), data: jsonb("data").$type<Record<string, unknown>>().notNull() });
export const shifts = pgTable("cy_shifts", {
  id: serial("id").primaryKey(), userName: text("user_name").notNull(), opening: money("opening").notNull(),
  closing: money("closing"), openedAt: timestamp("opened_at", { withTimezone: true }).notNull().defaultNow(), closedAt: timestamp("closed_at", { withTimezone: true }),
});
