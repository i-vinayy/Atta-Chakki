import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, shopProfile } from "@/db";
import { BUSINESS_INFO } from "@/lib/whatsapp";

async function ensureShopProfile() {
  const db = await getDb();
  const rows = await db.select().from(shopProfile).limit(1);
  if (rows.length > 0) return { db, row: rows[0] };

  const [created] = await db
    .insert(shopProfile)
    .values({
      name: BUSINESS_INFO.name,
      address: BUSINESS_INFO.address,
      phone: BUSINESS_INFO.phone,
    })
    .returning();
  return { db, row: created };
}

export async function GET() {
  try {
    const { row } = await ensureShopProfile();
    return NextResponse.json({ shopProfile: row });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to load shop profile" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const name = String(body.name ?? "").trim();
    const address = String(body.address ?? "").trim();
    const phone = String(body.phone ?? "").trim();

    if (!name) {
      return NextResponse.json(
        { error: "Shop name is required" },
        { status: 400 }
      );
    }

    const { db, row } = await ensureShopProfile();
    const [updated] = await db
      .update(shopProfile)
      .set({
        name,
        address,
        phone,
        updatedAt: new Date(),
      })
      .where(eq(shopProfile.id, row.id))
      .returning();

    return NextResponse.json({ shopProfile: updated });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to update shop profile" },
      { status: 500 }
    );
  }
}

