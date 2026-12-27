import { NextRequest, NextResponse } from "next/server";
import {
  getDb,
  invoiceItems,
  salesInvoices,
  purchaseItems,
  purchases,
  payments,
  expenses,
  parties,
  products,
} from "@/db";

export async function DELETE(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);
    if (!body || body.confirm !== "DELETE") {
      return NextResponse.json(
        { error: "Confirmation keyword 'DELETE' is required" },
        { status: 400 }
      );
    }

    const db = await getDb();
    await db.transaction(async (tx) => {
      await tx.delete(invoiceItems);
      await tx.delete(salesInvoices);
      await tx.delete(purchaseItems);
      await tx.delete(purchases);
      await tx.delete(payments);
      await tx.delete(expenses);
      await tx.delete(parties);
      await tx.delete(products);
    });

    return NextResponse.json({
      ok: true,
      message: "All shop data has been deleted",
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to delete shop data" },
      { status: 500 }
    );
  }
}

