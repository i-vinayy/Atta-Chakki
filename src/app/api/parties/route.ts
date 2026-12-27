import { NextRequest, NextResponse } from "next/server";
import { getDb, parties } from "@/db";
import { and, desc, eq, sql } from "drizzle-orm";
import { isOwnBusinessSupplier } from "@/lib/supplier";

export async function GET(req: NextRequest) {
  try {
    const type = req.nextUrl.searchParams.get("type");
    const db = await getDb();

    const conditions = [eq(parties.isArchived, false)];
    if (type === "CUSTOMER" || type === "VENDOR") {
      conditions.push(eq(parties.type, type));
    }

    const list = await db
      .select()
      .from(parties)
      .where(and(...conditions))
      .orderBy(
        sql`${parties.lastTransactionAt} DESC NULLS LAST`,
        desc(parties.id),
        parties.name
      );

    // Exclude own-business "Jain" suppliers from Flour Mills Payable lists
    const filtered = list.filter(
      (p) => !(p.type === "VENDOR" && isOwnBusinessSupplier(p.name))
    );

    return NextResponse.json({ parties: filtered });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to load parties" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const name = String(body.name || "").trim();
    const type = body.type === "VENDOR" ? "VENDOR" : "CUSTOMER";
    const phone = String(body.phone || "").trim();
    const address = String(body.address || "").trim();
    const gstin = String(body.gstin || "").trim();
    const notes = String(body.notes || "").trim();
    const openingBalancePaise = Math.round(Number(body.openingBalancePaise) || 0);

    if (!name) {
      return NextResponse.json(
        { error: "Shop / Party name is required" },
        { status: 400 }
      );
    }

    const db = await getDb();
    const [created] = await db
      .insert(parties)
      .values({
        name,
        type,
        phone,
        address,
        gstin,
        notes,
        openingBalancePaise,
        currentBalancePaise: openingBalancePaise,
        lastTransactionAt: openingBalancePaise !== 0 ? new Date() : null,
      })
      .returning();

    return NextResponse.json({ party: created }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to create party" },
      { status: 500 }
    );
  }
}

