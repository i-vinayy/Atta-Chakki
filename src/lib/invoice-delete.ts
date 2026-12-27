import { and, eq, inArray } from "drizzle-orm";
import {
  invoiceItems,
  parties,
  payments,
  products,
  salesInvoices,
} from "@/db/schema";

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
 * Deletes a sales invoice inside a single transaction while restoring
 * deducted flour stock back to inventory, removing linked upfront invoice
 * payments, and adjusting the customer's Small Shops Khata balance
 * (preserving standalone LEDGER payments).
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
        const restoreQty = qtyByProduct.get(prod.id) || 0;
        await tx
          .update(products)
          .set({
            currentStock: prod.currentStock + restoreQty,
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

