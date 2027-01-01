import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, purchases, purchaseItems } from "@/db";
import { deletePurchaseEntry } from "@/lib/purchase-delete";
import { updatePurchaseEntry } from "@/lib/purchase-update";

function parsePurchaseId(rawId: string): number | null {
  const num = Number(rawId);
  return Number.isInteger(num) && num > 0 ? num : null;
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const purchaseId = parsePurchaseId(id);
    if (!purchaseId) {
      return NextResponse.json(
        { error: "Invalid purchase ID" },
        { status: 400 }
      );
    }

    const db = await getDb();
    const [purchase] = await db
      .select()
      .from(purchases)
      .where(eq(purchases.id, purchaseId));

    if (!purchase) {
      return NextResponse.json(
        { error: "Purchase entry not found" },
        { status: 404 }
      );
    }

    const items = await db
      .select()
      .from(purchaseItems)
      .where(eq(purchaseItems.purchaseId, purchaseId));

    return NextResponse.json({
      purchase: { ...purchase, items },
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to load purchase" },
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
    const purchaseId = parsePurchaseId(id);
    if (!purchaseId) {
      return NextResponse.json(
        { error: "Invalid purchase ID" },
        { status: 400 }
      );
    }

    const body = await req.json();
    const db = await getDb();
    const updated = await updatePurchaseEntry(db, purchaseId, body);
    if (!updated) {
      return NextResponse.json(
        { error: "Purchase entry not found" },
        { status: 404 }
      );
    }

    return NextResponse.json({ purchase: updated });
  } catch (error: any) {
    const message = error?.message || "Failed to update purchase entry";
    const isClientError =
      message.includes("Invalid") ||
      message.includes("required") ||
      message.includes("at least one");
    return NextResponse.json(
      { error: message },
      { status: isClientError ? 400 : 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const purchaseId = parsePurchaseId(id);
    if (!purchaseId) {
      return NextResponse.json(
        { error: "Invalid purchase ID" },
        { status: 400 }
      );
    }

    const db = await getDb();
    const deleted = await deletePurchaseEntry(db, purchaseId);
    if (!deleted) {
      return NextResponse.json(
        { error: "Purchase entry not found" },
        { status: 404 }
      );
    }

    return NextResponse.json({ ok: true, deleted });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to delete purchase entry" },
      { status: 500 }
    );
  }
}


