import { NextRequest, NextResponse } from "next/server";
import { getDb, expenses } from "@/db";
import { eq } from "drizzle-orm";

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const expenseId = Number(id);
    if (!Number.isInteger(expenseId) || expenseId <= 0) {
      return NextResponse.json({ error: "Invalid expense ID" }, { status: 400 });
    }

    const db = await getDb();
    await db.delete(expenses).where(eq(expenses.id, expenseId));
    return NextResponse.json({ ok: true });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to delete expense" },
      { status: 500 }
    );
  }
}

