import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { eq } from "drizzle-orm";
import * as schema from "@/db/schema";
import { runSchemaBootstrap } from "@/db/bootstrap";
import { isOwnBusinessSupplier } from "./supplier";
import { createPurchaseEntry } from "./purchase-create";
import { createSalesInvoiceEntry } from "./invoice-create";

async function createTestDb() {
  const pglite = new PGlite();
  await pglite.waitReady;
  await runSchemaBootstrap(async (sqlText) => {
    await pglite.exec(sqlText);
  });
  const db = drizzle(pglite, { schema }) as any;
  return { pglite, db };
}

describe("Jain own-supplier exclusion & external mill payables", () => {
  it("identifies Jain variants as own-business suppliers while keeping external mills separate", () => {
    assert.equal(isOwnBusinessSupplier("jain"), true);
    assert.equal(isOwnBusinessSupplier("Jain Enterprises"), true);
    assert.equal(isOwnBusinessSupplier("  jain enterprises  "), true);
    assert.equal(isOwnBusinessSupplier("Shri Jain Chakki"), true);
    assert.equal(isOwnBusinessSupplier("जैन एंटरप्राइजेज़"), true);

    assert.equal(isOwnBusinessSupplier("Ganesh Roller Mill"), false);
    assert.equal(isOwnBusinessSupplier("Malwa Wheat Suppliers"), false);
    assert.equal(isOwnBusinessSupplier(""), false);
    assert.equal(isOwnBusinessSupplier(null), false);
  });

  it("adds stock without creating Flour Mills Payables when supplier is Jain / Jain Enterprises", async () => {
    const { pglite, db } = await createTestDb();
    try {
      const purchase = await createPurchaseEntry(db, {
        newVendorName: "Jain Enterprises",
        invoiceNumber: "OWN-001",
        paymentStatus: "UNPAID",
        items: [
          {
            productName: "Chakki Atta 50kg",
            quantity: 20,
            bagWeightKg: 50,
            ratePaise: 150000,
          },
        ],
      });

      assert.equal(purchase.partyId, null);
      assert.equal(purchase.supplierName, "Jain Enterprises");

      const vendors = await db
        .select()
        .from(schema.parties)
        .where(eq(schema.parties.type, "VENDOR"));
      assert.equal(vendors.length, 0);

      const payments = await db.select().from(schema.payments);
      assert.equal(payments.length, 0);

      const [prod] = await db.select().from(schema.products);
      assert.equal(prod.currentStock, 20);
    } finally {
      await pglite.close();
    }
  });

  it("creates Flour Mills Payable in Khata Ledger when supplier is different from Jain", async () => {
    const { pglite, db } = await createTestDb();
    try {
      const purchase = await createPurchaseEntry(db, {
        newVendorName: "Malwa Roller Mill",
        invoiceNumber: "MALWA-11",
        paymentStatus: "PARTIAL",
        paidAmountPaise: 100000,
        items: [
          {
            productName: "Sharbati 25kg",
            quantity: 10,
            bagWeightKg: 25,
            ratePaise: 90000, // total ₹9,000 -> ₹1,000 paid -> ₹8,000 payable
          },
        ],
      });

      assert.ok(purchase.partyId);
      const [vendor] = await db
        .select()
        .from(schema.parties)
        .where(eq(schema.parties.id, purchase.partyId));
      assert.equal(vendor.type, "VENDOR");
      assert.equal(vendor.name, "Malwa Roller Mill");
      assert.equal(vendor.currentBalancePaise, 800000);
    } finally {
      await pglite.close();
    }
  });
});

describe("Sales invoices for existing & new shops under Small Shops Khata", () => {
  it("adds existing and new shop invoices to Small Shops balance and avoids duplicate customer accounts", async () => {
    const { pglite, db } = await createTestDb();
    try {
      const [prod] = await db
        .insert(schema.products)
        .values({
          name: "Chakki Atta 50kg",
          bagWeightKg: 50,
          currentStock: 50,
          sellingPricePaise: 160000,
        })
        .returning();

      // 1. New Shop invoice (Unpaid / Udhaar)
      const invNewShop = await createSalesInvoiceEntry(db, {
        customerName: "Gupta Kirana Store",
        customerPhone: "9876543210",
        paymentStatus: "UNPAID",
        items: [{ productId: prod.id, quantity: 5, ratePaise: 160000 }], // ₹8,000
      });

      assert.ok(invNewShop.partyId);

      // 2. Existing Shop invoice via partyId (Partial)
      const invExisting = await createSalesInvoiceEntry(db, {
        partyId: invNewShop.partyId,
        paymentStatus: "PARTIAL",
        paidAmountPaise: 200000, // ₹3,200 total - ₹2,000 paid = ₹1,200 added
        items: [{ productId: prod.id, quantity: 2, ratePaise: 160000 }],
      });

      assert.equal(invExisting.partyId, invNewShop.partyId);

      // 3. Re-entering same shop via New Shop mode reuses existing CUSTOMER record
      const invMatched = await createSalesInvoiceEntry(db, {
        customerName: "  gupta kirana store ",
        paymentStatus: "UNPAID",
        items: [{ productId: prod.id, quantity: 1, ratePaise: 160000 }], // ₹1,600
      });

      assert.equal(invMatched.partyId, invNewShop.partyId);

      const customers = await db
        .select()
        .from(schema.parties)
        .where(eq(schema.parties.type, "CUSTOMER"));
      assert.equal(customers.length, 1);
      // ₹8,000 + ₹1,200 + ₹1,600 = ₹10,800 -> 1080000 paise
      assert.equal(customers[0].currentBalancePaise, 1080000);

      const [updatedProd] = await db
        .select()
        .from(schema.products)
        .where(eq(schema.products.id, prod.id));
      assert.equal(updatedProd.currentStock, 42);
    } finally {
      await pglite.close();
    }
  });
});

