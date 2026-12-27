import { NextRequest, NextResponse } from "next/server";
import { desc, inArray } from "drizzle-orm";
import { getDb, purchaseItems, purchases } from "@/db";
import { createPurchaseEntry } from "@/lib/purchase-create";

export async function GET() {
  try {
    const db = await getDb();
    const list = await db
      .select()
      .from(purchases)
      .orderBy(desc(purchases.purchaseDate), desc(purchases.id));

    const purchaseIds = list.map((p) => p.id);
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
      purchases: list.map((p) => ({
        ...p,
        items: itemsByPurchase.get(p.id) || [],
      })),
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to load purchases" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const db = await getDb();
    const created = await createPurchaseEntry(db, body);
    return NextResponse.json({ purchase: created }, { status: 201 });
  } catch (error: any) {
    const message = error?.message || "Failed to record purchase";
    const isClientError =
      message.includes("Invalid") ||
      message.includes("required") ||
      message.includes("Please upload");
    return NextResponse.json(
      { error: message },
      { status: isClientError ? 400 : 500 }
    );
  }
}
