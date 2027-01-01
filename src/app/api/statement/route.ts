import { NextRequest, NextResponse } from "next/server";
import {
  getDb,
  parties,
  purchases,
  salesInvoices,
  expenses,
  payments,
} from "@/db";
import { desc, eq } from "drizzle-orm";
import {
  buildAccountStatement,
  resolveStatementRange,
} from "@/lib/statement";

export async function GET(req: NextRequest) {
  try {
    const url = req.nextUrl;
    const rangeOpts = resolveStatementRange({
      range: url.searchParams.get("range"),
      from: url.searchParams.get("from"),
      to: url.searchParams.get("to"),
    });

    const db = await getDb();
    const [allParties, allInvoices, allPurchases, allPayments, allExpenses] =
      await Promise.all([
        db
          .select({
            id: parties.id,
            name: parties.name,
            type: parties.type,
          })
          .from(parties)
          .where(eq(parties.isArchived, false)),
        db.select().from(salesInvoices).orderBy(desc(salesInvoices.invoiceDate)),
        db.select().from(purchases).orderBy(desc(purchases.purchaseDate)),
        db.select().from(payments).orderBy(desc(payments.paymentDate)),
        db.select().from(expenses).orderBy(desc(expenses.expenseDate)),
      ]);

    const result = buildAccountStatement(
      {
        parties: allParties,
        salesInvoices: allInvoices,
        purchases: allPurchases,
        payments: allPayments,
        expenses: allExpenses,
      },
      rangeOpts
    );

    return NextResponse.json(result);
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to load account statement" },
      { status: 500 }
    );
  }
}
