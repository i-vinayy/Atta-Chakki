import { NextRequest, NextResponse } from "next/server";
import { getDb, products } from "@/db";
import { eq } from "drizzle-orm";

export async function GET() {
  try {
    const db = await getDb();
    const list = await db
      .select()
      .from(products)
      .where(eq(products.isActive, true))
      .orderBy(products.name);
    return NextResponse.json({ products: list });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to load products" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const name = String(body.name || "").trim();
    const brand = String(body.brand || "Mill Fresh").trim();
    const bagWeightKg = Number(body.bagWeightKg) || 50;
    const unitLabel =
      String(body.unitLabel || "").trim() || `${bagWeightKg}kg Bag`;
    const currentStock = Math.max(0, Math.round(Number(body.currentStock) || 0));
    const totalStock = Math.max(
      currentStock,
      Math.round(Number(body.totalStock ?? currentStock) || 0)
    );
    const purchasePricePaise = Math.max(
      0,
      Math.round(Number(body.purchasePricePaise) || 0)
    );
    const sellingPricePaise = Math.max(
      0,
      Math.round(Number(body.sellingPricePaise) || 0)
    );
    const lowStockThreshold = Math.max(
      0,
      Math.round(Number(body.lowStockThreshold) || 10)
    );

    if (!name) {
      return NextResponse.json(
        { error: "Flour variety name is required" },
        { status: 400 }
      );
    }

    const db = await getDb();
    const [created] = await db
      .insert(products)
      .values({
        name,
        brand,
        bagWeightKg,
        unitLabel,
        currentStock,
        totalStock,
        looseBagsSold: 0,
        purchasePricePaise,
        sellingPricePaise,
        lowStockThreshold,
      })
      .returning();

    return NextResponse.json({ product: created }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to create product" },
      { status: 500 }
    );
  }
}

