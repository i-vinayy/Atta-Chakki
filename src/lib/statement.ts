export type StatementCategory =
  | "SALE"
  | "EXPENSE"
  | "STOCK"
  | "KHATA_IN"
  | "KHATA_OUT";

export type StatementFlow = "IN" | "OUT" | "INFO_IN" | "INFO_OUT";

export interface StatementEntry {
  id: string;
  date: string; // ISO string
  dateKey: string; // YYYY-MM-DD in IST
  flow: StatementFlow;
  category: StatementCategory;
  title: string;
  subtitle: string;
  paymentMode?: string;
  badge?: string;
  referenceUrl?: string;
  amountPaise: number;
  runningBalancePaise: number;
}

export interface StatementSummary {
  fromDate: string;
  toDate: string;
  range: "30" | "60" | "custom";
  cashInPaise: number;
  cashOutPaise: number;
  netCashPaise: number;
  salesBilledPaise: number;
  wholesaleBilledPaise: number;
  retailBilledPaise: number;
  operationalExpensesPaise: number;
  stockPurchasesPaise: number;
  entryCount: number;
}

const IST_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/**
 * Formats any Date/ISO string as `YYYY-MM-DD` in IST (`Asia/Kolkata`).
 */
export function toISTDateKey(dateInput: Date | string | number): string {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return "";
  return IST_FORMATTER.format(d);
}

/**
 * Shifts a `YYYY-MM-DD` key by `deltaDays` calendar days (UTC date arithmetic).
 */
export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function isValidDateKey(raw: string | null | undefined): raw is string {
  if (!raw) return false;
  return /^\d{4}-\d{2}-\d{2}$/.test(raw.trim());
}

export function resolveStatementRange(params: {
  range?: string | null;
  from?: string | null;
  to?: string | null;
  now?: Date;
}): { range: "30" | "60" | "custom"; fromDate: string; toDate: string } {
  const todayKey = toISTDateKey(params.now || new Date());
  const rawRange = String(params.range || "30").toLowerCase();

  if (rawRange === "60") {
    return {
      range: "60",
      fromDate: shiftDateKey(todayKey, -59),
      toDate: todayKey,
    };
  }

  if (rawRange === "custom") {
    const rawFrom = params.from?.trim() || "";
    const rawTo = params.to?.trim() || "";
    const toDate = isValidDateKey(rawTo) ? rawTo : todayKey;
    const fromDate = isValidDateKey(rawFrom)
      ? rawFrom
      : shiftDateKey(toDate, -29);
    if (fromDate > toDate) {
      return { range: "custom", fromDate: toDate, toDate: fromDate };
    }
    return { range: "custom", fromDate, toDate };
  }

  return {
    range: "30",
    fromDate: shiftDateKey(todayKey, -29),
    toDate: todayKey,
  };
}

export interface StatementSourceData {
  parties: Array<{ id: number; name: string; type: string }>;
  salesInvoices: Array<{
    id: number;
    invoiceNumber: string;
    partyId: number | null;
    customerName: string;
    invoiceDate: Date | string;
    saleType?: string | null;
    totalAmountPaise: number;
    paidAmountPaise: number;
    paymentStatus: string;
    notes?: string | null;
  }>;
  purchases: Array<{
    id: number;
    partyId: number | null;
    supplierName: string;
    invoiceNumber: string;
    purchaseDate: Date | string;
    totalAmountPaise: number;
    paidAmountPaise: number;
    paymentStatus: string;
    notes?: string | null;
  }>;
  payments: Array<{
    id: number;
    partyId: number;
    direction: string;
    amountPaise: number;
    paymentMode: string;
    paymentDate: Date | string;
    referenceType: string;
    referenceId: number | null;
    notes?: string | null;
  }>;
  expenses: Array<{
    id: number;
    title: string;
    category: string;
    amountPaise: number;
    paymentMode: string;
    expenseDate: Date | string;
    notes?: string | null;
  }>;
}

/**
 * Builds a chronological account statement (all money IN/OUT entries with zero
 * double-counting, plus informational Udhaar/Payable due entries) and summary
 * totals for the requested IST date range.
 */
export function buildAccountStatement(
  source: StatementSourceData,
  rangeOpts: { range: "30" | "60" | "custom"; fromDate: string; toDate: string }
): { entries: StatementEntry[]; summary: StatementSummary } {
  const { fromDate, toDate, range } = rangeOpts;
  const partyNameById = new Map<number, string>();
  for (const p of source.parties) {
    partyNameById.set(p.id, p.name);
  }

  const inRange = (dateKey: string) =>
    Boolean(dateKey) && dateKey >= fromDate && dateKey <= toDate;

  const rawEntries: Array<Omit<StatementEntry, "runningBalancePaise">> = [];

  let salesBilledPaise = 0;
  let wholesaleBilledPaise = 0;
  let retailBilledPaise = 0;
  let operationalExpensesPaise = 0;
  let stockPurchasesPaise = 0;

  // 1. Payments (authoritative cash movements for linked customers & vendors)
  for (const pay of source.payments) {
    const dateIso = new Date(pay.paymentDate).toISOString();
    const dateKey = toISTDateKey(pay.paymentDate);
    if (!inRange(dateKey)) continue;

    const partyName = partyNameById.get(pay.partyId) || "Party";
    const isIn = String(pay.direction || "").toUpperCase() === "IN";
    const refType = String(pay.referenceType || "LEDGER").toUpperCase();

    if (isIn) {
      const category: StatementCategory =
        refType === "SALES_INVOICE" ? "SALE" : "KHATA_IN";
      const label =
        refType === "SALES_INVOICE"
          ? "Invoice Payment Received"
          : "Khata Payment Collected";
      rawEntries.push({
        id: `pay-${pay.id}`,
        date: dateIso,
        dateKey,
        flow: "IN",
        category,
        title: partyName,
        subtitle: pay.notes ? `${label} · ${pay.notes}` : label,
        paymentMode: pay.paymentMode,
        badge: refType === "SALES_INVOICE" ? "RECEIVED" : "KHATA IN",
        referenceUrl:
          refType === "SALES_INVOICE" && pay.referenceId
            ? `/invoices/${pay.referenceId}`
            : `/ledger/${pay.partyId}`,
        amountPaise: pay.amountPaise,
      });
    } else {
      const category: StatementCategory =
        refType === "PURCHASE" ? "STOCK" : "KHATA_OUT";
      const label =
        refType === "PURCHASE" ? "Mill Purchase Paid" : "Khata Paid to Mill";
      rawEntries.push({
        id: `pay-${pay.id}`,
        date: dateIso,
        dateKey,
        flow: "OUT",
        category,
        title: partyName,
        subtitle: pay.notes ? `${label} · ${pay.notes}` : label,
        paymentMode: pay.paymentMode,
        badge: refType === "PURCHASE" ? "MILL PAID" : "KHATA OUT",
        referenceUrl:
          refType === "PURCHASE" ? "/purchases" : `/ledger/${pay.partyId}`,
        amountPaise: pay.amountPaise,
      });
    }
  }

  // 2. Sales Invoices (for sales totals, walk-in cash, and Udhaar due info)
  for (const inv of source.salesInvoices) {
    const dateIso = new Date(inv.invoiceDate).toISOString();
    const dateKey = toISTDateKey(inv.invoiceDate);
    if (!inRange(dateKey)) continue;

    const isRetail =
      String(inv.saleType || "WHOLESALE").toUpperCase() === "RETAIL";
    salesBilledPaise += inv.totalAmountPaise;
    if (isRetail) {
      retailBilledPaise += inv.totalAmountPaise;
    } else {
      wholesaleBilledPaise += inv.totalAmountPaise;
    }

    // Walk-in retail sales have no partyId -> no `payments` row, so log cash IN here
    if (!inv.partyId && inv.paidAmountPaise > 0) {
      rawEntries.push({
        id: `inv-cash-${inv.id}`,
        date: dateIso,
        dateKey,
        flow: "IN",
        category: "SALE",
        title: inv.customerName || "Walk-in Customer",
        subtitle: `${isRetail ? "Retail" : "Wholesale"} Sale · ${inv.invoiceNumber}${inv.notes ? ` · ${inv.notes}` : ""}`,
        paymentMode: "CASH",
        badge: isRetail ? "RETAIL" : "WHOLESALE",
        referenceUrl: `/invoices/${inv.id}`,
        amountPaise: inv.paidAmountPaise,
      });
    }

    // Informational row for unpaid credit/Udhaar portion (doesn't double-count cash)
    const duePaise = Math.max(0, inv.totalAmountPaise - inv.paidAmountPaise);
    if (duePaise > 0) {
      rawEntries.push({
        id: `inv-due-${inv.id}`,
        date: dateIso,
        dateKey,
        flow: "INFO_IN",
        category: "SALE",
        title: inv.customerName,
        subtitle: `${isRetail ? "Retail" : "Wholesale"} Bill Due · ${inv.invoiceNumber}`,
        badge: "UDHAAR",
        referenceUrl: `/invoices/${inv.id}`,
        amountPaise: duePaise,
      });
    }
  }

  // 3. Operational Expenses
  for (const exp of source.expenses) {
    const dateIso = new Date(exp.expenseDate).toISOString();
    const dateKey = toISTDateKey(exp.expenseDate);
    if (!inRange(dateKey)) continue;

    operationalExpensesPaise += exp.amountPaise;
    rawEntries.push({
      id: `exp-${exp.id}`,
      date: dateIso,
      dateKey,
      flow: "OUT",
      category: "EXPENSE",
      title: exp.title,
      subtitle: `Operational · ${exp.category}${exp.notes ? ` · ${exp.notes}` : ""}`,
      paymentMode: exp.paymentMode,
      badge: "EXPENSE",
      referenceUrl: "/expenses",
      amountPaise: exp.amountPaise,
    });
  }

  // 4. Mill Stock Purchases (for stock totals, own-stock cash out, and payable info)
  for (const pur of source.purchases) {
    const dateIso = new Date(pur.purchaseDate).toISOString();
    const dateKey = toISTDateKey(pur.purchaseDate);
    if (!inRange(dateKey)) continue;

    stockPurchasesPaise += pur.totalAmountPaise;

    // Own-supplier (e.g. Jain) purchases have no partyId -> no `payments` row
    if (!pur.partyId && pur.paidAmountPaise > 0) {
      rawEntries.push({
        id: `pur-cash-${pur.id}`,
        date: dateIso,
        dateKey,
        flow: "OUT",
        category: "STOCK",
        title: pur.supplierName,
        subtitle: `Own Stock Purchase · ${pur.invoiceNumber || "—"}`,
        badge: "STOCK PAID",
        referenceUrl: "/purchases",
        amountPaise: pur.paidAmountPaise,
      });
    }

    const pendingPaise = Math.max(0, pur.totalAmountPaise - pur.paidAmountPaise);
    if (pendingPaise > 0) {
      rawEntries.push({
        id: `pur-due-${pur.id}`,
        date: dateIso,
        dateKey,
        flow: "INFO_OUT",
        category: "STOCK",
        title: pur.supplierName,
        subtitle: `Stock Bill Pending · ${pur.invoiceNumber || "—"}`,
        badge: "PAYABLE",
        referenceUrl: "/purchases",
        amountPaise: pendingPaise,
      });
    }
  }

  // Sort oldest -> newest to compute running cash balance accurately
  rawEntries.sort((a, b) => {
    const tDiff = new Date(a.date).getTime() - new Date(b.date).getTime();
    if (tDiff !== 0) return tDiff;
    return a.id.localeCompare(b.id);
  });

  let running = 0;
  let cashInPaise = 0;
  let cashOutPaise = 0;
  const withBalance: StatementEntry[] = rawEntries.map((entry) => {
    if (entry.flow === "IN") {
      cashInPaise += entry.amountPaise;
      running += entry.amountPaise;
    } else if (entry.flow === "OUT") {
      cashOutPaise += entry.amountPaise;
      running -= entry.amountPaise;
    }
    return {
      ...entry,
      runningBalancePaise: running,
    };
  });

  // Reverse to newest -> oldest for display
  withBalance.reverse();

  return {
    entries: withBalance,
    summary: {
      fromDate,
      toDate,
      range,
      cashInPaise,
      cashOutPaise,
      netCashPaise: cashInPaise - cashOutPaise,
      salesBilledPaise,
      wholesaleBilledPaise,
      retailBilledPaise,
      operationalExpensesPaise,
      stockPurchasesPaise,
      entryCount: withBalance.length,
    },
  };
}
