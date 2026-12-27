import { NextRequest, NextResponse } from "next/server";
import {
  getDb,
  payments,
  parties,
  salesInvoices,
  purchases,
} from "@/db";
import { and, asc, desc, eq, ne, sql } from "drizzle-orm";

export async function GET() {
  try {
    const db = await getDb();
    const list = await db
      .select()
      .from(payments)
      .orderBy(desc(payments.paymentDate), desc(payments.id))
      .limit(100);
    return NextResponse.json({ payments: list });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to load payments" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const rawPartyId = body.partyId ? Number(body.partyId) : null;
    const partyName = String(body.partyName || "").trim();
    const amountPaise = Math.round(Number(body.amountPaise) || 0);
    const paymentMode = String(body.paymentMode || "CASH");
    const notes = String(body.notes || "").trim();
    const paymentDate = body.paymentDate
      ? new Date(body.paymentDate)
      : new Date();
    const requestedDirection =
      body.direction === "OUT" ? "OUT" : body.direction === "IN" ? "IN" : null;

    if ((!rawPartyId || !Number.isInteger(rawPartyId) || rawPartyId <= 0) && !partyName) {
      return NextResponse.json(
        { error: "Please enter a name or select an existing party" },
        { status: 400 }
      );
    }
    if (Number.isNaN(paymentDate.getTime())) {
      return NextResponse.json(
        { error: "Invalid payment date" },
        { status: 400 }
      );
    }
    if (amountPaise <= 0) {
      return NextResponse.json(
        { error: "Payment amount must be greater than zero" },
        { status: 400 }
      );
    }

    const db = await getDb();

    const result = await db.transaction(async (tx) => {
      let party: typeof parties.$inferSelect | undefined;

      if (rawPartyId && Number.isInteger(rawPartyId) && rawPartyId > 0) {
        const [existingById] = await tx
          .select()
          .from(parties)
          .where(eq(parties.id, rawPartyId));
        if (!existingById) {
          throw new Error("Party not found");
        }
        party = existingById;
      } else {
        const targetType = requestedDirection === "OUT" ? "VENDOR" : "CUSTOMER";
        const [existingByName] = await tx
          .select()
          .from(parties)
          .where(
            and(
              eq(parties.isArchived, false),
              eq(parties.type, targetType),
              sql`LOWER(TRIM(${parties.name})) = LOWER(${partyName})`
            )
          )
          .limit(1);

        if (existingByName) {
          party = existingByName;
        } else {
          const [createdParty] = await tx
            .insert(parties)
            .values({
              name: partyName,
              type: targetType,
              openingBalancePaise: 0,
              currentBalancePaise: 0,
              lastTransactionAt: paymentDate,
            })
            .returning();
          party = createdParty;
        }
      }

      const resolvedPartyId = party.id;
      const direction =
        requestedDirection ?? (party.type === "VENDOR" ? "OUT" : "IN");

      const [payment] = await tx
        .insert(payments)
        .values({
          partyId: resolvedPartyId,
          direction,
          amountPaise,
          paymentMode,
          paymentDate,
          referenceType: "LEDGER",
          notes,
        })
        .returning();

      // Reduce outstanding receivable (customer) or payable (vendor)
      const [updatedParty] = await tx
        .update(parties)
        .set({
          currentBalancePaise: sql`${parties.currentBalancePaise} - ${amountPaise}`,
          lastTransactionAt: paymentDate,
          updatedAt: new Date(),
        })
        .where(eq(parties.id, resolvedPartyId))
        .returning();

      // FIFO settle open invoices (for CUSTOMER) or open purchases (for VENDOR)
      let remaining = amountPaise;
      if (direction === "IN" && party.type === "CUSTOMER") {
        const openInvoices = await tx
          .select()
          .from(salesInvoices)
          .where(
            and(
              eq(salesInvoices.partyId, resolvedPartyId),
              ne(salesInvoices.paymentStatus, "PAID")
            )
          )
          .orderBy(asc(salesInvoices.invoiceDate), asc(salesInvoices.id));

        for (const inv of openInvoices) {
          if (remaining <= 0) break;
          const due = Math.max(0, inv.totalAmountPaise - inv.paidAmountPaise);
          if (due <= 0) continue;
          const apply = Math.min(remaining, due);
          const newPaid = inv.paidAmountPaise + apply;
          const newStatus =
            newPaid >= inv.totalAmountPaise ? "PAID" : "PARTIAL";
          await tx
            .update(salesInvoices)
            .set({ paidAmountPaise: newPaid, paymentStatus: newStatus })
            .where(eq(salesInvoices.id, inv.id));
          remaining -= apply;
        }
      } else if (direction === "OUT" && party.type === "VENDOR") {
        const openPurchases = await tx
          .select()
          .from(purchases)
          .where(
            and(
              eq(purchases.partyId, resolvedPartyId),
              ne(purchases.paymentStatus, "PAID")
            )
          )
          .orderBy(asc(purchases.purchaseDate), asc(purchases.id));

        for (const pur of openPurchases) {
          if (remaining <= 0) break;
          const due = Math.max(0, pur.totalAmountPaise - pur.paidAmountPaise);
          if (due <= 0) continue;
          const apply = Math.min(remaining, due);
          const newPaid = pur.paidAmountPaise + apply;
          const newStatus =
            newPaid >= pur.totalAmountPaise ? "PAID" : "PARTIAL";
          await tx
            .update(purchases)
            .set({ paidAmountPaise: newPaid, paymentStatus: newStatus })
            .where(eq(purchases.id, pur.id));
          remaining -= apply;
        }
      }

      return { payment, party: updatedParty };
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to record payment" },
      { status: 400 }
    );
  }
}

