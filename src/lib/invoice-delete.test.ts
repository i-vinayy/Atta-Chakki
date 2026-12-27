import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { eq } from "drizzle-orm";
import * as schema from "@/db/schema";
import { runSchemaBootstrap } from "@/db/bootstrap";
import { deleteSalesInvoiceEntry } from "./invoice-delete";

async function createTestDb() {
  const pglite = new PGlite();
  await pglite.waitReady;
  await runSchemaBootstrap(async (sqlText) => {
    await pglite.exec(sqlText);
  });
  const db = drizzle(pglite, { schema }) as any;
  return { pglite, db };
}

describe("deleteSalesInvoiceEntry", () => {
  it("restores flour stock, deletes upfront invoice payment, and reverses customer Udhaar balance", async () => {
    const { pglite, db } = await createTestDb();
    try {
      const [customer] = await db
        .insert(schema.parties)
        .values({
          name: "Gupta Kirana Store",
          type: "CUSTOMER",
          currentBalancePaise: 60000, // ₹1000 bill - ₹400 upfront payment = ₹600 due
        })
        .returning();

      const [flour] = await db
        .insert(schema.products)
        .values({ name: "Chakki Atta 50kg", currentStock: 12 })
        .returning();

      const [invoice] = await db
        .insert(schema.salesInvoices)
        .values({
          invoiceNumber: "INV-2026-101",
          partyId: customer.id,
          customerName: customer.name,
          totalAmountPaise: 100000,
          paidAmountPaise: 40000,
          paymentStatus: "PARTIAL",
        })
        .returning();

      await db.insert(schema.invoiceItems).values({
        invoiceId: invoice.id,
        productId: flour.id,
        productName: flour.name,
        bagWeightKg: 50,
        quantity: 8,
        ratePaise: 12500,
        totalPaise: 100000,
      });

      await db.insert(schema.payments).values({
        partyId: customer.id,
        direction: "IN",
        amountPaise: 40000,
        paymentMode: "UPI",
        referenceType: "SALES_INVOICE",
        referenceId: invoice.id,
      });

      const deleted = await deleteSalesInvoiceEntry(db, invoice.id);
      assert.ok(deleted);
      assert.equal(deleted.id, invoice.id);
      assert.equal(deleted.reversedPaymentsCount, 1);

      const [updatedFlour] = await db
        .select()
        .from(schema.products)
        .where(eq(schema.products.id, flour.id));
      assert.equal(updatedFlour.currentStock, 20);

      const [updatedCustomer] = await db
        .select()
        .from(schema.parties)
        .where(eq(schema.parties.id, customer.id));
      assert.equal(updatedCustomer.currentBalancePaise, 0);

      const remainingInvoices = await db.select().from(schema.salesInvoices);
      assert.equal(remainingInvoices.length, 0);

      const remainingPayments = await db.select().from(schema.payments);
      assert.equal(remainingPayments.length, 0);
    } finally {
      await pglite.close();
    }
  });

  it("preserves standalone LEDGER payments and turns surviving payment into Advance credit", async () => {
    const { pglite, db } = await createTestDb();
    try {
      const [customer] = await db
        .insert(schema.parties)
        .values({
          name: "Sharma General Store",
          type: "CUSTOMER",
          currentBalancePaise: 70000, // ₹1000 unpaid bill - ₹300 later LEDGER payment
        })
        .returning();

      const [flour] = await db
        .insert(schema.products)
        .values({ name: "Maida 50kg", currentStock: 5 })
        .returning();

      const [invoice] = await db
        .insert(schema.salesInvoices)
        .values({
          invoiceNumber: "INV-2026-202",
          partyId: customer.id,
          customerName: customer.name,
          totalAmountPaise: 100000,
          paidAmountPaise: 30000,
          paymentStatus: "PARTIAL",
        })
        .returning();

      await db.insert(schema.invoiceItems).values({
        invoiceId: invoice.id,
        productId: flour.id,
        productName: flour.name,
        bagWeightKg: 50,
        quantity: 6,
        ratePaise: 16667,
        totalPaise: 100000,
      });

      const [ledgerPay] = await db
        .insert(schema.payments)
        .values({
          partyId: customer.id,
          direction: "IN",
          amountPaise: 30000,
          paymentMode: "CASH",
          referenceType: "LEDGER",
        })
        .returning();

      const deleted = await deleteSalesInvoiceEntry(db, invoice.id);
      assert.ok(deleted);
      assert.equal(deleted.reversedPaymentsCount, 0);

      const [updatedFlour] = await db
        .select()
        .from(schema.products)
        .where(eq(schema.products.id, flour.id));
      assert.equal(updatedFlour.currentStock, 11);

      // Keeping the separate ₹300 LEDGER payment turns customer balance into ₹300 Advance (-30000)
      const [updatedCustomer] = await db
        .select()
        .from(schema.parties)
        .where(eq(schema.parties.id, customer.id));
      assert.equal(updatedCustomer.currentBalancePaise, -30000);

      const remainingPayments = await db.select().from(schema.payments);
      assert.equal(remainingPayments.length, 1);
      assert.equal(remainingPayments[0].id, ledgerPay.id);
    } finally {
      await pglite.close();
    }
  });

  it("returns null cleanly for a non-existent invoice ID", async () => {
    const { pglite, db } = await createTestDb();
    try {
      const deleted = await deleteSalesInvoiceEntry(db, 99999);
      assert.equal(deleted, null);
    } finally {
      await pglite.close();
    }
  });
});

