import { and, eq, inArray } from "drizzle-orm";
import {
  parties,
  payments,
  products,
  purchaseItems,
  purchases,
} from "@/db/schema";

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
 * its flour stock additions, removing linked upfront purchase payments, and
 * updating the supplier's Khata payable balance (preserving separate LEDGER payments).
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

    const qtyByProduct = new Map<number, number>();
    for (const item of items) {
      if (item.productId && item.quantity > 0) {
        qtyByProduct.set(
          item.productId,
          (qtyByProduct.get(item.productId) || 0) + item.quantity
        );
      }
    }

    const productIds = Array.from(qtyByProduct.keys());
    if (productIds.length > 0) {
      const affectedProducts = await tx
        .select()
        .from(products)
        .where(inArray(products.id, productIds));

      for (const prod of affectedProducts) {
        const deductQty = qtyByProduct.get(prod.id) || 0;
        const nextStock = Math.max(0, prod.currentStock - deductQty);
        const prevTotal = Math.max(prod.totalStock || 0, prod.currentStock);
        const nextTotal = Math.max(nextStock, prevTotal - deductQty);
        await tx
          .update(products)
          .set({
            currentStock: nextStock,
            totalStock: nextTotal,
            updatedAt: new Date(),
          })
          .where(eq(products.id, prod.id));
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

