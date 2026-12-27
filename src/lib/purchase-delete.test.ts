import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { eq } from "drizzle-orm";
import * as schema from "@/db/schema";
import { runSchemaBootstrap } from "@/db/bootstrap";
import { deletePurchaseEntry } from "./purchase-delete";

async function createTestDb() {
  const pglite = new PGlite();
  await pglite.waitReady;
  await runSchemaBootstrap(async (sqlText) => {
    await pglite.exec(sqlText);
  });
  const db = drizzle(pglite, { schema }) as any;
  return { pglite, db };
}

describe("deletePurchaseEntry", () => {
  it("reverses added flour stock, deletes upfront purchase payment, and adjusts vendor payable balance", async () => {
    const { pglite, db } = await createTestDb();
    try {
      const [vendor] = await db
        .insert(schema.parties)
        .values({
          name: "Ganesh Roller Mill",
          type: "VENDOR",
          currentBalancePaise: 60000, // ₹600 payable from ₹1000 bill - ₹400 upfront
        })
        .returning();

      const [flour] = await db
        .insert(schema.products)
        .values({ name: "Chakki Atta 50kg", currentStock: 25 })
        .returning();

      const [purchase] = await db
        .insert(schema.purchases)
        .values({
          partyId: vendor.id,
          supplierName: vendor.name,
          invoiceNumber: "MILL-101",
          totalAmountPaise: 100000,
          paidAmountPaise: 40000,
          paymentStatus: "PARTIAL",
        })
        .returning();

      await db.insert(schema.purchaseItems).values({
        purchaseId: purchase.id,
        productId: flour.id,
        productName: flour.name,
        bagWeightKg: 50,
        quantity: 10,
        ratePaise: 10000,
        totalPaise: 100000,
      });

      await db.insert(schema.payments).values({
        partyId: vendor.id,
        direction: "OUT",
        amountPaise: 40000,
        paymentMode: "UPI",
        referenceType: "PURCHASE",
        referenceId: purchase.id,
      });

      const deleted = await deletePurchaseEntry(db, purchase.id);
      assert.ok(deleted);
      assert.equal(deleted.id, purchase.id);
      assert.equal(deleted.reversedPaymentsCount, 1);

      const [updatedFlour] = await db
        .select()
        .from(schema.products)
        .where(eq(schema.products.id, flour.id));
      assert.equal(updatedFlour.currentStock, 15);

      const [updatedVendor] = await db
        .select()
        .from(schema.parties)
        .where(eq(schema.parties.id, vendor.id));
      assert.equal(updatedVendor.currentBalancePaise, 0);

      const remainingPurchases = await db.select().from(schema.purchases);
      assert.equal(remainingPurchases.length, 0);

      const remainingPayments = await db.select().from(schema.payments);
      assert.equal(remainingPayments.length, 0);
    } finally {
      await pglite.close();
    }
  });

  it("floors stock at 0 when bags were already sold and preserves separate LEDGER payments", async () => {
    const { pglite, db } = await createTestDb();
    try {
      const [vendor] = await db
        .insert(schema.parties)
        .values({
          name: "Shree Flour Mill",
          type: "VENDOR",
          currentBalancePaise: 70000, // ₹1000 unpaid bill - ₹300 later LEDGER pay
        })
        .returning();

      const [flour] = await db
        .insert(schema.products)
        .values({ name: "Maida 50kg", currentStock: 3 }) // lower than 10 purchased
        .returning();

      const [purchase] = await db
        .insert(schema.purchases)
        .values({
          partyId: vendor.id,
          supplierName: vendor.name,
          invoiceNumber: "MILL-202",
          totalAmountPaise: 100000,
          paidAmountPaise: 30000,
          paymentStatus: "PARTIAL",
        })
        .returning();

      await db.insert(schema.purchaseItems).values({
        purchaseId: purchase.id,
        productId: flour.id,
        productName: flour.name,
        bagWeightKg: 50,
        quantity: 10,
        ratePaise: 10000,
        totalPaise: 100000,
      });

      const [ledgerPay] = await db
        .insert(schema.payments)
        .values({
          partyId: vendor.id,
          direction: "OUT",
          amountPaise: 30000,
          paymentMode: "CASH",
          referenceType: "LEDGER",
        })
        .returning();

      const deleted = await deletePurchaseEntry(db, purchase.id);
      assert.ok(deleted);
      assert.equal(deleted.reversedPaymentsCount, 0);

      const [updatedFlour] = await db
        .select()
        .from(schema.products)
        .where(eq(schema.products.id, flour.id));
      assert.equal(updatedFlour.currentStock, 0);

      // Keeping the separate ₹300 LEDGER payment turns remaining balance into ₹300 advance (-30000 paise)
      const [updatedVendor] = await db
        .select()
        .from(schema.parties)
        .where(eq(schema.parties.id, vendor.id));
      assert.equal(updatedVendor.currentBalancePaise, -30000);

      const remainingPayments = await db.select().from(schema.payments);
      assert.equal(remainingPayments.length, 1);
      assert.equal(remainingPayments[0].id, ledgerPay.id);
    } finally {
      await pglite.close();
    }
  });

  it("returns null cleanly for a non-existent purchase ID", async () => {
    const { pglite, db } = await createTestDb();
    try {
      const deleted = await deletePurchaseEntry(db, 99999);
      assert.equal(deleted, null);
    } finally {
      await pglite.close();
    }
  });
});

