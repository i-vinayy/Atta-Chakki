import { and, eq, inArray, sql } from "drizzle-orm";
import {
  parties,
  payments,
  products,
  purchaseItems,
  purchases,
} from "@/db/schema";
import { isOwnBusinessSupplier } from "./supplier";
import type { PurchaseLineInput } from "./purchase-create";
import { applyDamagedStock, reverseDamagedStock } from "./units";

export interface UpdatePurchaseInput {
  partyId?: number | null;
  supplierName?: string;
  invoiceNumber?: string;
  purchaseDate?: Date | string;
  invoiceImageUrl?: string | null;
  items?: PurchaseLineInput[];
  totalAmountPaise?: number;
  paidAmountPaise?: number;
  paymentStatus?: string;
  paymentMode?: string;
  notes?: string;
}

/**
 * Edits an existing mill purchase entry atomically inside a transaction:
 * 1. Reverses old purchase item stock quantities & damaged stock counters.
 * 2. Removes old upfront `PURCHASE` payments & reverses old vendor Khata delta.
 * 3. Applies updated supplier, items, stock additions, damaged stock, totals,
 *    upfront payment & vendor balance.
 */
export async function updatePurchaseEntry(
  db: any,
  purchaseId: number,
  body: UpdatePurchaseInput
) {
  return db.transaction(async (tx: any) => {
    const [existing] = await tx
      .select()
      .from(purchases)
      .where(eq(purchases.id, purchaseId));

    if (!existing) {
      return null;
    }

    const oldItems = await tx
      .select()
      .from(purchaseItems)
      .where(eq(purchaseItems.purchaseId, purchaseId));

    // 1. Reverse old stock additions & damaged stock recorded on this purchase
    const oldProductIds: number[] = Array.from(
      new Set(
        oldItems
          .map((item: typeof purchaseItems.$inferSelect) => item.productId)
          .filter((id: number | null): id is number => Boolean(id))
      )
    );

    if (oldProductIds.length > 0) {
      const affectedProducts = await tx
        .select()
        .from(products)
        .where(inArray(products.id, oldProductIds));

      const prodMap = new Map<number, typeof products.$inferSelect>();
      for (const prod of affectedProducts) {
        prodMap.set(prod.id, prod);
      }

      for (const item of oldItems) {
        if (!item.productId) continue;
        const prod = prodMap.get(item.productId);
        if (!prod) continue;

        let nextCurrent = prod.currentStock;
        let nextTotal = Math.max(prod.totalStock || 0, prod.currentStock);
        let nextLooseAvail = prod.looseBagsAvailable || 0;
        let nextDmgKatta = prod.damagedKatta || 0;
        let nextDmgBags = prod.damagedBags || 0;

        // First reverse damaged stock so currentStock reflects full old qty
        const dmgQty = Math.max(0, Math.round(Number(item.damagedQuantity) || 0));
        if (dmgQty > 0) {
          const dmgUnit: "KATTA" | "BAG" =
            String(item.damagedUnit || "KATTA").toUpperCase() === "BAG"
              ? "BAG"
              : "KATTA";
          const rev = reverseDamagedStock({
            currentStockKatta: nextCurrent,
            looseBagsAvailable: nextLooseAvail,
            damagedKatta: nextDmgKatta,
            damagedBags: nextDmgBags,
            bagWeightKg: prod.bagWeightKg,
            unit: dmgUnit,
            quantity: dmgQty,
          });
          nextCurrent = rev.nextStockKatta;
          nextLooseAvail = rev.nextLooseBagsAvailable;
          nextDmgKatta = rev.nextDamagedKatta;
          nextDmgBags = rev.nextDamagedBags;
        }

        // Then reverse the received quantity
        const deductQty = Math.max(0, Math.round(Number(item.quantity) || 0));
        nextCurrent = Math.max(0, nextCurrent - deductQty);
        nextTotal = Math.max(nextCurrent, nextTotal - deductQty);

        prodMap.set(prod.id, {
          ...prod,
          currentStock: nextCurrent,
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

    // 2. Reverse linked upfront PURCHASE payments & old vendor payable delta
    const linkedPayments = await tx
      .select()
      .from(payments)
      .where(
        and(
          eq(payments.referenceType, "PURCHASE"),
          eq(payments.referenceId, purchaseId)
        )
      );

    const oldLinkedPaidPaise = linkedPayments.reduce(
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

    if (existing.partyId) {
      const [oldVendor] = await tx
        .select()
        .from(parties)
        .where(eq(parties.id, existing.partyId));
      if (oldVendor) {
        const oldUnpaidToReverse =
          existing.totalAmountPaise - oldLinkedPaidPaise;
        await tx
          .update(parties)
          .set({
            currentBalancePaise:
              oldVendor.currentBalancePaise - oldUnpaidToReverse,
            updatedAt: new Date(),
          })
          .where(eq(parties.id, oldVendor.id));
      }
    }

    // 3. Resolve updated metadata & supplier
    const supplierNameInput =
      body.supplierName !== undefined
        ? String(body.supplierName).trim()
        : existing.supplierName;
    if (!supplierNameInput) {
      throw new Error("Mill / Supplier name is required");
    }

    const invoiceNumber =
      body.invoiceNumber !== undefined
        ? String(body.invoiceNumber).trim()
        : existing.invoiceNumber;
    const purchaseDate = body.purchaseDate
      ? new Date(body.purchaseDate)
      : new Date(existing.purchaseDate);
    if (Number.isNaN(purchaseDate.getTime())) {
      throw new Error("Invalid purchase date");
    }
    const notes =
      body.notes !== undefined ? String(body.notes).trim() : existing.notes;
    const invoiceImageUrl =
      body.invoiceImageUrl !== undefined
        ? body.invoiceImageUrl
          ? String(body.invoiceImageUrl).trim() || null
          : null
        : existing.invoiceImageUrl;

    const ownSupplier = isOwnBusinessSupplier(supplierNameInput);
    let nextPartyId: number | null = null;
    let finalSupplierName = supplierNameInput;

    if (!ownSupplier) {
      if (body.partyId) {
        const [v] = await tx
          .select()
          .from(parties)
          .where(eq(parties.id, Number(body.partyId)));
        if (v) {
          nextPartyId = v.id;
          finalSupplierName = v.name;
        }
      }
      if (!nextPartyId) {
        const [matchedVendor] = await tx
          .select()
          .from(parties)
          .where(
            and(
              eq(parties.isArchived, false),
              eq(parties.type, "VENDOR"),
              sql`LOWER(TRIM(${parties.name})) = LOWER(${supplierNameInput})`
            )
          )
          .limit(1);
        if (matchedVendor) {
          nextPartyId = matchedVendor.id;
          finalSupplierName = matchedVendor.name;
        } else {
          const [newVendor] = await tx
            .insert(parties)
            .values({
              name: supplierNameInput,
              type: "VENDOR",
              lastTransactionAt: purchaseDate,
            })
            .returning();
          nextPartyId = newVendor.id;
          finalSupplierName = newVendor.name;
        }
      }
    }

    // 4. Replace items & re-apply stock + damaged additions
    const rawItems = Array.isArray(body.items)
      ? body.items.filter((item) => {
          const qty = Math.round(Number(item.quantity) || 0);
          const hasProduct =
            Boolean(item.productId) ||
            Boolean(String(item.productName || "").trim());
          return qty > 0 && hasProduct;
        })
      : oldItems.map((it: typeof purchaseItems.$inferSelect) => ({
          productId: it.productId,
          productName: it.productName,
          bagWeightKg: it.bagWeightKg,
          quantity: it.quantity,
          damagedUnit:
            String(it.damagedUnit || "KATTA").toUpperCase() === "BAG"
              ? ("BAG" as const)
              : ("KATTA" as const),
          damagedQuantity: it.damagedQuantity || 0,
          ratePaise: it.ratePaise,
        }));

    if (!invoiceImageUrl && rawItems.length === 0) {
      throw new Error(
        "Purchase must have at least one flour item or an invoice photo"
      );
    }

    await tx
      .delete(purchaseItems)
      .where(eq(purchaseItems.purchaseId, purchaseId));

    const insertedItems = [];
    const createdProductsByKey = new Map<
      string,
      typeof products.$inferSelect
    >();

    for (const item of rawItems) {
      const qty = Math.max(0, Math.round(Number(item.quantity) || 0));
      const rate = Math.max(0, Math.round(Number(item.ratePaise) || 0));
      const damagedUnit: "KATTA" | "BAG" =
        String(item.damagedUnit || "KATTA").toUpperCase() === "BAG"
          ? "BAG"
          : "KATTA";
      const damagedQty = Math.max(
        0,
        Math.round(Number(item.damagedQuantity) || 0)
      );
      if (qty <= 0) continue;

      let productName = String(item.productName || "").trim();
      const brand = String(item.brand || "Mill Fresh").trim() || "Mill Fresh";
      let bagWeightKg = Math.max(1, Math.round(Number(item.bagWeightKg) || 50));
      let prodId = item.productId ? Number(item.productId) : null;

      if (prodId) {
        const [prod] = await tx
          .select()
          .from(products)
          .where(eq(products.id, prodId));
        if (prod) {
          productName = productName || prod.name;
          bagWeightKg = prod.bagWeightKg;
          const prevTotal = Math.max(prod.totalStock || 0, prod.currentStock);
          const dmgRes = applyDamagedStock({
            currentStockKatta: prod.currentStock + qty,
            looseBagsAvailable: prod.looseBagsAvailable || 0,
            damagedKatta: prod.damagedKatta || 0,
            damagedBags: prod.damagedBags || 0,
            bagWeightKg: prod.bagWeightKg,
            unit: damagedUnit,
            quantity: damagedQty,
          });
          await tx
            .update(products)
            .set({
              currentStock: dmgRes.nextStockKatta,
              totalStock: prevTotal + qty,
              looseBagsAvailable: dmgRes.nextLooseBagsAvailable,
              damagedKatta: dmgRes.nextDamagedKatta,
              damagedBags: dmgRes.nextDamagedBags,
              purchasePricePaise: rate > 0 ? rate : prod.purchasePricePaise,
              updatedAt: new Date(),
            })
            .where(eq(products.id, prod.id));
        }
      } else if (productName) {
        const key = `${productName.toLowerCase()}::${bagWeightKg}`;
        let matchedProd = createdProductsByKey.get(key);
        if (!matchedProd) {
          const [existingProd] = await tx
            .select()
            .from(products)
            .where(
              and(
                eq(products.isActive, true),
                sql`LOWER(TRIM(${products.name})) = LOWER(${productName})`,
                eq(products.bagWeightKg, bagWeightKg)
              )
            )
            .limit(1);
          if (existingProd) matchedProd = existingProd;
        }

        if (matchedProd) {
          prodId = matchedProd.id;
          productName = matchedProd.name;
          const prevTotal = Math.max(
            matchedProd.totalStock || 0,
            matchedProd.currentStock
          );
          const dmgRes = applyDamagedStock({
            currentStockKatta: matchedProd.currentStock + qty,
            looseBagsAvailable: matchedProd.looseBagsAvailable || 0,
            damagedKatta: matchedProd.damagedKatta || 0,
            damagedBags: matchedProd.damagedBags || 0,
            bagWeightKg: matchedProd.bagWeightKg,
            unit: damagedUnit,
            quantity: damagedQty,
          });
          const [updatedProd] = await tx
            .update(products)
            .set({
              currentStock: dmgRes.nextStockKatta,
              totalStock: prevTotal + qty,
              looseBagsAvailable: dmgRes.nextLooseBagsAvailable,
              damagedKatta: dmgRes.nextDamagedKatta,
              damagedBags: dmgRes.nextDamagedBags,
              purchasePricePaise:
                rate > 0 ? rate : matchedProd.purchasePricePaise,
              updatedAt: new Date(),
            })
            .where(eq(products.id, matchedProd.id))
            .returning();
          createdProductsByKey.set(key, updatedProd);
        } else {
          const dmgRes = applyDamagedStock({
            currentStockKatta: qty,
            looseBagsAvailable: 0,
            damagedKatta: 0,
            damagedBags: 0,
            bagWeightKg,
            unit: damagedUnit,
            quantity: damagedQty,
          });
          const [newProd] = await tx
            .insert(products)
            .values({
              name: productName,
              brand,
              bagWeightKg,
              unitLabel: `${bagWeightKg}kg Katta`,
              currentStock: dmgRes.nextStockKatta,
              totalStock: qty,
              looseBagsSold: 0,
              looseBagsAvailable: dmgRes.nextLooseBagsAvailable,
              damagedKatta: dmgRes.nextDamagedKatta,
              damagedBags: dmgRes.nextDamagedBags,
              purchasePricePaise: rate,
              sellingPricePaise: rate,
              lowStockThreshold: 10,
              isActive: true,
            })
            .returning();
          prodId = newProd.id;
          createdProductsByKey.set(key, newProd);
        }
      }

      const [pItem] = await tx
        .insert(purchaseItems)
        .values({
          purchaseId,
          productId: prodId,
          productName: productName || "Wheat Flour",
          bagWeightKg,
          quantity: qty,
          damagedUnit,
          damagedQuantity: damagedQty,
          ratePaise: rate,
          totalPaise: qty * rate,
        })
        .returning();
      insertedItems.push(pItem);
    }

    const itemsTotalPaise = insertedItems.reduce(
      (sum, it) => sum + it.totalPaise,
      0
    );
    const totalAmountPaise =
      insertedItems.length > 0
        ? itemsTotalPaise
        : Math.max(
            0,
            Math.round(
              Number(body.totalAmountPaise ?? existing.totalAmountPaise) || 0
            )
          );

    const paymentStatusInput = String(
      body.paymentStatus ?? existing.paymentStatus
    );
    let paidAmountPaise =
      body.paidAmountPaise !== undefined
        ? Math.max(0, Math.round(Number(body.paidAmountPaise) || 0))
        : oldLinkedPaidPaise;

    if (paymentStatusInput === "PAID") {
      paidAmountPaise = totalAmountPaise;
    } else if (paymentStatusInput === "UNPAID") {
      paidAmountPaise = 0;
    } else if (paidAmountPaise > totalAmountPaise) {
      paidAmountPaise = totalAmountPaise;
    }

    const paymentStatus =
      totalAmountPaise === 0
        ? paymentStatusInput
        : paidAmountPaise >= totalAmountPaise
          ? "PAID"
          : paidAmountPaise > 0
            ? "PARTIAL"
            : "UNPAID";

    const entryMode =
      invoiceImageUrl && insertedItems.length > 0
        ? "BOTH"
        : invoiceImageUrl
          ? "IMAGE"
          : "MANUAL";

    const [updatedPurchase] = await tx
      .update(purchases)
      .set({
        partyId: nextPartyId,
        supplierName: finalSupplierName,
        invoiceNumber,
        purchaseDate,
        entryMode,
        invoiceImageUrl,
        totalAmountPaise,
        paidAmountPaise,
        paymentStatus,
        notes,
      })
      .where(eq(purchases.id, purchaseId))
      .returning();

    // 5. Re-apply vendor balance & upfront payment for external supplier
    if (nextPartyId && !ownSupplier) {
      const [newVendor] = await tx
        .select()
        .from(parties)
        .where(eq(parties.id, nextPartyId));
      if (newVendor) {
        const unpaidDelta = totalAmountPaise - paidAmountPaise;
        await tx
          .update(parties)
          .set({
            currentBalancePaise: newVendor.currentBalancePaise + unpaidDelta,
            lastTransactionAt: purchaseDate,
            updatedAt: new Date(),
          })
          .where(eq(parties.id, nextPartyId));
      }

      if (paidAmountPaise > 0) {
        await tx.insert(payments).values({
          partyId: nextPartyId,
          direction: "OUT",
          amountPaise: paidAmountPaise,
          paymentMode: String(body.paymentMode || "BANK_TRANSFER"),
          paymentDate: purchaseDate,
          referenceType: "PURCHASE",
          referenceId: purchaseId,
          notes: `Payment on purchase ${updatedPurchase.invoiceNumber}`,
        });
      }
    }

    return { ...updatedPurchase, items: insertedItems };
  });
}
