import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, salesInvoices, invoiceItems, parties } from "@/db";
import { deleteSalesInvoiceEntry } from "@/lib/invoice-delete";

function parseInvoiceId(rawId: string): number | null {
  const num = Number(rawId);
  return Number.isInteger(num) && num > 0 ? num : null;
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const invoiceId = parseInvoiceId(id);
    if (!invoiceId) {
      return NextResponse.json({ error: "Invalid invoice ID" }, { status: 400 });
    }

    const db = await getDb();
    const [invoice] = await db
      .select()
      .from(salesInvoices)
      .where(eq(salesInvoices.id, invoiceId));

    if (!invoice) {
      return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
    }

    const items = await db
      .select()
      .from(invoiceItems)
      .where(eq(invoiceItems.invoiceId, invoiceId));

    const party = invoice.partyId
      ? (
          await db
            .select()
            .from(parties)
            .where(eq(parties.id, invoice.partyId))
        )[0] || null
      : null;

    return NextResponse.json({
      invoice: { ...invoice, items },
      party,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to load invoice" },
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
    const invoiceId = parseInvoiceId(id);
    if (!invoiceId) {
      return NextResponse.json({ error: "Invalid invoice ID" }, { status: 400 });
    }

    const db = await getDb();
    const deleted = await deleteSalesInvoiceEntry(db, invoiceId);
    if (!deleted) {
      return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
    }

    return NextResponse.json({ ok: true, deleted });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to delete invoice" },
      { status: 500 }
    );
  }
}
