import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { eq } from "drizzle-orm";
import * as schema from "@/db/schema";
import { runSchemaBootstrap } from "@/db/bootstrap";
import {
  applyDamagedStock,
  getSellableKatta,
  getTotalAvailableBags,
  reverseDamagedStock,
} from "./units";
import { createPurchaseEntry } from "./purchase-create";
import { updatePurchaseEntry } from "./purchase-update";
import { deletePurchaseEntry } from "./purchase-delete";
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

describe("Damaged stock math rules", () => {
  it("moves damaged 5kg/10kg katta into loose retail bags and keeps 1:1 katta unsellable", () => {
    const r5 = applyDamagedStock({
      currentStockKatta: 10,
      looseBagsAvailable: 0,
      damagedKatta: 0,
      damagedBags: 0,
      bagWeightKg: 5,
      unit: "KATTA",
      quantity: 1,
    });
    assert.equal(r5.nextStockKatta, 9);
    assert.equal(r5.nextDamagedKatta, 1);
    assert.equal(r5.nextLooseBagsAvailable, 6);
    assert.equal(r5.movedToLooseBags, 6);
    assert.equal(getTotalAvailableBags(9, 5, 0, 0, 6), 60);

    const rev5 = reverseDamagedStock({
      currentStockKatta: 9,
      looseBagsAvailable: 6,
      damagedKatta: 1,
      damagedBags: 0,
      bagWeightKg: 5,
      unit: "KATTA",
      quantity: 1,
    });
    assert.equal(rev5.nextStockKatta, 10);
    assert.equal(rev5.nextLooseBagsAvailable, 0);
    assert.equal(rev5.nextDamagedKatta, 0);

    const r50 = applyDamagedStock({
      currentStockKatta: 10,
      looseBagsAvailable: 0,
      damagedKatta: 0,
      damagedBags: 0,
      bagWeightKg: 50,
      unit: "KATTA",
      quantity: 2,
    });
    assert.equal(r50.nextStockKatta, 8);
    assert.equal(r50.nextDamagedKatta, 2);
    assert.equal(r50.nextLooseBagsAvailable, 0);
    assert.equal(getSellableKatta(8, 50, 0), 8);
  });

  it("keeps damaged bags unsellable and reduces both sellable bags and full sealed kattas", () => {
    const dBag = applyDamagedStock({
      currentStockKatta: 10,
      looseBagsAvailable: 0,
      damagedKatta: 0,
      damagedBags: 0,
      bagWeightKg: 5,
      unit: "BAG",
      quantity: 2,
    });
    assert.equal(dBag.nextStockKatta, 10);
    assert.equal(dBag.nextLooseBagsAvailable, 0);
    assert.equal(dBag.nextDamagedBags, 2);
    assert.equal(getTotalAvailableBags(10, 5, 0, 2, 0), 58);
    assert.equal(getSellableKatta(10, 5, 2), 9);
  });
});

describe("Damaged stock DB integration", () => {
  it("moves damaged 5kg katta to loose for retail sale and reverses on edit/delete", async () => {
    const { pglite, db } = await createTestDb();
    try {
      const purchase = await createPurchaseEntry(db, {
        newVendorName: "Jain Enterprises",
        paymentStatus: "PAID",
        items: [
          {
            productName: "Atta 5kg",
            bagWeightKg: 5,
            quantity: 10,
            damagedUnit: "KATTA",
            damagedQuantity: 1,
            ratePaise: 120000,
          },
        ],
      });

      let [prod] = await db.select().from(schema.products);
      assert.equal(prod.totalStock, 10);
      assert.equal(prod.currentStock, 9);
      assert.equal(prod.damagedKatta, 1);
      assert.equal(prod.looseBagsAvailable, 6);

      // Retail sells 4 bags -> comes from looseBagsAvailable first, sealed currentStock stays 9
      await createSalesInvoiceEntry(db, {
        saleType: "RETAIL",
        isWalkIn: true,
        paymentStatus: "PAID",
        items: [{ productId: prod.id, quantity: 4, ratePaise: 20000 }],
      });
      [prod] = await db.select().from(schema.products);
      assert.equal(prod.currentStock, 9);
      assert.equal(prod.looseBagsAvailable, 2);
      assert.equal(prod.looseBagsSold, 0);

      // Retail sells 3 more bags -> uses 2 loose + 1 from sealed katta (still <6 so sealed stays 9)
      await createSalesInvoiceEntry(db, {
        saleType: "RETAIL",
        isWalkIn: true,
        paymentStatus: "PAID",
        items: [{ productId: prod.id, quantity: 3, ratePaise: 20000 }],
      });
      [prod] = await db.select().from(schema.products);
      assert.equal(prod.currentStock, 9);
      assert.equal(prod.looseBagsAvailable, 0);
      assert.equal(prod.looseBagsSold, 1);

      // Editing purchase to remove damage restores the 1 sealed katta and clears damagedKatta
      await updatePurchaseEntry(db, purchase.id, {
        supplierName: "Jain Enterprises",
        paymentStatus: "PAID",
        items: [
          {
            productId: prod.id,
            quantity: 10,
            damagedUnit: "KATTA",
            damagedQuantity: 0,
            ratePaise: 120000,
          },
        ],
      });
      [prod] = await db.select().from(schema.products);
      assert.equal(prod.currentStock, 10);
      assert.equal(prod.damagedKatta, 0);
      assert.equal(prod.totalStock, 10);
    } finally {
      await pglite.close();
    }
  });

  it("blocks selling unsellable damaged bags in retail and wholesale while keeping them in totalStock", async () => {
    const { pglite, db } = await createTestDb();
    try {
      const purchase = await createPurchaseEntry(db, {
        newVendorName: "Jain Enterprises",
        paymentStatus: "PAID",
        items: [
          {
            productName: "Atta 5kg",
            bagWeightKg: 5,
            quantity: 10,
            damagedUnit: "BAG",
            damagedQuantity: 2,
            ratePaise: 120000,
          },
        ],
      });

      const [prod] = await db.select().from(schema.products);
      assert.equal(prod.totalStock, 10);
      assert.equal(prod.currentStock, 10);
      assert.equal(prod.damagedBags, 2);

      // 59 retail bags exceeds 58 sellable bags -> blocked!
      await assert.rejects(
        () =>
          createSalesInvoiceEntry(db, {
            saleType: "RETAIL",
            isWalkIn: true,
            paymentStatus: "PAID",
            items: [{ productId: prod.id, quantity: 59, ratePaise: 20000 }],
          }),
        /damaged stock cannot be sold/i
      );

      // 10 wholesale kattas exceeds 9 sealed kattas -> blocked!
      await assert.rejects(
        () =>
          createSalesInvoiceEntry(db, {
            saleType: "WHOLESALE",
            customerName: "Gupta Kirana",
            paymentStatus: "UNPAID",
            items: [{ productId: prod.id, quantity: 10, ratePaise: 120000 }],
          }),
        /damaged stock cannot be sold as katta/i
      );

      // Deleting the purchase clears damagedBags & stock back to 0
      await deletePurchaseEntry(db, purchase.id);
      const [afterDel] = await db
        .select()
        .from(schema.products)
        .where(eq(schema.products.id, prod.id));
      assert.equal(afterDel.currentStock, 0);
      assert.equal(afterDel.totalStock, 0);
      assert.equal(afterDel.damagedBags, 0);
    } finally {
      await pglite.close();
    }
  });
});
