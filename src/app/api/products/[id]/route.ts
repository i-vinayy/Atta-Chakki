import { NextRequest, NextResponse } from "next/server";
import { getDb, products } from "@/db";
import { eq } from "drizzle-orm";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const productId = Number(id);
    if (!Number.isInteger(productId) || productId <= 0) {
      return NextResponse.json({ error: "Invalid product ID" }, { status: 400 });
    }

    const body = await req.json();
    const updates: Record<string, any> = { updatedAt: new Date() };

    if (body.name !== undefined) updates.name = String(body.name).trim();
    if (body.brand !== undefined) updates.brand = String(body.brand).trim();
    if (body.bagWeightKg !== undefined)
      updates.bagWeightKg = Number(body.bagWeightKg) || 50;
    if (body.unitLabel !== undefined)
      updates.unitLabel = String(body.unitLabel).trim();
    if (body.currentStock !== undefined)
      updates.currentStock = Math.max(0, Math.round(Number(body.currentStock)));
    if (body.totalStock !== undefined)
      updates.totalStock = Math.max(0, Math.round(Number(body.totalStock)));
    if (body.looseBagsSold !== undefined)
      updates.looseBagsSold = Math.max(0, Math.round(Number(body.looseBagsSold)));
    if (body.purchasePricePaise !== undefined)
      updates.purchasePricePaise = Math.max(
        0,
        Math.round(Number(body.purchasePricePaise))
      );
    if (body.sellingPricePaise !== undefined)
      updates.sellingPricePaise = Math.max(
        0,
        Math.round(Number(body.sellingPricePaise))
      );
    if (body.lowStockThreshold !== undefined)
      updates.lowStockThreshold = Math.max(
        0,
        Math.round(Number(body.lowStockThreshold))
      );
    if (body.isActive !== undefined) updates.isActive = Boolean(body.isActive);

    const db = await getDb();
    if (updates.currentStock !== undefined && updates.totalStock === undefined) {
      const [existing] = await db
        .select()
        .from(products)
        .where(eq(products.id, productId));
      if (existing && updates.currentStock > (existing.totalStock || 0)) {
        updates.totalStock = updates.currentStock;
      }
    }
    const [updated] = await db
      .update(products)
      .set(updates)
      .where(eq(products.id, productId))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "Product not found" }, { status: 404 });
    }

    return NextResponse.json({ product: updated });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to update product" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const productId = Number(id);
    if (!Number.isInteger(productId) || productId <= 0) {
      return NextResponse.json({ error: "Invalid product ID" }, { status: 400 });
    }

    const db = await getDb();
    const [updated] = await db
      .update(products)
      .set({ isActive: false, updatedAt: new Date() })
      .where(eq(products.id, productId))
      .returning();

    if (!updated) {
      return NextResponse.json({ error: "Product not found" }, { status: 404 });
    }

    return NextResponse.json({ ok: true });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to delete product" },
      { status: 500 }
    );
  }
}

