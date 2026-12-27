import { NextRequest, NextResponse } from "next/server";
import { desc, inArray } from "drizzle-orm";
import { getDb, invoiceItems, salesInvoices } from "@/db";
import { createSalesInvoiceEntry } from "@/lib/invoice-create";

export async function GET() {
  try {
    const db = await getDb();
    const list = await db
      .select()
      .from(salesInvoices)
      .orderBy(desc(salesInvoices.invoiceDate), desc(salesInvoices.id));

    const ids = list.map((inv) => inv.id);
    const items =
      ids.length > 0
        ? await db
            .select()
            .from(invoiceItems)
            .where(inArray(invoiceItems.invoiceId, ids))
        : [];

    const byInvoice = new Map<number, typeof items>();
    for (const item of items) {
      const group = byInvoice.get(item.invoiceId) || [];
      group.push(item);
      byInvoice.set(item.invoiceId, group);
    }

    return NextResponse.json({
      invoices: list.map((inv) => ({
        ...inv,
        items: byInvoice.get(inv.id) || [],
      })),
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to load invoices" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const db = await getDb();
    const created = await createSalesInvoiceEntry(db, body);
    return NextResponse.json({ invoice: created }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to generate invoice" },
      { status: 400 }
    );
  }
}
