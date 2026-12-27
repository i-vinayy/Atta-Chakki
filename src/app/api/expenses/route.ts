import { NextRequest, NextResponse } from "next/server";
import { getDb, expenses } from "@/db";
import { desc } from "drizzle-orm";

export async function GET() {
  try {
    const db = await getDb();
    const list = await db
      .select()
      .from(expenses)
      .orderBy(desc(expenses.expenseDate), desc(expenses.id));
    return NextResponse.json({ expenses: list });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to load expenses" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const title = String(body.title || "").trim();
    const category = String(body.category || "OTHER").trim();
    const amountPaise = Math.round(Number(body.amountPaise) || 0);
    const paymentMode = String(body.paymentMode || "CASH").trim();
    const expenseDate = body.expenseDate
      ? new Date(body.expenseDate)
      : new Date();
    const notes = String(body.notes || "").trim();

    if (!title) {
      return NextResponse.json(
        { error: "Expense title is required" },
        { status: 400 }
      );
    }
    if (amountPaise <= 0) {
      return NextResponse.json(
        { error: "Amount must be greater than zero" },
        { status: 400 }
      );
    }

    const db = await getDb();
    const [created] = await db
      .insert(expenses)
      .values({
        title,
        category,
        amountPaise,
        paymentMode,
        expenseDate,
        notes,
      })
      .returning();

    return NextResponse.json({ expense: created }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to add expense" },
      { status: 500 }
    );
  }
}

