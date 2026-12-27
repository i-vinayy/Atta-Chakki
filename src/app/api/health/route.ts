import { NextResponse } from "next/server";
import { getDb, products } from "@/db";
import { count } from "drizzle-orm";

export async function GET() {
  try {
    const db = await getDb();
    const [{ value }] = await db.select({ value: count() }).from(products);
    return NextResponse.json({
      ok: true,
      mode: process.env.DATABASE_URL ? "postgres" : "pglite-dev",
      productCount: value,
    });
  } catch (error: any) {
    return NextResponse.json(
      { ok: false, error: error?.message || "Health check failed" },
      { status: 500 }
    );
  }
}

