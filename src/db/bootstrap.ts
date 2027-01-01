import { count, sql } from "drizzle-orm";
import type { PgDatabase } from "drizzle-orm/pg-core";
import * as schema from "./schema";

type SchemaDb = PgDatabase<any, typeof schema>;

export async function runSchemaBootstrap(execSql: (sql: string) => Promise<void>) {
  await execSql(`
    CREATE TABLE IF NOT EXISTS products_atta_chakki (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      brand TEXT NOT NULL DEFAULT 'Mill Fresh',
      bag_weight_kg INTEGER NOT NULL DEFAULT 50,
      unit_label TEXT NOT NULL DEFAULT '50kg Bag',
      current_stock INTEGER NOT NULL DEFAULT 0,
      total_stock INTEGER NOT NULL DEFAULT 0,
      loose_bags_sold INTEGER NOT NULL DEFAULT 0,
      loose_bags_available INTEGER NOT NULL DEFAULT 0,
      damaged_katta INTEGER NOT NULL DEFAULT 0,
      damaged_bags INTEGER NOT NULL DEFAULT 0,
      purchase_price_paise INTEGER NOT NULL DEFAULT 0,
      selling_price_paise INTEGER NOT NULL DEFAULT 0,
      low_stock_threshold INTEGER NOT NULL DEFAULT 10,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS parties_atta_chakki (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      gstin TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      opening_balance_paise INTEGER NOT NULL DEFAULT 0,
      current_balance_paise INTEGER NOT NULL DEFAULT 0,
      last_transaction_at TIMESTAMPTZ,
      is_archived BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS purchases_atta_chakki (
      id SERIAL PRIMARY KEY,
      party_id INTEGER REFERENCES parties_atta_chakki(id) ON DELETE SET NULL,
      supplier_name TEXT NOT NULL,
      invoice_number TEXT NOT NULL DEFAULT '',
      purchase_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      entry_mode TEXT NOT NULL DEFAULT 'MANUAL',
      invoice_image_url TEXT,
      total_amount_paise INTEGER NOT NULL DEFAULT 0,
      paid_amount_paise INTEGER NOT NULL DEFAULT 0,
      payment_status TEXT NOT NULL DEFAULT 'UNPAID',
      notes TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS purchase_items_atta_chakki (
      id SERIAL PRIMARY KEY,
      purchase_id INTEGER NOT NULL REFERENCES purchases_atta_chakki(id) ON DELETE CASCADE,
      product_id INTEGER REFERENCES products_atta_chakki(id) ON DELETE SET NULL,
      product_name TEXT NOT NULL,
      bag_weight_kg INTEGER NOT NULL DEFAULT 50,
      quantity INTEGER NOT NULL DEFAULT 0,
      damaged_unit TEXT NOT NULL DEFAULT 'KATTA',
      damaged_quantity INTEGER NOT NULL DEFAULT 0,
      rate_paise INTEGER NOT NULL DEFAULT 0,
      total_paise INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS sales_invoices_atta_chakki (
      id SERIAL PRIMARY KEY,
      invoice_number TEXT NOT NULL UNIQUE,
      party_id INTEGER REFERENCES parties_atta_chakki(id) ON DELETE SET NULL,
      customer_name TEXT NOT NULL,
      customer_phone TEXT NOT NULL DEFAULT '',
      invoice_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      subtotal_paise INTEGER NOT NULL DEFAULT 0,
      discount_paise INTEGER NOT NULL DEFAULT 0,
      previous_balance_paise INTEGER NOT NULL DEFAULT 0,
      total_amount_paise INTEGER NOT NULL DEFAULT 0,
      paid_amount_paise INTEGER NOT NULL DEFAULT 0,
      payment_status TEXT NOT NULL DEFAULT 'UNPAID',
      sale_type TEXT NOT NULL DEFAULT 'WHOLESALE',
      notes TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS invoice_items_atta_chakki (
      id SERIAL PRIMARY KEY,
      invoice_id INTEGER NOT NULL REFERENCES sales_invoices_atta_chakki(id) ON DELETE CASCADE,
      product_id INTEGER REFERENCES products_atta_chakki(id) ON DELETE SET NULL,
      product_name TEXT NOT NULL,
      brand TEXT NOT NULL DEFAULT '',
      bag_weight_kg INTEGER NOT NULL DEFAULT 50,
      unit_type TEXT NOT NULL DEFAULT 'KATTA',
      bags_per_katta INTEGER NOT NULL DEFAULT 1,
      quantity INTEGER NOT NULL DEFAULT 0,
      rate_paise INTEGER NOT NULL DEFAULT 0,
      total_paise INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS payments_atta_chakki (
      id SERIAL PRIMARY KEY,
      party_id INTEGER NOT NULL REFERENCES parties_atta_chakki(id) ON DELETE CASCADE,
      direction TEXT NOT NULL,
      amount_paise INTEGER NOT NULL,
      payment_mode TEXT NOT NULL DEFAULT 'CASH',
      payment_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      reference_type TEXT NOT NULL DEFAULT 'LEDGER',
      reference_id INTEGER,
      notes TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS expenses_atta_chakki (
      id SERIAL PRIMARY KEY,
      title TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'OTHER',
      amount_paise INTEGER NOT NULL,
      payment_mode TEXT NOT NULL DEFAULT 'CASH',
      expense_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      notes TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS shop_profile_atta_chakki (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL DEFAULT 'जैन एंटरप्राइजेज़',
      address TEXT NOT NULL DEFAULT 'Plot 14, Anaj Mandi, Wholesale Grain Market',
      phone TEXT NOT NULL DEFAULT '+91 98765 43210',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS schema_migrations_atta_chakki (
      migration_key TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    -- Idempotent column upgrades for existing databases
    ALTER TABLE products_atta_chakki
      ADD COLUMN IF NOT EXISTS total_stock INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE products_atta_chakki
      ADD COLUMN IF NOT EXISTS loose_bags_sold INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE products_atta_chakki
      ADD COLUMN IF NOT EXISTS loose_bags_available INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE products_atta_chakki
      ADD COLUMN IF NOT EXISTS damaged_katta INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE products_atta_chakki
      ADD COLUMN IF NOT EXISTS damaged_bags INTEGER NOT NULL DEFAULT 0;
    UPDATE products_atta_chakki
      SET total_stock = current_stock
      WHERE total_stock = 0 AND current_stock > 0;

    ALTER TABLE purchase_items_atta_chakki
      ADD COLUMN IF NOT EXISTS damaged_unit TEXT NOT NULL DEFAULT 'KATTA';
    ALTER TABLE purchase_items_atta_chakki
      ADD COLUMN IF NOT EXISTS damaged_quantity INTEGER NOT NULL DEFAULT 0;

    ALTER TABLE sales_invoices_atta_chakki
      ADD COLUMN IF NOT EXISTS sale_type TEXT NOT NULL DEFAULT 'WHOLESALE';

    ALTER TABLE invoice_items_atta_chakki
      ADD COLUMN IF NOT EXISTS unit_type TEXT NOT NULL DEFAULT 'KATTA';
    ALTER TABLE invoice_items_atta_chakki
      ADD COLUMN IF NOT EXISTS bags_per_katta INTEGER NOT NULL DEFAULT 1;
  `);
}

function extractRows(res: unknown): any[] {
  if (Array.isArray(res)) return res;
  if (res && typeof res === "object" && Array.isArray((res as any).rows)) {
    return (res as any).rows;
  }
  return [];
}

/**
 * Open-Closed non-destructive migration:
 * Copies existing rows from legacy un-suffixed Aata Chakki tables into the new
 * `_atta_chakki` tables ONCE without modifying or deleting any legacy tables/data.
 * Intentionally excludes legacy `expenses` so Aata Chakki gets a clean new
 * `expenses_atta_chakki` table separate from Membership Manager.
 */
export async function migrateLegacyAttaTablesOnce(db: SchemaDb) {
  const doneRows = extractRows(
    await db.execute(
      sql.raw(
        `SELECT migration_key FROM schema_migrations_atta_chakki WHERE migration_key = 'copy_legacy_v1' LIMIT 1`
      )
    )
  );
  if (doneRows.length > 0) return;

  const copySpecs: Array<{ legacy: string; target: string; cols: string }> = [
    {
      legacy: "products",
      target: "products_atta_chakki",
      cols: "id, name, brand, bag_weight_kg, unit_label, current_stock, purchase_price_paise, selling_price_paise, low_stock_threshold, is_active, created_at, updated_at",
    },
    {
      legacy: "parties",
      target: "parties_atta_chakki",
      cols: "id, name, type, phone, address, gstin, notes, opening_balance_paise, current_balance_paise, last_transaction_at, is_archived, created_at, updated_at",
    },
    {
      legacy: "purchases",
      target: "purchases_atta_chakki",
      cols: "id, party_id, supplier_name, invoice_number, purchase_date, entry_mode, invoice_image_url, total_amount_paise, paid_amount_paise, payment_status, notes, created_at",
    },
    {
      legacy: "purchase_items",
      target: "purchase_items_atta_chakki",
      cols: "id, purchase_id, product_id, product_name, bag_weight_kg, quantity, rate_paise, total_paise",
    },
    {
      legacy: "sales_invoices",
      target: "sales_invoices_atta_chakki",
      cols: "id, invoice_number, party_id, customer_name, customer_phone, invoice_date, subtotal_paise, discount_paise, previous_balance_paise, total_amount_paise, paid_amount_paise, payment_status, notes, created_at",
    },
    {
      legacy: "invoice_items",
      target: "invoice_items_atta_chakki",
      cols: "id, invoice_id, product_id, product_name, brand, bag_weight_kg, quantity, rate_paise, total_paise",
    },
    {
      legacy: "payments",
      target: "payments_atta_chakki",
      cols: "id, party_id, direction, amount_paise, payment_mode, payment_date, reference_type, reference_id, notes, created_at",
    },
    {
      legacy: "shop_profile",
      target: "shop_profile_atta_chakki",
      cols: "id, name, address, phone, updated_at",
    },
  ];

  for (const spec of copySpecs) {
    const existsRes = extractRows(
      await db.execute(
        sql.raw(
          `SELECT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = '${spec.legacy}') AS exists`
        )
      )
    );
    if (!existsRes[0]?.exists) continue;

    const countRes = extractRows(
      await db.execute(
        sql.raw(`SELECT COUNT(*)::int AS cnt FROM "${spec.target}"`)
      )
    );
    if (Number(countRes[0]?.cnt ?? 0) === 0) {
      await db.execute(
        sql.raw(
          `INSERT INTO "${spec.target}" (${spec.cols}) SELECT ${spec.cols} FROM "${spec.legacy}" ON CONFLICT (id) DO NOTHING`
        )
      );
      await db.execute(
        sql.raw(
          `SELECT setval(pg_get_serial_sequence('${spec.target}', 'id'), COALESCE((SELECT MAX(id) FROM "${spec.target}"), 1), (SELECT MAX(id) FROM "${spec.target}") IS NOT NULL)`
        )
      );
    }
  }

  await db.execute(
    sql.raw(
      `INSERT INTO schema_migrations_atta_chakki (migration_key) VALUES ('copy_legacy_v1') ON CONFLICT DO NOTHING`
    )
  );
}

export async function seedInitialData(db: SchemaDb) {
  const [{ value: existingProducts }] = await db
    .select({ value: count() })
    .from(schema.products);

  if (existingProducts > 0) return false;

  const now = new Date();
  const daysAgo = (days: number) =>
    new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

  // 1. Realistic Wholesale Wheat Flour Varieties (prices in paise)
  const insertedProducts = await db
    .insert(schema.products)
    .values([
      {
        name: "Chakki Atta 50kg",
        brand: "Annapurna Gold",
        bagWeightKg: 50,
        unitLabel: "50kg Katta",
        currentStock: 84,
        purchasePricePaise: 148000, // ₹1,480
        sellingPricePaise: 162000, // ₹1,620
        lowStockThreshold: 20,
      },
      {
        name: "MP Sharbati Atta 25kg",
        brand: "Desi Chakki",
        bagWeightKg: 25,
        unitLabel: "25kg Katta",
        currentStock: 14, // Low stock!
        purchasePricePaise: 92000, // ₹920
        sellingPricePaise: 102000, // ₹1,020
        lowStockThreshold: 15,
      },
      {
        name: "Super Fine Maida 50kg",
        brand: "Maharaja Mill",
        bagWeightKg: 50,
        unitLabel: "50kg Bag",
        currentStock: 45,
        purchasePricePaise: 155000, // ₹1,550
        sellingPricePaise: 170000, // ₹1,700
        lowStockThreshold: 12,
      },
      {
        name: "Rawa / Suji 25kg",
        brand: "Maharaja Mill",
        bagWeightKg: 25,
        unitLabel: "25kg Bag",
        currentStock: 8, // Low stock!
        purchasePricePaise: 86000, // ₹860
        sellingPricePaise: 95000, // ₹950
        lowStockThreshold: 10,
      },
      {
        name: "Chakki Atta 10kg Pack",
        brand: "Annapurna Gold",
        bagWeightKg: 10,
        unitLabel: "10kg Pack",
        currentStock: 110,
        purchasePricePaise: 31500, // ₹315
        sellingPricePaise: 35000, // ₹350
        lowStockThreshold: 25,
      },
      {
        name: "Tandoori Roti Atta 50kg",
        brand: "Shakti Bhog",
        bagWeightKg: 50,
        unitLabel: "50kg Katta",
        currentStock: 32,
        purchasePricePaise: 152000, // ₹1,520
        sellingPricePaise: 168000, // ₹1,680
        lowStockThreshold: 10,
      },
      {
        name: "Chokar / Wheat Bran 35kg",
        brand: "Desi Chakki",
        bagWeightKg: 35,
        unitLabel: "35kg Sack",
        currentStock: 6, // Low stock!
        purchasePricePaise: 65000, // ₹650
        sellingPricePaise: 74000, // ₹740
        lowStockThreshold: 8,
      },
    ])
    .returning();

  // 2. Small Shop Customers & Flour Mill Vendors
  const insertedParties = await db
    .insert(schema.parties)
    .values([
      {
        name: "Gupta Kirana Store",
        type: "CUSTOMER",
        phone: "9811223344",
        address: "Main Market, Shop 12",
        notes: "Regular weekly 20+ bags buyer",
        openingBalancePaise: 0,
        currentBalancePaise: 2450000, // ₹24,500 due
        lastTransactionAt: daysAgo(1),
      },
      {
        name: "Sharma General & Provision",
        type: "CUSTOMER",
        phone: "9822334455",
        address: "Station Road, Sector 4",
        notes: "Prefers MP Sharbati 25kg",
        openingBalancePaise: 0,
        currentBalancePaise: 1280000, // ₹12,800 due
        lastTransactionAt: daysAgo(2),
      },
      {
        name: "Bhole Baba Bakery & Sweets",
        type: "CUSTOMER",
        phone: "9833445566",
        address: "Sabzi Mandi Chowk",
        notes: "Bulk Maida & Suji buyer",
        openingBalancePaise: 0,
        currentBalancePaise: 0, // Settled
        lastTransactionAt: daysAgo(3),
      },
      {
        name: "New Taj Hotel & Dhaba",
        type: "CUSTOMER",
        phone: "9844556677",
        address: "Highway Bypass Road",
        notes: "Takes Tandoori Atta 50kg every 4 days",
        openingBalancePaise: 0,
        currentBalancePaise: 840000, // ₹8,400 due
        lastTransactionAt: daysAgo(4),
      },
      {
        name: "Shree Ganesh Roller Flour Mill",
        type: "VENDOR",
        phone: "9911002200",
        address: "Industrial Estate Phase II",
        gstin: "07AABCS1429B1Z5",
        notes: "Primary supplier for Chakki & Maida",
        openingBalancePaise: 0,
        currentBalancePaise: 4500000, // ₹45,000 payable
        lastTransactionAt: daysAgo(2),
      },
      {
        name: "Malwa Agro Wheat Mills",
        type: "VENDOR",
        phone: "9922003300",
        address: "Indore Mandi Road, MP",
        gstin: "23AAACM8891K1Z2",
        notes: "Sharbati wheat flour supplier",
        openingBalancePaise: 0,
        currentBalancePaise: 0, // Settled
        lastTransactionAt: daysAgo(6),
      },
    ])
    .returning();

  const gupta = insertedParties[0];
  const sharma = insertedParties[1];
  const bakery = insertedParties[2];
  const taj = insertedParties[3];
  const ganeshMill = insertedParties[4];
  const malwaMill = insertedParties[5];

  const [chakki50, sharbati25, maida50, suji25, chakki10, tandoori50] =
    insertedProducts;

  // 3. Seed Purchases from Mills
  const [purchase1] = await db
    .insert(schema.purchases)
    .values({
      partyId: ganeshMill.id,
      supplierName: ganeshMill.name,
      invoiceNumber: "MILL-2026-408",
      purchaseDate: daysAgo(5),
      entryMode: "MANUAL",
      totalAmountPaise: 148000 * 60 + 155000 * 30, // ₹88,800 + ₹46,500 = ₹1,35,300
      paidAmountPaise: 9030000, // ₹90,300 paid -> ₹45,000 remaining
      paymentStatus: "PARTIAL",
      notes: "60 bags Chakki 50kg + 30 bags Maida 50kg",
    })
    .returning();

  await db.insert(schema.purchaseItems).values([
    {
      purchaseId: purchase1.id,
      productId: chakki50.id,
      productName: chakki50.name,
      bagWeightKg: 50,
      quantity: 60,
      ratePaise: 148000,
      totalPaise: 148000 * 60,
    },
    {
      purchaseId: purchase1.id,
      productId: maida50.id,
      productName: maida50.name,
      bagWeightKg: 50,
      quantity: 30,
      ratePaise: 155000,
      totalPaise: 155000 * 30,
    },
  ]);

  const [purchase2] = await db
    .insert(schema.purchases)
    .values({
      partyId: malwaMill.id,
      supplierName: malwaMill.name,
      invoiceNumber: "MAW-891",
      purchaseDate: daysAgo(6),
      entryMode: "MANUAL",
      totalAmountPaise: 92000 * 30, // ₹27,600
      paidAmountPaise: 2760000,
      paymentStatus: "PAID",
      notes: "Direct MP Sharbati stock",
    })
    .returning();

  await db.insert(schema.purchaseItems).values([
    {
      purchaseId: purchase2.id,
      productId: sharbati25.id,
      productName: sharbati25.name,
      bagWeightKg: 25,
      quantity: 30,
      ratePaise: 92000,
      totalPaise: 92000 * 30,
    },
  ]);

  // 4. Seed Outgoing Sales Invoices
  const [inv1] = await db
    .insert(schema.salesInvoices)
    .values({
      invoiceNumber: "INV-2026-101",
      partyId: gupta.id,
      customerName: gupta.name,
      customerPhone: gupta.phone,
      invoiceDate: daysAgo(1),
      subtotalPaise: 162000 * 20 + 35000 * 20, // ₹32,400 + ₹7,000 = ₹39,400
      discountPaise: 0,
      previousBalancePaise: 0,
      totalAmountPaise: 3940000,
      paidAmountPaise: 1490000, // ₹14,900 paid -> ₹24,500 due
      paymentStatus: "PARTIAL",
      notes: "Delivered via Tempo",
    })
    .returning();

  await db.insert(schema.invoiceItems).values([
    {
      invoiceId: inv1.id,
      productId: chakki50.id,
      productName: chakki50.name,
      brand: chakki50.brand,
      bagWeightKg: 50,
      quantity: 20,
      ratePaise: 162000,
      totalPaise: 162000 * 20,
    },
    {
      invoiceId: inv1.id,
      productId: chakki10.id,
      productName: chakki10.name,
      brand: chakki10.brand,
      bagWeightKg: 10,
      quantity: 20,
      ratePaise: 35000,
      totalPaise: 35000 * 20,
    },
  ]);

  const [inv2] = await db
    .insert(schema.salesInvoices)
    .values({
      invoiceNumber: "INV-2026-102",
      partyId: sharma.id,
      customerName: sharma.name,
      customerPhone: sharma.phone,
      invoiceDate: daysAgo(2),
      subtotalPaise: 102000 * 15, // ₹15,300
      discountPaise: 0,
      previousBalancePaise: 0,
      totalAmountPaise: 1530000,
      paidAmountPaise: 250000, // ₹2,500 paid -> ₹12,800 due
      paymentStatus: "PARTIAL",
      notes: "Balance promised on Friday",
    })
    .returning();

  await db.insert(schema.invoiceItems).values([
    {
      invoiceId: inv2.id,
      productId: sharbati25.id,
      productName: sharbati25.name,
      brand: sharbati25.brand,
      bagWeightKg: 25,
      quantity: 15,
      ratePaise: 102000,
      totalPaise: 102000 * 15,
    },
  ]);

  const [inv3] = await db
    .insert(schema.salesInvoices)
    .values({
      invoiceNumber: "INV-2026-103",
      partyId: bakery.id,
      customerName: bakery.name,
      customerPhone: bakery.phone,
      invoiceDate: daysAgo(3),
      subtotalPaise: 170000 * 15 + 95000 * 10, // ₹25,500 + ₹9,500 = ₹35,000
      discountPaise: 50000, // ₹500 discount
      previousBalancePaise: 0,
      totalAmountPaise: 3450000,
      paidAmountPaise: 3450000,
      paymentStatus: "PAID",
      notes: "Paid via UPI on delivery",
    })
    .returning();

  await db.insert(schema.invoiceItems).values([
    {
      invoiceId: inv3.id,
      productId: maida50.id,
      productName: maida50.name,
      brand: maida50.brand,
      bagWeightKg: 50,
      quantity: 15,
      ratePaise: 170000,
      totalPaise: 170000 * 15,
    },
    {
      invoiceId: inv3.id,
      productId: suji25.id,
      productName: suji25.name,
      brand: suji25.brand,
      bagWeightKg: 25,
      quantity: 10,
      ratePaise: 95000,
      totalPaise: 95000 * 10,
    },
  ]);

  const [inv4] = await db
    .insert(schema.salesInvoices)
    .values({
      invoiceNumber: "INV-2026-104",
      partyId: taj.id,
      customerName: taj.name,
      customerPhone: taj.phone,
      invoiceDate: daysAgo(4),
      subtotalPaise: 168000 * 10, // ₹16,800
      discountPaise: 0,
      previousBalancePaise: 0,
      totalAmountPaise: 1680000,
      paidAmountPaise: 840000, // ₹8,400 due
      paymentStatus: "PARTIAL",
      notes: "Half paid cash",
    })
    .returning();

  await db.insert(schema.invoiceItems).values([
    {
      invoiceId: inv4.id,
      productId: tandoori50.id,
      productName: tandoori50.name,
      brand: tandoori50.brand,
      bagWeightKg: 50,
      quantity: 10,
      ratePaise: 168000,
      totalPaise: 168000 * 10,
    },
  ]);

  // 5. Seed Payments
  await db.insert(schema.payments).values([
    {
      partyId: gupta.id,
      direction: "IN",
      amountPaise: 1490000,
      paymentMode: "UPI",
      paymentDate: daysAgo(1),
      referenceType: "SALES_INVOICE",
      referenceId: inv1.id,
      notes: "Part payment for INV-2026-101",
    },
    {
      partyId: sharma.id,
      direction: "IN",
      amountPaise: 250000,
      paymentMode: "CASH",
      paymentDate: daysAgo(2),
      referenceType: "SALES_INVOICE",
      referenceId: inv2.id,
      notes: "Advance cash at shop",
    },
    {
      partyId: bakery.id,
      direction: "IN",
      amountPaise: 3450000,
      paymentMode: "UPI",
      paymentDate: daysAgo(3),
      referenceType: "SALES_INVOICE",
      referenceId: inv3.id,
      notes: "Full UPI settlement",
    },
    {
      partyId: taj.id,
      direction: "IN",
      amountPaise: 840000,
      paymentMode: "CASH",
      paymentDate: daysAgo(4),
      referenceType: "SALES_INVOICE",
      referenceId: inv4.id,
      notes: "Cash on delivery",
    },
    {
      partyId: ganeshMill.id,
      direction: "OUT",
      amountPaise: 9030000,
      paymentMode: "BANK_TRANSFER",
      paymentDate: daysAgo(5),
      referenceType: "PURCHASE",
      referenceId: purchase1.id,
      notes: "RTGS transfer against MILL-2026-408",
    },
    {
      partyId: malwaMill.id,
      direction: "OUT",
      amountPaise: 2760000,
      paymentMode: "BANK_TRANSFER",
      paymentDate: daysAgo(6),
      referenceType: "PURCHASE",
      referenceId: purchase2.id,
      notes: "NEFT full payment",
    },
  ]);

  // 6. Seed Operational Expenses
  await db.insert(schema.expenses).values([
    {
      title: "Tempo Loading & Mandi Freight",
      category: "TRANSPORT",
      amountPaise: 320000, // ₹3,200
      paymentMode: "CASH",
      expenseDate: daysAgo(1),
      notes: "60 bags unloading + local delivery",
    },
    {
      title: "Godown & Shop Monthly Rent",
      category: "RENT",
      amountPaise: 1500000, // ₹15,000
      paymentMode: "BANK_TRANSFER",
      expenseDate: daysAgo(3),
      notes: "Anaj Mandi Godown #14",
    },
    {
      title: "Palledari / Loader Wages",
      category: "LABOR",
      amountPaise: 450000, // ₹4,500
      paymentMode: "CASH",
      expenseDate: daysAgo(2),
      notes: "Weekly labor settlement",
    },
    {
      title: "Chakki & Godown Electricity Bill",
      category: "ELECTRICITY",
      amountPaise: 380000, // ₹3,800
      paymentMode: "UPI",
      expenseDate: daysAgo(5),
      notes: "Commercial meter bill",
    },
  ]);

  return true;
}

