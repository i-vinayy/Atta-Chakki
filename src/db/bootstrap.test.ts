import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { count } from "drizzle-orm";
import * as schema from "./schema";
import { migrateLegacyAttaTablesOnce, runSchemaBootstrap } from "./bootstrap";

describe("Atta Chakki _atta_chakki table suffix & isolated new expenses table", () => {
  it("creates suffixed tables, preserves legacy tables, isolates expenses_atta_chakki, and copies other legacy tables once", async () => {
    const pglite = new PGlite(); // in-memory only
    await pglite.waitReady;

    // Simulate legacy tables including colliding shared `expenses`
    await pglite.exec(`
      CREATE TABLE products (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        brand TEXT NOT NULL DEFAULT 'Mill Fresh',
        bag_weight_kg INTEGER NOT NULL DEFAULT 50,
        unit_label TEXT NOT NULL DEFAULT '50kg Bag',
        current_stock INTEGER NOT NULL DEFAULT 0,
        purchase_price_paise INTEGER NOT NULL DEFAULT 0,
        selling_price_paise INTEGER NOT NULL DEFAULT 0,
        low_stock_threshold INTEGER NOT NULL DEFAULT 10,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      INSERT INTO products (id, name, current_stock) VALUES (7, 'Sharbati Atta 50kg', 25);

      CREATE TABLE parties (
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
      INSERT INTO parties (id, name, type) VALUES (4, 'Ganesh Flour Mill', 'VENDOR');

      CREATE TABLE expenses (
        id SERIAL PRIMARY KEY,
        title TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'OTHER',
        amount_paise INTEGER NOT NULL,
        payment_mode TEXT NOT NULL DEFAULT 'CASH',
        expense_date TEXT NOT NULL DEFAULT '2026-12-21',
        notes TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      INSERT INTO expenses (id, title, category, amount_paise) VALUES (1, 'Gym Rent (Other App)', 'RENT', 1200000);
    `);

    const db = drizzle(pglite, { schema }) as any;
    await runSchemaBootstrap(async (sqlText) => {
      await pglite.exec(sqlText);
    });
    await migrateLegacyAttaTablesOnce(db);

    const copiedProducts = await db.select().from(schema.products);
    assert.equal(copiedProducts.length, 1);
    assert.equal(copiedProducts[0].id, 7);
    assert.equal(copiedProducts[0].name, "Sharbati Atta 50kg");

    const copiedParties = await db.select().from(schema.parties);
    assert.equal(copiedParties.length, 1);
    assert.equal(copiedParties[0].name, "Ganesh Flour Mill");

    // New isolated expense table MUST NOT pull legacy shared `expenses` rows!
    const newExpenses = await db.select().from(schema.expenses);
    assert.equal(newExpenses.length, 0);

    // Inserting into new tables works & increments sequences past legacy max id
    const [newExp] = await db
      .insert(schema.expenses)
      .values({ title: "Chakki Electricity", category: "ELECTRICITY", amountPaise: 450000 })
      .returning();
    assert.equal(newExp.id, 1);

    const [newProd] = await db
      .insert(schema.products)
      .values({ name: "Maida 50kg", currentStock: 10 })
      .returning();
    assert.ok(newProd.id > 7);

    // Legacy tables untouched
    const legacyExpensesRes = await pglite.query(`SELECT COUNT(*)::int AS cnt FROM expenses`);
    assert.equal((legacyExpensesRes.rows[0] as any).cnt, 1);

    // Idempotent: clearing new products does NOT re-copy legacy products on next boot
    await db.delete(schema.products);
    await migrateLegacyAttaTablesOnce(db);
    const [{ value: afterDeleteCount }] = await db
      .select({ value: count() })
      .from(schema.products);
    assert.equal(afterDeleteCount, 0);

    await pglite.close();
  });
});

