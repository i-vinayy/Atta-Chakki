import { and, eq, sql } from "drizzle-orm";
import {
  invoiceItems,
  parties,
  payments,
  products,
  salesInvoices,
} from "@/db/schema";

export interface InvoiceLineInput {
  productId?: number | null;
  productName?: string;
  brand?: string;
  bagWeightKg?: number;
  quantity: number;
  ratePaise: number;
}

export interface CreateSalesInvoiceInput {
  partyId?: number | null;
  customerName?: string;
  customerPhone?: string;
  customerAddress?: string;
  invoiceNumber?: string;
  invoiceDate?: Date | string;
  items?: InvoiceLineInput[];
  discountPaise?: number;
  includePreviousBalance?: boolean;
  paidAmountPaise?: number;
  paymentStatus?: string;
  paymentMode?: string;
  notes?: string;
}

/**
 * Generates a wholesale sales invoice for either an existing Small Shop
 * or a newly entered Small Shop (deduplicating case-insensitively), decrements
 * flour stock, and updates the shop's Small Shops Khata account & balance.
 */
export async function createSalesInvoiceEntry(
  db: any,
  body: CreateSalesInvoiceInput
) {
  const rawItems = Array.isArray(body.items) ? body.items : [];
  if (rawItems.length === 0) {
    throw new Error("Add at least one flour item to generate an invoice");
  }

  const invoiceDate = body.invoiceDate
    ? new Date(body.invoiceDate)
    : new Date();
  if (Number.isNaN(invoiceDate.getTime())) {
    throw new Error("Invalid invoice date");
  }

  return db.transaction(async (tx: any) => {
    let partyId: number | null = body.partyId ? Number(body.partyId) : null;
    let customerName = String(body.customerName || "").trim();
    let customerPhone = String(body.customerPhone || "").trim();
    const customerAddress = String(body.customerAddress || "").trim();
    let previousBalancePaise = 0;
    let currentPartyBalance = 0;

    if (partyId) {
      const [existingCustomer] = await tx
        .select()
        .from(parties)
        .where(eq(parties.id, partyId));
      if (!existingCustomer) {
        throw new Error("Selected shop/customer not found");
      }
      if (existingCustomer.type !== "CUSTOMER") {
        throw new Error("Selected shop must be a Small Shop customer account");
      }
      customerName = existingCustomer.name;
      customerPhone = existingCustomer.phone;
      currentPartyBalance = existingCustomer.currentBalancePaise;
      previousBalancePaise = body.includePreviousBalance
        ? existingCustomer.currentBalancePaise
        : 0;
    } else if (customerName) {
      const [matchedCustomer] = await tx
        .select()
        .from(parties)
        .where(
          and(
            eq(parties.isArchived, false),
            eq(parties.type, "CUSTOMER"),
            sql`LOWER(TRIM(${parties.name})) = LOWER(${customerName})`
          )
        )
        .limit(1);

      if (matchedCustomer) {
        partyId = matchedCustomer.id;
        customerName = matchedCustomer.name;
        customerPhone = matchedCustomer.phone || customerPhone;
        currentPartyBalance = matchedCustomer.currentBalancePaise;

        if (
          (!matchedCustomer.phone && customerPhone) ||
          (!matchedCustomer.address && customerAddress)
        ) {
          await tx
            .update(parties)
            .set({
              phone: matchedCustomer.phone || customerPhone,
              address: matchedCustomer.address || customerAddress,
              updatedAt: new Date(),
            })
            .where(eq(parties.id, matchedCustomer.id));
        }
      } else {
        const [newCustomer] = await tx
          .insert(parties)
          .values({
            name: customerName,
            type: "CUSTOMER",
            phone: customerPhone,
            address: customerAddress,
            lastTransactionAt: invoiceDate,
          })
          .returning();
        partyId = newCustomer.id;
        customerName = newCustomer.name;
        customerPhone = newCustomer.phone;
        currentPartyBalance = newCustomer.currentBalancePaise;
      }
    }

    if (!customerName) {
      throw new Error("Customer / shop name is required");
    }

    let subtotalPaise = 0;
    const preparedItems: Array<{
      productId: number | null;
      productName: string;
      brand: string;
      bagWeightKg: number;
      quantity: number;
      ratePaise: number;
      totalPaise: number;
    }> = [];

    for (const item of rawItems) {
      const qty = Math.max(0, Math.round(Number(item.quantity) || 0));
      const rate = Math.max(0, Math.round(Number(item.ratePaise) || 0));
      if (qty <= 0) continue;

      let productName = String(item.productName || "").trim();
      let brand = String(item.brand || "").trim();
      let bagWeightKg = Number(item.bagWeightKg) || 50;
      const prodId = item.productId ? Number(item.productId) : null;

      if (prodId) {
        const [prod] = await tx
          .select()
          .from(products)
          .where(eq(products.id, prodId));
        if (prod) {
          productName = productName || prod.name;
          brand = brand || prod.brand;
          bagWeightKg = prod.bagWeightKg;
          const nextStock = Math.max(0, prod.currentStock - qty);
          await tx
            .update(products)
            .set({
              currentStock: nextStock,
              updatedAt: new Date(),
            })
            .where(eq(products.id, prod.id));
        }
      }

      const lineTotal = qty * rate;
      subtotalPaise += lineTotal;
      preparedItems.push({
        productId: prodId,
        productName: productName || "Wheat Flour",
        brand,
        bagWeightKg,
        quantity: qty,
        ratePaise: rate,
        totalPaise: lineTotal,
      });
    }

    if (preparedItems.length === 0) {
      throw new Error("Quantity must be greater than zero");
    }

    const discountPaise = Math.max(
      0,
      Math.round(Number(body.discountPaise) || 0)
    );
    const totalAmountPaise = Math.max(0, subtotalPaise - discountPaise);

    let paidAmountPaise = Math.max(
      0,
      Math.round(Number(body.paidAmountPaise) || 0)
    );
    if (body.paymentStatus === "PAID" && paidAmountPaise === 0) {
      paidAmountPaise = totalAmountPaise;
    }
    if (paidAmountPaise > totalAmountPaise) {
      paidAmountPaise = totalAmountPaise;
    }

    const paymentStatus =
      paidAmountPaise >= totalAmountPaise
        ? "PAID"
        : paidAmountPaise > 0
        ? "PARTIAL"
        : "UNPAID";

    const [{ maxId }] = await tx
      .select({ maxId: sql<number>`coalesce(max(${salesInvoices.id}), 0)` })
      .from(salesInvoices);
    const seq = Number(maxId) + 101;
    const invoiceNumber =
      String(body.invoiceNumber || "").trim() ||
      `INV-${invoiceDate.getFullYear()}-${seq}`;

    const [invoice] = await tx
      .insert(salesInvoices)
      .values({
        invoiceNumber,
        partyId,
        customerName,
        customerPhone,
        invoiceDate,
        subtotalPaise,
        discountPaise,
        previousBalancePaise,
        totalAmountPaise,
        paidAmountPaise,
        paymentStatus,
        notes: String(body.notes || "").trim(),
      })
      .returning();

    const insertedItems = await tx
      .insert(invoiceItems)
      .values(
        preparedItems.map((it) => ({
          invoiceId: invoice.id,
          ...it,
        }))
      )
      .returning();

    if (partyId) {
      const creditDelta = totalAmountPaise - paidAmountPaise;
      await tx
        .update(parties)
        .set({
          currentBalancePaise: currentPartyBalance + creditDelta,
          isArchived: false,
          lastTransactionAt: invoiceDate,
          updatedAt: new Date(),
        })
        .where(eq(parties.id, partyId));

      if (paidAmountPaise > 0) {
        await tx.insert(payments).values({
          partyId,
          direction: "IN",
          amountPaise: paidAmountPaise,
          paymentMode: String(body.paymentMode || "CASH"),
          paymentDate: invoiceDate,
          referenceType: "SALES_INVOICE",
          referenceId: invoice.id,
          notes: `Payment on ${invoice.invoiceNumber}`,
        });
      }
    }

    return { ...invoice, items: insertedItems };
  });
}

