import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { eq } from "drizzle-orm";
import * as schema from "@/db/schema";
import { runSchemaBootstrap } from "@/db/bootstrap";
import {
  applyRetailBagDeduction,
  getBagsPerKatta,
  reverseRetailBagDeduction,
} from "./units";
import { createSalesInvoiceEntry } from "./invoice-create";
import { deleteSalesInvoiceEntry } from "./invoice-delete";
import { createPurchaseEntry } from "./purchase-create";
import { updatePurchaseEntry } from "./purchase-update";

async function createTestDb() {
  const pglite = new PGlite();
  await pglite.waitReady;
  await runSchemaBootstrap(async (sqlText) => {
    await pglite.exec(sqlText);
  });
  const db = drizzle(pglite, { schema }) as any;
  return { pglite, db };
}

describe("katta/bag conversion math", () => {
  it("uses 6 bags/katta for 5kg, 3 bags/katta for 10kg, and 1 for others", () => {
    assert.equal(getBagsPerKatta(5), 6);
    assert.equal(getBagsPerKatta(10), 3);
    assert.equal(getBagsPerKatta(25), 1);
    assert.equal(getBagsPerKatta(50), 1);
  });

  it("keeps katta unchanged when retail bags sold are below katta pack size", () => {
    const r5 = applyRetailBagDeduction({
      currentStockKatta: 10,
      looseBagsSold: 0,
      bagWeightKg: 5,
      bagsSold: 5,
    });
    assert.equal(r5.kattaDeducted, 0);
    assert.equal(r5.nextStockKatta, 10);
    assert.equal(r5.nextLooseBagsSold, 5);

    const r5next = applyRetailBagDeduction({
      currentStockKatta: r5.nextStockKatta,
      looseBagsSold: r5.nextLooseBagsSold,
      bagWeightKg: 5,
      bagsSold: 1,
    });
    assert.equal(r5next.kattaDeducted, 1);
    assert.equal(r5next.nextStockKatta, 9);
    assert.equal(r5next.nextLooseBagsSold, 0);

    const rev = reverseRetailBagDeduction({
      currentStockKatta: 9,
      looseBagsSold: 0,
      bagWeightKg: 5,
      bagsToRestore: 1,
    });
    assert.equal(rev.nextStockKatta, 10);
    assert.equal(rev.nextLooseBagsSold, 5);
  });

  it("handles 10kg bags (3 per katta) deduction and reversal", () => {
    const s1 = applyRetailBagDeduction({
      currentStockKatta: 5,
      looseBagsSold: 0,
      bagWeightKg: 10,
      bagsSold: 2,
    });
    assert.equal(s1.kattaDeducted, 0);
    assert.equal(s1.nextStockKatta, 5);
    assert.equal(s1.nextLooseBagsSold, 2);

    const s2 = applyRetailBagDeduction({
      currentStockKatta: s1.nextStockKatta,
      looseBagsSold: s1.nextLooseBagsSold,
      bagWeightKg: 10,
      bagsSold: 2,
    });
    assert.equal(s2.kattaDeducted, 1);
    assert.equal(s2.nextStockKatta, 4);
    assert.equal(s2.nextLooseBagsSold, 1);

    const rev = reverseRetailBagDeduction({
      currentStockKatta: 4,
      looseBagsSold: 1,
      bagWeightKg: 10,
      bagsToRestore: 2,
    });
    assert.equal(rev.nextStockKatta, 5);
    assert.equal(rev.nextLooseBagsSold, 2);
  });
});

describe("Retail sales DB integration & earnings sync", () => {
  it("deducts katta only after 6x5kg or 3x10kg bags sold and reverses cleanly on delete", async () => {
    const { pglite, db } = await createTestDb();
    try {
      const [p5] = await db
        .insert(schema.products)
        .values({
          name: "Chakki Atta 5kg",
          bagWeightKg: 5,
          currentStock: 10,
          totalStock: 10,
          looseBagsSold: 0,
          sellingPricePaise: 120000, // ₹1200/katta -> ₹200/bag
        })
        .returning();

      const [p10] = await db
        .insert(schema.products)
        .values({
          name: "Chakki Atta 10kg",
          bagWeightKg: 10,
          currentStock: 5,
          totalStock: 5,
          looseBagsSold: 0,
          sellingPricePaise: 105000, // ₹1050/katta -> ₹350/bag
        })
        .returning();

      // Retail 5kg: sell 2 bags (<6 -> no katta deducted)
      const r1 = await createSalesInvoiceEntry(db, {
        saleType: "RETAIL",
        isWalkIn: true,
        paymentStatus: "PAID",
        items: [{ productId: p5.id, quantity: 2, ratePaise: 20000 }],
      });
      assert.equal(r1.partyId, null);
      assert.equal(r1.saleType, "RETAIL");
      let [cur5] = await db
        .select()
        .from(schema.products)
        .where(eq(schema.products.id, p5.id));
      assert.equal(cur5.currentStock, 10);
      assert.equal(cur5.looseBagsSold, 2);

      // Retail 5kg: sell 4 more bags (total 6 -> deduct 1 katta)
      const r2 = await createSalesInvoiceEntry(db, {
        saleType: "RETAIL",
        isWalkIn: true,
        paymentStatus: "PAID",
        items: [{ productId: p5.id, quantity: 4, ratePaise: 20000 }],
      });
      [cur5] = await db
        .select()
        .from(schema.products)
        .where(eq(schema.products.id, p5.id));
      assert.equal(cur5.currentStock, 9);
      assert.equal(cur5.looseBagsSold, 0);

      // Delete r2 -> restore back to 10 katta, 2 loose bags
      await deleteSalesInvoiceEntry(db, r2.id);
      [cur5] = await db
        .select()
        .from(schema.products)
        .where(eq(schema.products.id, p5.id));
      assert.equal(cur5.currentStock, 10);
      assert.equal(cur5.looseBagsSold, 2);

      // Retail 10kg: sell 2 bags (<3 -> no katta deducted)
      await createSalesInvoiceEntry(db, {
        saleType: "RETAIL",
        isWalkIn: true,
        paymentStatus: "PAID",
        items: [{ productId: p10.id, quantity: 2, ratePaise: 35000 }],
      });
      let [cur10] = await db
        .select()
        .from(schema.products)
        .where(eq(schema.products.id, p10.id));
      assert.equal(cur10.currentStock, 5);
      assert.equal(cur10.looseBagsSold, 2);

      // Retail 10kg: sell 1 more bag (total 3 -> deduct 1 katta)
      await createSalesInvoiceEntry(db, {
        saleType: "RETAIL",
        isWalkIn: true,
        paymentStatus: "PAID",
        items: [{ productId: p10.id, quantity: 1, ratePaise: 35000 }],
      });
      [cur10] = await db
        .select()
        .from(schema.products)
        .where(eq(schema.products.id, p10.id));
      assert.equal(cur10.currentStock, 4);
      assert.equal(cur10.looseBagsSold, 0);

      // Confirm all invoices (retail included) sum to expected total earnings
      const allInv = await db.select().from(schema.salesInvoices);
      const totalRevenue = allInv.reduce(
        (sum: number, inv: any) => sum + inv.totalAmountPaise,
        0
      );
      assert.equal(totalRevenue, 2 * 20000 + 2 * 35000 + 1 * 35000);
    } finally {
      await pglite.close();
    }
  });
});

describe("Purchase merge & edit flows", () => {
  it("merges duplicate mill/supplier entries and updates stock/totalStock and Khata", async () => {
    const { pglite, db } = await createTestDb();
    try {
      const first = await createPurchaseEntry(db, {
        newVendorName: "Malwa Roller Mill",
        invoiceNumber: "M-1",
        paymentStatus: "UNPAID",
        items: [
          {
            productName: "Chakki Atta 50kg",
            bagWeightKg: 50,
            initialStock: 5,
            quantity: 10,
            ratePaise: 150000,
          },
        ],
      });
      assert.equal(first.merged, false);

      let [prod] = await db.select().from(schema.products);
      assert.equal(prod.currentStock, 15);
      assert.equal(prod.totalStock, 15);

      const second = await createPurchaseEntry(db, {
        newVendorName: "  malwa roller mill ",
        invoiceNumber: "M-2",
        paymentStatus: "PAID",
        items: [
          {
            productId: prod.id,
            quantity: 5,
            ratePaise: 150000,
          },
        ],
      });
      assert.equal(second.merged, true);
      assert.equal(second.id, first.id);

      const allPurchases = await db.select().from(schema.purchases);
      assert.equal(allPurchases.length, 1);
      assert.equal(allPurchases[0].totalAmountPaise, 15 * 150000);
      assert.equal(allPurchases[0].paidAmountPaise, 5 * 150000);
      assert.equal(allPurchases[0].paymentStatus, "PARTIAL");

      const items = await db
        .select()
        .from(schema.purchaseItems)
        .where(eq(schema.purchaseItems.purchaseId, first.id));
      assert.equal(items.length, 1);
      assert.equal(items[0].quantity, 15);

      [prod] = await db.select().from(schema.products);
      assert.equal(prod.currentStock, 20);
      assert.equal(prod.totalStock, 20);

      // Edit purchase quantity from 15 to 12 and mark unpaid -> reverse 3 katta & sync vendor balance
      const edited = await updatePurchaseEntry(db, first.id, {
        supplierName: "Malwa Roller Mill",
        invoiceNumber: "M-1, M-2",
        paymentStatus: "UNPAID",
        paidAmountPaise: 0,
        items: [
          {
            productId: prod.id,
            quantity: 12,
            ratePaise: 150000,
          },
        ],
      });
      assert.ok(edited);
      assert.equal(edited.totalAmountPaise, 12 * 150000);
      assert.equal(edited.paymentStatus, "UNPAID");

      [prod] = await db.select().from(schema.products);
      assert.equal(prod.currentStock, 17);
      assert.equal(prod.totalStock, 17);

      const [vendor] = await db
        .select()
        .from(schema.parties)
        .where(eq(schema.parties.id, first.partyId));
      assert.equal(vendor.currentBalancePaise, 12 * 150000);
    } finally {
      await pglite.close();
    }
  });
});
