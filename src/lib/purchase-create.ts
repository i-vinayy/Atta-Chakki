import { and, desc, eq, sql } from "drizzle-orm";
import { parties, payments, products, purchaseItems, purchases } from "@/db/schema";
import { isOwnBusinessSupplier } from "./supplier";
import { applyDamagedStock } from "./units";

export interface PurchaseLineInput {
  productId?: number | null;
  productName?: string;
  brand?: string;
  bagWeightKg?: number;
  initialStock?: number;
  quantity: number;
  damagedUnit?: "KATTA" | "BAG";
  damagedQuantity?: number;
  ratePaise: number;
}

export interface CreatePurchaseInput {
  partyId?: number | null;
  supplierName?: string;
  newVendorName?: string;
  newVendorPhone?: string;
  newVendorAddress?: string;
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
 * Records an incoming flour stock purchase (in katta).
 * - If a purchase entry already exists for the same mill/supplier name
 *   (case-insensitive, trimmed), the new items & totals are merged/added into
 *   that existing purchase entry instead of creating a duplicate entry.
 * - If the supplier name relates to "Jain" (our own chakki/enterprise), stock is
 *   added without creating or crediting a Flour Mills Payable vendor in Khata.
 * - Both `currentStock` and `totalStock` are incremented when adding stock.
 */
export async function createPurchaseEntry(db: any, body: CreatePurchaseInput) {
  const invoiceImageUrl = body.invoiceImageUrl
    ? String(body.invoiceImageUrl).trim() || null
    : null;
  const invoiceNumber = String(body.invoiceNumber || "").trim();
  const purchaseDate = body.purchaseDate
    ? new Date(body.purchaseDate)
    : new Date();
  if (Number.isNaN(purchaseDate.getTime())) {
    throw new Error("Invalid purchase date");
  }
  const notes = String(body.notes || "").trim();

  let partyId: number | null = body.partyId ? Number(body.partyId) : null;
  let supplierName = String(
    body.newVendorName || body.supplierName || ""
  ).trim();

  const rawItemsInput = Array.isArray(body.items) ? body.items : [];
  const rawItems = rawItemsInput.filter((item) => {
    const qty = Math.round(Number(item.quantity) || 0);
    const hasProduct =
      Boolean(item.productId) || Boolean(String(item.productName || "").trim());
    return qty > 0 && hasProduct;
  });

  if (!invoiceImageUrl && rawItems.length === 0) {
    throw new Error(
      "Please upload a mill bill photo or add at least one flour item"
    );
  }

  const incomingEntryMode =
    invoiceImageUrl && rawItems.length > 0
      ? "BOTH"
      : invoiceImageUrl
        ? "IMAGE"
        : "MANUAL";

  if (!partyId && !supplierName) {
    throw new Error("Mill / Supplier name is required");
  }

  return db.transaction(async (tx: any) => {
    if (partyId) {
      const [existingVendor] = await tx
        .select()
        .from(parties)
        .where(eq(parties.id, partyId));
      if (existingVendor) {
        supplierName = existingVendor.name;
      } else {
        partyId = null;
      }
    }

    const ownSupplier = isOwnBusinessSupplier(supplierName);
    let currentPartyBalance = 0;

    if (ownSupplier) {
      // Self-milled / own Jain stock never adds to Flour Mills Payables in Khata
      partyId = null;
    } else if (partyId) {
      const [vendor] = await tx
        .select()
        .from(parties)
        .where(eq(parties.id, partyId));
      if (vendor) {
        currentPartyBalance = vendor.currentBalancePaise;
      }
    } else if (supplierName) {
      const [matchedVendor] = await tx
        .select()
        .from(parties)
        .where(
          and(
            eq(parties.isArchived, false),
            eq(parties.type, "VENDOR"),
            sql`LOWER(TRIM(${parties.name})) = LOWER(${supplierName})`
          )
        )
        .limit(1);

      if (matchedVendor) {
        partyId = matchedVendor.id;
        supplierName = matchedVendor.name;
        currentPartyBalance = matchedVendor.currentBalancePaise;
      } else {
        const [newVendor] = await tx
          .insert(parties)
          .values({
            name: supplierName,
            type: "VENDOR",
            phone: String(body.newVendorPhone || "").trim(),
            address: String(body.newVendorAddress || "").trim(),
            lastTransactionAt: purchaseDate,
          })
          .returning();
        partyId = newVendor.id;
        supplierName = newVendor.name;
        currentPartyBalance = newVendor.currentBalancePaise;
      }
    }

    const itemsTotalPaise = rawItems.reduce(
      (sum, item) =>
        sum +
        Math.max(0, Math.round(Number(item.quantity) || 0)) *
          Math.max(0, Math.round(Number(item.ratePaise) || 0)),
      0
    );

    const addedTotalPaise =
      rawItems.length > 0 && body.totalAmountPaise === undefined
        ? itemsTotalPaise
        : Math.max(
            0,
            Math.round(Number(body.totalAmountPaise ?? itemsTotalPaise) || 0)
          );

    const paymentStatusInput = String(body.paymentStatus || "UNPAID");
    let addedPaidPaise = Math.max(
      0,
      Math.round(Number(body.paidAmountPaise) || 0)
    );

    if (paymentStatusInput === "PAID" && addedPaidPaise === 0) {
      addedPaidPaise = addedTotalPaise;
    }
    if (addedPaidPaise > addedTotalPaise) {
      addedPaidPaise = addedTotalPaise;
    }

    // Check if an entry already exists for the same mill/supplier name
    const [existingPurchase] = await tx
      .select()
      .from(purchases)
      .where(sql`LOWER(TRIM(${purchases.supplierName})) = LOWER(${supplierName})`)
      .orderBy(desc(purchases.purchaseDate), desc(purchases.id))
      .limit(1);

    let purchase: typeof purchases.$inferSelect;
    let merged = false;

    if (existingPurchase) {
      merged = true;
      const nextTotalPaise = existingPurchase.totalAmountPaise + addedTotalPaise;
      const nextPaidPaise = Math.min(
        nextTotalPaise,
        existingPurchase.paidAmountPaise + addedPaidPaise
      );
      const nextPaymentStatus =
        nextTotalPaise === 0
          ? paymentStatusInput
          : nextPaidPaise >= nextTotalPaise
            ? "PAID"
            : nextPaidPaise > 0
              ? "PARTIAL"
              : "UNPAID";

      const mergedInvoiceNumber = (() => {
        const cur = String(existingPurchase.invoiceNumber || "").trim();
        if (!invoiceNumber) return cur;
        if (!cur) return invoiceNumber;
        const parts = cur.split(",").map((s) => s.trim().toLowerCase());
        if (parts.includes(invoiceNumber.toLowerCase())) return cur;
        return `${cur}, ${invoiceNumber}`;
      })();

      const mergedNotes = (() => {
        const cur = String(existingPurchase.notes || "").trim();
        if (!notes) return cur;
        if (!cur) return notes;
        if (cur === notes) return cur;
        return `${cur} | ${notes}`;
      })();

      const existingDate = new Date(existingPurchase.purchaseDate);
      const nextDate = purchaseDate > existingDate ? purchaseDate : existingDate;
      const nextImageUrl = invoiceImageUrl || existingPurchase.invoiceImageUrl;
      const nextEntryMode =
        nextImageUrl &&
        (rawItems.length > 0 || existingPurchase.entryMode !== "IMAGE")
          ? "BOTH"
          : nextImageUrl
            ? "IMAGE"
            : existingPurchase.entryMode || incomingEntryMode;

      const [updated] = await tx
        .update(purchases)
        .set({
          partyId: existingPurchase.partyId ?? partyId,
          invoiceNumber: mergedInvoiceNumber,
          purchaseDate: nextDate,
          entryMode: nextEntryMode,
          invoiceImageUrl: nextImageUrl,
          totalAmountPaise: nextTotalPaise,
          paidAmountPaise: nextPaidPaise,
          paymentStatus: nextPaymentStatus,
          notes: mergedNotes,
        })
        .where(eq(purchases.id, existingPurchase.id))
        .returning();
      purchase = updated;
    } else {
      const paymentStatus =
        addedTotalPaise === 0
          ? paymentStatusInput
          : addedPaidPaise >= addedTotalPaise
            ? "PAID"
            : addedPaidPaise > 0
              ? "PARTIAL"
              : "UNPAID";

      const [created] = await tx
        .insert(purchases)
        .values({
          partyId,
          supplierName,
          invoiceNumber:
            invoiceNumber || `PUR-${Date.now().toString().slice(-6)}`,
          purchaseDate,
          entryMode: incomingEntryMode,
          invoiceImageUrl,
          totalAmountPaise: addedTotalPaise,
          paidAmountPaise: addedPaidPaise,
          paymentStatus,
          notes,
        })
        .returning();
      purchase = created;
    }

    const existingPurchaseItems = merged
      ? await tx
          .select()
          .from(purchaseItems)
          .where(eq(purchaseItems.purchaseId, purchase.id))
      : [];

    const createdProductsByKey = new Map<
      string,
      typeof products.$inferSelect
    >();

    for (const item of rawItems) {
      const qty = Math.max(0, Math.round(Number(item.quantity) || 0));
      const rate = Math.max(0, Math.round(Number(item.ratePaise) || 0));
      const initialStock = Math.max(0, Math.round(Number(item.initialStock) || 0));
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
          const startingStock = initialStock + qty;
          const dmgRes = applyDamagedStock({
            currentStockKatta: startingStock,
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
              totalStock: startingStock,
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

      // Merge matching item row (same product, same rate, compatible damaged unit)
      const matchingRow = merged
        ? existingPurchaseItems.find((row: typeof purchaseItems.$inferSelect) => {
            const sameProd =
              ((prodId && row.productId === prodId) ||
                row.productName.trim().toLowerCase() ===
                  (productName || "Wheat Flour").toLowerCase()) &&
              row.bagWeightKg === bagWeightKg &&
              row.ratePaise === rate;
            if (!sameProd) return false;
            const rowDmgQty = row.damagedQuantity || 0;
            if (rowDmgQty === 0 || damagedQty === 0) return true;
            return (
              String(row.damagedUnit || "KATTA").toUpperCase() === damagedUnit
            );
          })
        : undefined;

      if (matchingRow) {
        const nextQty = matchingRow.quantity + qty;
        const nextLineTotal = matchingRow.totalPaise + qty * rate;
        const nextDmgQty = (matchingRow.damagedQuantity || 0) + damagedQty;
        const nextDmgUnit =
          damagedQty > 0
            ? damagedUnit
            : String(matchingRow.damagedUnit || "KATTA").toUpperCase() === "BAG"
              ? "BAG"
              : "KATTA";
        const [updatedRow] = await tx
          .update(purchaseItems)
          .set({
            quantity: nextQty,
            totalPaise: nextLineTotal,
            damagedUnit: nextDmgUnit,
            damagedQuantity: nextDmgQty,
          })
          .where(eq(purchaseItems.id, matchingRow.id))
          .returning();
        const idx = existingPurchaseItems.findIndex(
          (r: typeof purchaseItems.$inferSelect) => r.id === matchingRow.id
        );
        if (idx >= 0) existingPurchaseItems[idx] = updatedRow;
      } else {
        const [pItem] = await tx
          .insert(purchaseItems)
          .values({
            purchaseId: purchase.id,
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
        existingPurchaseItems.push(pItem);
      }
    }

    // Update external vendor balance & log upfront payment if paid
    if (partyId && !ownSupplier) {
      const unpaidDelta = addedTotalPaise - addedPaidPaise;
      await tx
        .update(parties)
        .set({
          currentBalancePaise: currentPartyBalance + unpaidDelta,
          lastTransactionAt: purchaseDate,
          updatedAt: new Date(),
        })
        .where(eq(parties.id, partyId));

      if (addedPaidPaise > 0) {
        await tx.insert(payments).values({
          partyId,
          direction: "OUT",
          amountPaise: addedPaidPaise,
          paymentMode: String(body.paymentMode || "BANK_TRANSFER"),
          paymentDate: purchaseDate,
          referenceType: "PURCHASE",
          referenceId: purchase.id,
          notes: `Payment on purchase ${invoiceNumber || purchase.invoiceNumber}`,
        });
      }
    }

    const finalItems = await tx
      .select()
      .from(purchaseItems)
      .where(eq(purchaseItems.purchaseId, purchase.id));

    return { ...purchase, items: finalItems, merged };
  });
}
