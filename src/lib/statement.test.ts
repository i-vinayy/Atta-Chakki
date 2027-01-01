import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildAccountStatement,
  resolveStatementRange,
} from "./statement";

describe("resolveStatementRange", () => {
  const fixedNow = new Date("2027-01-15T10:00:00+05:30"); // 2027-01-15 IST

  it("computes inclusive 30-day and 60-day ranges in IST", () => {
    const r30 = resolveStatementRange({ range: "30", now: fixedNow });
    assert.equal(r30.range, "30");
    assert.equal(r30.toDate, "2027-01-15");
    assert.equal(r30.fromDate, "2026-12-17");

    const r60 = resolveStatementRange({ range: "60", now: fixedNow });
    assert.equal(r60.range, "60");
    assert.equal(r60.toDate, "2027-01-15");
    assert.equal(r60.fromDate, "2026-11-17");
  });

  it("defaults custom end date to today and swaps inverted custom dates", () => {
    const toToday = resolveStatementRange({
      range: "custom",
      from: "2027-01-01",
      now: fixedNow,
    });
    assert.equal(toToday.fromDate, "2027-01-01");
    assert.equal(toToday.toDate, "2027-01-15");

    const swapped = resolveStatementRange({
      range: "custom",
      from: "2027-01-12",
      to: "2027-01-05",
      now: fixedNow,
    });
    assert.equal(swapped.fromDate, "2027-01-05");
    assert.equal(swapped.toDate, "2027-01-12");
  });
});

describe("buildAccountStatement", () => {
  it("tracks cash IN/OUT without double-counting invoice or purchase payments and calculates running balance", () => {
    const result = buildAccountStatement(
      {
        parties: [
          { id: 1, name: "Gupta Kirana", type: "CUSTOMER" },
          { id: 2, name: "Malwa Mill", type: "VENDOR" },
        ],
        salesInvoices: [
          {
            id: 10,
            invoiceNumber: "INV-2027-101",
            partyId: 1,
            customerName: "Gupta Kirana",
            invoiceDate: "2027-01-10T09:00:00+05:30",
            saleType: "WHOLESALE",
            totalAmountPaise: 100000,
            paidAmountPaise: 40000,
            paymentStatus: "PARTIAL",
          },
          {
            id: 11,
            invoiceNumber: "RET-2027-102",
            partyId: null, // Walk-in retail
            customerName: "Walk-in Customer",
            invoiceDate: "2027-01-12T10:00:00+05:30",
            saleType: "RETAIL",
            totalAmountPaise: 25000,
            paidAmountPaise: 25000,
            paymentStatus: "PAID",
          },
          {
            id: 12,
            invoiceNumber: "INV-2026-001",
            partyId: 1,
            customerName: "Gupta Kirana",
            invoiceDate: "2026-11-01T10:00:00+05:30", // Outside 30d window
            saleType: "WHOLESALE",
            totalAmountPaise: 50000,
            paidAmountPaise: 50000,
            paymentStatus: "PAID",
          },
        ],
        purchases: [
          {
            id: 20,
            partyId: 2,
            supplierName: "Malwa Mill",
            invoiceNumber: "MILL-1",
            purchaseDate: "2027-01-11T09:00:00+05:30",
            totalAmountPaise: 80000,
            paidAmountPaise: 30000,
            paymentStatus: "PARTIAL",
          },
          {
            id: 21,
            partyId: null, // Own Jain stock
            supplierName: "Jain Enterprises",
            invoiceNumber: "OWN-1",
            purchaseDate: "2027-01-13T09:00:00+05:30",
            totalAmountPaise: 10000,
            paidAmountPaise: 10000,
            paymentStatus: "PAID",
          },
        ],
        payments: [
          {
            id: 30,
            partyId: 1,
            direction: "IN",
            amountPaise: 40000,
            paymentMode: "UPI",
            paymentDate: "2027-01-10T09:00:00+05:30",
            referenceType: "SALES_INVOICE",
            referenceId: 10,
          },
          {
            id: 31,
            partyId: 2,
            direction: "OUT",
            amountPaise: 30000,
            paymentMode: "BANK_TRANSFER",
            paymentDate: "2027-01-11T09:00:00+05:30",
            referenceType: "PURCHASE",
            referenceId: 20,
          },
          {
            id: 32,
            partyId: 1,
            direction: "IN",
            amountPaise: 20000,
            paymentMode: "CASH",
            paymentDate: "2027-01-14T09:00:00+05:30",
            referenceType: "LEDGER",
            referenceId: null,
          },
        ],
        expenses: [
          {
            id: 40,
            title: "Tempo Freight",
            category: "TRANSPORT",
            amountPaise: 5000,
            paymentMode: "CASH",
            expenseDate: "2027-01-13T15:00:00+05:30",
          },
        ],
      },
      { range: "30", fromDate: "2026-12-17", toDate: "2027-01-15" }
    );

    // Cash In: 40000 (INV-101) + 25000 (walk-in RET-102) + 20000 (LEDGER) = 85000
    assert.equal(result.summary.cashInPaise, 85000);
    // Cash Out: 30000 (MILL-1) + 10000 (own Jain) + 5000 (expense) = 45000
    assert.equal(result.summary.cashOutPaise, 45000);
    // Net Cash: 85000 - 45000 = 40000
    assert.equal(result.summary.netCashPaise, 40000);

    // Billed totals inside window
    assert.equal(result.summary.salesBilledPaise, 125000);
    assert.equal(result.summary.wholesaleBilledPaise, 100000);
    assert.equal(result.summary.retailBilledPaise, 25000);
    assert.equal(result.summary.operationalExpensesPaise, 5000);
    assert.equal(result.summary.stockPurchasesPaise, 90000);

    // Newest entry first carries final running balance
    assert.equal(result.entries[0].runningBalancePaise, 40000);
    // Informational UDHAAR and PAYABLE entries are included without shifting cash balance
    assert.ok(result.entries.some((e) => e.badge === "UDHAAR" && e.amountPaise === 60000));
    assert.ok(result.entries.some((e) => e.badge === "PAYABLE" && e.amountPaise === 50000));
    // Out-of-range invoice is excluded
    assert.ok(!result.entries.some((e) => e.subtitle.includes("INV-2026-001")));
  });
});
