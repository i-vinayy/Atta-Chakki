import { and, eq, inArray } from "drizzle-orm";
import {
  parties,
  payments,
  products,
  purchaseItems,
  purchases,
} from "@/db/schema";
import { reverseDamagedStock } from "./units";

export interface DeletedPurchaseSummary {
  id: number;
  invoiceNumber: string;
  supplierName: string;
  partyId: number | null;
  totalAmountPaise: number;
  reversedPaymentsCount: number;
  reversedStockItemsCount: number;
}

/**
 * Deletes a mill purchase entry inside a single transaction while reversing
 * its flour stock additions (and any damaged stock recorded on it), removing
 * linked upfront purchase payments, and updating the supplier's Khata payable
 * balance (preserving separate LEDGER payments).
 */
export async function deletePurchaseEntry(
  db: any,
  purchaseId: number
): Promise<DeletedPurchaseSummary | null> {
  return db.transaction(async (tx: any) => {
    const [purchase] = await tx
      .select()
      .from(purchases)
      .where(eq(purchases.id, purchaseId));

    if (!purchase) {
      return null;
    }

    const items = await tx
      .select()
      .from(purchaseItems)
      .where(eq(purchaseItems.purchaseId, purchaseId));

    const productIds: number[] = Array.from(
      new Set(
        items
          .map((item: typeof purchaseItems.$inferSelect) => item.productId)
          .filter((id: number | null): id is number => Boolean(id))
      )
    );

    if (productIds.length > 0) {
      const affectedProducts = await tx
        .select()
        .from(products)
        .where(inArray(products.id, productIds));

      const prodMap = new Map<number, typeof products.$inferSelect>();
      for (const prod of affectedProducts) {
        prodMap.set(prod.id, prod);
      }

      for (const item of items) {
        if (!item.productId) continue;
        const prod = prodMap.get(item.productId);
        if (!prod) continue;

        let nextStock = prod.currentStock;
        let nextTotal = Math.max(prod.totalStock || 0, prod.currentStock);
        let nextLooseAvail = prod.looseBagsAvailable || 0;
        let nextDmgKatta = prod.damagedKatta || 0;
        let nextDmgBags = prod.damagedBags || 0;

        // First reverse damaged stock so currentStock reflects full old addition
        const dmgQty = Math.max(0, Math.round(Number(item.damagedQuantity) || 0));
        if (dmgQty > 0) {
          const dmgUnit: "KATTA" | "BAG" =
            String(item.damagedUnit || "KATTA").toUpperCase() === "BAG"
              ? "BAG"
              : "KATTA";
          const rev = reverseDamagedStock({
            currentStockKatta: nextStock,
            looseBagsAvailable: nextLooseAvail,
            damagedKatta: nextDmgKatta,
            damagedBags: nextDmgBags,
            bagWeightKg: prod.bagWeightKg,
            unit: dmgUnit,
            quantity: dmgQty,
          });
          nextStock = rev.nextStockKatta;
          nextLooseAvail = rev.nextLooseBagsAvailable;
          nextDmgKatta = rev.nextDamagedKatta;
          nextDmgBags = rev.nextDamagedBags;
        }

        const deductQty = Math.max(0, Math.round(Number(item.quantity) || 0));
        nextStock = Math.max(0, nextStock - deductQty);
        nextTotal = Math.max(nextStock, nextTotal - deductQty);

        prodMap.set(prod.id, {
          ...prod,
          currentStock: nextStock,
          totalStock: nextTotal,
          looseBagsAvailable: nextLooseAvail,
          damagedKatta: nextDmgKatta,
          damagedBags: nextDmgBags,
        });
      }

      for (const updatedProd of prodMap.values()) {
        await tx
          .update(products)
          .set({
            currentStock: updatedProd.currentStock,
            totalStock: updatedProd.totalStock,
            looseBagsAvailable: updatedProd.looseBagsAvailable,
            damagedKatta: updatedProd.damagedKatta,
            damagedBags: updatedProd.damagedBags,
            updatedAt: new Date(),
          })
          .where(eq(products.id, updatedProd.id));
      }
    }

    // Only delete upfront payments created alongside this purchase bill;
    // standalone LEDGER payments recorded later stay in the mill's Khata history.
    const linkedPayments = await tx
      .select()
      .from(payments)
      .where(
        and(
          eq(payments.referenceType, "PURCHASE"),
          eq(payments.referenceId, purchaseId)
        )
      );

    const linkedPaidPaise = linkedPayments.reduce(
      (sum: number, pay: { amountPaise: number }) => sum + pay.amountPaise,
      0
    );

    if (linkedPayments.length > 0) {
      await tx
        .delete(payments)
        .where(
          and(
            eq(payments.referenceType, "PURCHASE"),
            eq(payments.referenceId, purchaseId)
          )
        );
    }

    if (purchase.partyId) {
      const [party] = await tx
        .select()
        .from(parties)
        .where(eq(parties.id, purchase.partyId));

      if (party) {
        const unpaidDeltaToReverse = purchase.totalAmountPaise - linkedPaidPaise;
        await tx
          .update(parties)
          .set({
            currentBalancePaise: party.currentBalancePaise - unpaidDeltaToReverse,
            updatedAt: new Date(),
          })
          .where(eq(parties.id, party.id));
      }
    }

    await tx
      .delete(purchaseItems)
      .where(eq(purchaseItems.purchaseId, purchaseId));
    await tx.delete(purchases).where(eq(purchases.id, purchaseId));

    return {
      id: purchase.id,
      invoiceNumber: purchase.invoiceNumber,
      supplierName: purchase.supplierName,
      partyId: purchase.partyId ?? null,
      totalAmountPaise: purchase.totalAmountPaise,
      reversedPaymentsCount: linkedPayments.length,
      reversedStockItemsCount: productIds.length,
    };
  });
}
