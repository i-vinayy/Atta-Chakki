import { and, eq, inArray } from "drizzle-orm";
import {
  invoiceItems,
  parties,
  payments,
  products,
  salesInvoices,
} from "@/db/schema";
import { reverseRetailBagDeduction } from "./units";

export interface DeletedInvoiceSummary {
  id: number;
  invoiceNumber: string;
  customerName: string;
  partyId: number | null;
  totalAmountPaise: number;
  reversedPaymentsCount: number;
  restoredStockItemsCount: number;
}

/**
 * Deletes a sales invoice (wholesale or retail) inside a single transaction
 * while restoring deducted flour stock (katta or loose retail bags) back to
 * inventory, removing linked upfront invoice payments, and adjusting the
 * customer's Small Shops Khata balance (preserving standalone LEDGER payments).
 */
export async function deleteSalesInvoiceEntry(
  db: any,
  invoiceId: number
): Promise<DeletedInvoiceSummary | null> {
  return db.transaction(async (tx: any) => {
    const [invoice] = await tx
      .select()
      .from(salesInvoices)
      .where(eq(salesInvoices.id, invoiceId));

    if (!invoice) {
      return null;
    }

    const items = await tx
      .select()
      .from(invoiceItems)
      .where(eq(invoiceItems.invoiceId, invoiceId));

    const restoreByProduct = new Map<
      number,
      { katta: number; retailBags: number; bagWeightKg: number }
    >();
    for (const item of items) {
      if (item.productId && item.quantity > 0) {
        const entry = restoreByProduct.get(item.productId) || {
          katta: 0,
          retailBags: 0,
          bagWeightKg: item.bagWeightKg,
        };
        if (item.unitType === "BAG") {
          entry.retailBags += item.quantity;
        } else {
          entry.katta += item.quantity;
        }
        restoreByProduct.set(item.productId, entry);
      }
    }

    const productIds = Array.from(restoreByProduct.keys());
    if (productIds.length > 0) {
      const affectedProducts = await tx
        .select()
        .from(products)
        .where(inArray(products.id, productIds));

      for (const prod of affectedProducts) {
        const restore = restoreByProduct.get(prod.id);
        if (!restore) continue;

        let nextStock = prod.currentStock + restore.katta;
        let nextLoose = prod.looseBagsSold || 0;

        if (restore.retailBags > 0) {
          const reversed = reverseRetailBagDeduction({
            currentStockKatta: nextStock,
            looseBagsSold: nextLoose,
            bagWeightKg: prod.bagWeightKg,
            bagsToRestore: restore.retailBags,
          });
          nextStock = reversed.nextStockKatta;
          nextLoose = reversed.nextLooseBagsSold;
        }

        await tx
          .update(products)
          .set({
            currentStock: nextStock,
            looseBagsSold: nextLoose,
            updatedAt: new Date(),
          })
          .where(eq(products.id, prod.id));
      }
    }

    // Delete only upfront payments recorded as part of creating this invoice;
    // standalone LEDGER payments received later remain in the customer's Khata.
    const linkedPayments = await tx
      .select()
      .from(payments)
      .where(
        and(
          eq(payments.referenceType, "SALES_INVOICE"),
          eq(payments.referenceId, invoiceId)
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
            eq(payments.referenceType, "SALES_INVOICE"),
            eq(payments.referenceId, invoiceId)
          )
        );
    }

    if (invoice.partyId) {
      const [party] = await tx
        .select()
        .from(parties)
        .where(eq(parties.id, invoice.partyId));

      if (party) {
        const creditDeltaToReverse = invoice.totalAmountPaise - linkedPaidPaise;
        await tx
          .update(parties)
          .set({
            currentBalancePaise: party.currentBalancePaise - creditDeltaToReverse,
            updatedAt: new Date(),
          })
          .where(eq(parties.id, party.id));
      }
    }

    await tx
      .delete(invoiceItems)
      .where(eq(invoiceItems.invoiceId, invoiceId));
    await tx.delete(salesInvoices).where(eq(salesInvoices.id, invoiceId));

    return {
      id: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      customerName: invoice.customerName,
      partyId: invoice.partyId ?? null,
      totalAmountPaise: invoice.totalAmountPaise,
      reversedPaymentsCount: linkedPayments.length,
      restoredStockItemsCount: productIds.length,
    };
  });
}
