import { and, eq, sql } from "drizzle-orm";
import { parties, payments, products, purchaseItems, purchases } from "@/db/schema";
import { isOwnBusinessSupplier } from "./supplier";

export interface PurchaseLineInput {
  productId?: number | null;
  productName?: string;
  brand?: string;
  bagWeightKg?: number;
  quantity: number;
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
 * Records an incoming flour stock purchase.
 * If the supplier name relates to "Jain" (our own chakki/enterprise), stock is
 * added without creating or crediting a Flour Mills Payable vendor in Khata.
 * Any external supplier adds the unpaid bill amount to Flour Mills Payables.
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

  const entryMode =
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

    const totalAmountPaise =
      rawItems.length > 0 && body.totalAmountPaise === undefined
        ? itemsTotalPaise
        : Math.max(
            0,
            Math.round(Number(body.totalAmountPaise ?? itemsTotalPaise) || 0)
          );

    const paymentStatusInput = String(body.paymentStatus || "UNPAID");
    let paidAmountPaise = Math.max(
      0,
      Math.round(Number(body.paidAmountPaise) || 0)
    );

    if (paymentStatusInput === "PAID" && paidAmountPaise === 0) {
      paidAmountPaise = totalAmountPaise;
    }
    if (paidAmountPaise > totalAmountPaise) {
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

    const [purchase] = await tx
      .insert(purchases)
      .values({
        partyId,
        supplierName,
        invoiceNumber:
          invoiceNumber || `PUR-${Date.now().toString().slice(-6)}`,
        purchaseDate,
        entryMode,
        invoiceImageUrl,
        totalAmountPaise,
        paidAmountPaise,
        paymentStatus,
        notes,
      })
      .returning();

    const insertedItems = [];
    const createdProductsByKey = new Map<
      string,
      typeof products.$inferSelect
    >();

    for (const item of rawItems) {
      const qty = Math.max(0, Math.round(Number(item.quantity) || 0));
      const rate = Math.max(0, Math.round(Number(item.ratePaise) || 0));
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
          await tx
            .update(products)
            .set({
              currentStock: prod.currentStock + qty,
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
          await tx
            .update(products)
            .set({
              currentStock: matchedProd.currentStock + qty,
              purchasePricePaise: rate > 0 ? rate : matchedProd.purchasePricePaise,
              updatedAt: new Date(),
            })
            .where(eq(products.id, matchedProd.id));
        } else {
          const [newProd] = await tx
            .insert(products)
            .values({
              name: productName,
              brand,
              bagWeightKg,
              unitLabel: `${bagWeightKg}kg Bag`,
              currentStock: qty,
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
          purchaseId: purchase.id,
          productId: prodId,
          productName: productName || "Wheat Flour",
          bagWeightKg,
          quantity: qty,
          ratePaise: rate,
          totalPaise: qty * rate,
        })
        .returning();
      insertedItems.push(pItem);
    }

    // Update external vendor balance & log upfront payment if paid
    if (partyId && !ownSupplier) {
      const unpaidDelta = totalAmountPaise - paidAmountPaise;
      await tx
        .update(parties)
        .set({
          currentBalancePaise: currentPartyBalance + unpaidDelta,
          lastTransactionAt: purchaseDate,
          updatedAt: new Date(),
        })
        .where(eq(parties.id, partyId));

      if (paidAmountPaise > 0) {
        await tx.insert(payments).values({
          partyId,
          direction: "OUT",
          amountPaise: paidAmountPaise,
          paymentMode: String(body.paymentMode || "BANK_TRANSFER"),
          paymentDate: purchaseDate,
          referenceType: "PURCHASE",
          referenceId: purchase.id,
          notes: `Payment on purchase ${purchase.invoiceNumber}`,
        });
      }
    }

    return { ...purchase, items: insertedItems };
  });
}

