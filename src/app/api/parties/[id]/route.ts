import { NextRequest, NextResponse } from "next/server";
import {
  getDb,
  parties,
  salesInvoices,
  purchases,
  purchaseItems,
  payments,
} from "@/db";
import { desc, eq, inArray } from "drizzle-orm";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const partyId = Number(id);
    if (!Number.isInteger(partyId) || partyId <= 0) {
      return NextResponse.json({ error: "Invalid party ID" }, { status: 400 });
    }

    const db = await getDb();
    const [party] = await db
      .select()
      .from(parties)
      .where(eq(parties.id, partyId));

    if (!party) {
      return NextResponse.json({ error: "Party not found" }, { status: 404 });
    }

    const [partyInvoices, partyPurchases, partyPayments] = await Promise.all([
      party.type === "CUSTOMER"
        ? db
            .select()
            .from(salesInvoices)
            .where(eq(salesInvoices.partyId, partyId))
            .orderBy(desc(salesInvoices.invoiceDate))
        : Promise.resolve([]),
      party.type === "VENDOR"
        ? db
            .select()
            .from(purchases)
            .where(eq(purchases.partyId, partyId))
            .orderBy(desc(purchases.purchaseDate), desc(purchases.id))
        : Promise.resolve([]),
      db
        .select()
        .from(payments)
        .where(eq(payments.partyId, partyId))
        .orderBy(desc(payments.paymentDate), desc(payments.id)),
    ]);

    const purchaseIds = partyPurchases.map((p) => p.id);
    const items =
      purchaseIds.length > 0
        ? await db
            .select()
            .from(purchaseItems)
            .where(inArray(purchaseItems.purchaseId, purchaseIds))
        : [];

    const itemsByPurchase = new Map<number, typeof items>();
    for (const item of items) {
      const group = itemsByPurchase.get(item.purchaseId) || [];
      group.push(item);
      itemsByPurchase.set(item.purchaseId, group);
    }

    return NextResponse.json({
      party,
      invoices: partyInvoices,
      purchases: partyPurchases.map((p) => ({
        ...p,
        items: itemsByPurchase.get(p.id) || [],
      })),
      payments: partyPayments,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to load party ledger" },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const partyId = Number(id);
    if (!Number.isInteger(partyId) || partyId <= 0) {
      return NextResponse.json({ error: "Invalid party ID" }, { status: 400 });
    }

    const body = await req.json();
    const updates: Record<string, any> = { updatedAt: new Date() };
    if (body.name !== undefined) updates.name = String(body.name).trim();
    if (body.phone !== undefined) updates.phone = String(body.phone).trim();
    if (body.address !== undefined) updates.address = String(body.address).trim();
    if (body.gstin !== undefined) updates.gstin = String(body.gstin).trim();
    if (body.notes !== undefined) updates.notes = String(body.notes).trim();

    const db = await getDb();
    const [updated] = await db
      .update(parties)
      .set(updates)
      .where(eq(parties.id, partyId))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "Party not found" }, { status: 404 });
    }

    return NextResponse.json({ party: updated });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to update party" },
      { status: 500 }
    );
  }
}

