import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  timestamp,
} from "drizzle-orm/pg-core";

export const products = pgTable("products_atta_chakki", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  brand: text("brand").notNull().default("Mill Fresh"),
  bagWeightKg: integer("bag_weight_kg").notNull().default(50),
  unitLabel: text("unit_label").notNull().default("50kg Bag"),
  currentStock: integer("current_stock").notNull().default(0),
  totalStock: integer("total_stock").notNull().default(0),
  looseBagsSold: integer("loose_bags_sold").notNull().default(0),
  looseBagsAvailable: integer("loose_bags_available").notNull().default(0),
  damagedKatta: integer("damaged_katta").notNull().default(0),
  damagedBags: integer("damaged_bags").notNull().default(0),
  purchasePricePaise: integer("purchase_price_paise").notNull().default(0),
  sellingPricePaise: integer("selling_price_paise").notNull().default(0),
  lowStockThreshold: integer("low_stock_threshold").notNull().default(10),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const parties = pgTable("parties_atta_chakki", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  type: text("type").notNull(), // 'CUSTOMER' | 'VENDOR'
  phone: text("phone").notNull().default(""),
  address: text("address").notNull().default(""),
  gstin: text("gstin").notNull().default(""),
  notes: text("notes").notNull().default(""),
  openingBalancePaise: integer("opening_balance_paise").notNull().default(0),
  currentBalancePaise: integer("current_balance_paise").notNull().default(0),
  lastTransactionAt: timestamp("last_transaction_at", { withTimezone: true }),
  isArchived: boolean("is_archived").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const purchases = pgTable("purchases_atta_chakki", {
  id: serial("id").primaryKey(),
  partyId: integer("party_id").references(() => parties.id, { onDelete: "set null" }),
  supplierName: text("supplier_name").notNull(),
  invoiceNumber: text("invoice_number").notNull().default(""),
  purchaseDate: timestamp("purchase_date", { withTimezone: true }).notNull().defaultNow(),
  entryMode: text("entry_mode").notNull().default("MANUAL"), // 'MANUAL' | 'IMAGE' | 'BOTH'
  invoiceImageUrl: text("invoice_image_url"),
  totalAmountPaise: integer("total_amount_paise").notNull().default(0),
  paidAmountPaise: integer("paid_amount_paise").notNull().default(0),
  paymentStatus: text("payment_status").notNull().default("UNPAID"), // 'PAID' | 'PARTIAL' | 'UNPAID'
  notes: text("notes").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const purchaseItems = pgTable("purchase_items_atta_chakki", {
  id: serial("id").primaryKey(),
  purchaseId: integer("purchase_id")
    .notNull()
    .references(() => purchases.id, { onDelete: "cascade" }),
  productId: integer("product_id").references(() => products.id, {
    onDelete: "set null",
  }),
  productName: text("product_name").notNull(),
  bagWeightKg: integer("bag_weight_kg").notNull().default(50),
  quantity: integer("quantity").notNull().default(0),
  damagedUnit: text("damaged_unit").notNull().default("KATTA"), // 'KATTA' | 'BAG'
  damagedQuantity: integer("damaged_quantity").notNull().default(0),
  ratePaise: integer("rate_paise").notNull().default(0),
  totalPaise: integer("total_paise").notNull().default(0),
});

export const salesInvoices = pgTable("sales_invoices_atta_chakki", {
  id: serial("id").primaryKey(),
  invoiceNumber: text("invoice_number").notNull().unique(),
  partyId: integer("party_id").references(() => parties.id, { onDelete: "set null" }),
  customerName: text("customer_name").notNull(),
  customerPhone: text("customer_phone").notNull().default(""),
  invoiceDate: timestamp("invoice_date", { withTimezone: true }).notNull().defaultNow(),
  subtotalPaise: integer("subtotal_paise").notNull().default(0),
  discountPaise: integer("discount_paise").notNull().default(0),
  previousBalancePaise: integer("previous_balance_paise").notNull().default(0),
  totalAmountPaise: integer("total_amount_paise").notNull().default(0),
  paidAmountPaise: integer("paid_amount_paise").notNull().default(0),
  paymentStatus: text("payment_status").notNull().default("UNPAID"), // 'PAID' | 'PARTIAL' | 'UNPAID'
  saleType: text("sale_type").notNull().default("WHOLESALE"), // 'WHOLESALE' | 'RETAIL'
  notes: text("notes").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const invoiceItems = pgTable("invoice_items_atta_chakki", {
  id: serial("id").primaryKey(),
  invoiceId: integer("invoice_id")
    .notNull()
    .references(() => salesInvoices.id, { onDelete: "cascade" }),
  productId: integer("product_id").references(() => products.id, {
    onDelete: "set null",
  }),
  productName: text("product_name").notNull(),
  brand: text("brand").notNull().default(""),
  bagWeightKg: integer("bag_weight_kg").notNull().default(50),
  unitType: text("unit_type").notNull().default("KATTA"), // 'KATTA' | 'BAG'
  bagsPerKatta: integer("bags_per_katta").notNull().default(1),
  quantity: integer("quantity").notNull().default(0),
  ratePaise: integer("rate_paise").notNull().default(0),
  totalPaise: integer("total_paise").notNull().default(0),
});

export const payments = pgTable("payments_atta_chakki", {
  id: serial("id").primaryKey(),
  partyId: integer("party_id")
    .notNull()
    .references(() => parties.id, { onDelete: "cascade" }),
  direction: text("direction").notNull(), // 'IN' (from customer) | 'OUT' (to vendor)
  amountPaise: integer("amount_paise").notNull(),
  paymentMode: text("payment_mode").notNull().default("CASH"), // 'CASH' | 'UPI' | 'BANK_TRANSFER'
  paymentDate: timestamp("payment_date", { withTimezone: true }).notNull().defaultNow(),
  referenceType: text("reference_type").notNull().default("LEDGER"), // 'SALES_INVOICE' | 'PURCHASE' | 'LEDGER'
  referenceId: integer("reference_id"),
  notes: text("notes").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const expenses = pgTable("expenses_atta_chakki", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  category: text("category").notNull().default("OTHER"), // 'TRANSPORT' | 'RENT' | 'LABOR' | 'ELECTRICITY' | 'MAINTENANCE' | 'OTHER'
  amountPaise: integer("amount_paise").notNull(),
  paymentMode: text("payment_mode").notNull().default("CASH"),
  expenseDate: timestamp("expense_date", { withTimezone: true }).notNull().defaultNow(),
  notes: text("notes").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const shopProfile = pgTable("shop_profile_atta_chakki", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().default("जैन एंटरप्राइजेज़"),
  address: text("address")
    .notNull()
    .default("Plot 14, Anaj Mandi, Wholesale Grain Market"),
  phone: text("phone").notNull().default("+91 98765 43210"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type Product = typeof products.$inferSelect;
export type Party = typeof parties.$inferSelect;
export type Purchase = typeof purchases.$inferSelect;
export type PurchaseItem = typeof purchaseItems.$inferSelect;
export type SalesInvoice = typeof salesInvoices.$inferSelect;
export type InvoiceItem = typeof invoiceItems.$inferSelect;
export type Payment = typeof payments.$inferSelect;
export type Expense = typeof expenses.$inferSelect;
export type ShopProfile = typeof shopProfile.$inferSelect;

