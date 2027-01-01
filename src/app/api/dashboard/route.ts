import { NextResponse } from "next/server";
import {
  getDb,
  products,
  parties,
  purchases,
  salesInvoices,
  expenses,
  payments,
} from "@/db";
import { desc, eq } from "drizzle-orm";
import { isOwnBusinessSupplier } from "@/lib/supplier";

export async function GET() {
  try {
    const db = await getDb();

    const [
      allProducts,
      allParties,
      allPurchases,
      allInvoices,
      allExpenses,
      recentPayments,
    ] = await Promise.all([
      db
        .select()
        .from(products)
        .where(eq(products.isActive, true))
        .orderBy(products.name),
      db.select().from(parties).where(eq(parties.isArchived, false)),
      db.select().from(purchases).orderBy(desc(purchases.purchaseDate)),
      db.select().from(salesInvoices).orderBy(desc(salesInvoices.invoiceDate)),
      db.select().from(expenses).orderBy(desc(expenses.expenseDate)),
      db
        .select()
        .from(payments)
        .orderBy(desc(payments.paymentDate))
        .limit(8),
    ]);

    const wholesaleInvoices = allInvoices.filter(
      (inv) => (inv.saleType || "WHOLESALE").toUpperCase() !== "RETAIL"
    );
    const retailInvoices = allInvoices.filter(
      (inv) => (inv.saleType || "WHOLESALE").toUpperCase() === "RETAIL"
    );
    const wholesaleRevenuePaise = wholesaleInvoices.reduce(
      (sum, inv) => sum + inv.totalAmountPaise,
      0
    );
    const retailRevenuePaise = retailInvoices.reduce(
      (sum, inv) => sum + inv.totalAmountPaise,
      0
    );
    const totalRevenuePaise = wholesaleRevenuePaise + retailRevenuePaise;
    const totalCollectedPaise = allInvoices.reduce(
      (sum, inv) => sum + inv.paidAmountPaise,
      0
    );
    const totalStockPurchasesPaise = allPurchases.reduce(
      (sum, p) => sum + p.totalAmountPaise,
      0
    );
    const totalOperationalExpensesPaise = allExpenses.reduce(
      (sum, e) => sum + e.amountPaise,
      0
    );
    // Total Expenses on dashboard reads operational cost only (excludes stock purchases)
    const totalExpensesPaise = totalOperationalExpensesPaise;
    const netEarningsPaise = totalRevenuePaise - totalOperationalExpensesPaise;

    // Per-day (Today in IST Asia/Kolkata) stats
    const istFormatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    const todayKey = istFormatter.format(new Date());
    const todayRevenuePaise = allInvoices
      .filter((inv) => istFormatter.format(new Date(inv.invoiceDate)) === todayKey)
      .reduce((sum, inv) => sum + inv.totalAmountPaise, 0);
    const todayCollectedPaise = allInvoices
      .filter((inv) => istFormatter.format(new Date(inv.invoiceDate)) === todayKey)
      .reduce((sum, inv) => sum + inv.paidAmountPaise, 0);
    const todayExpensesPaise = allExpenses
      .filter((e) => istFormatter.format(new Date(e.expenseDate)) === todayKey)
      .reduce((sum, e) => sum + e.amountPaise, 0);
    const todayNetEarningsPaise = todayRevenuePaise - todayExpensesPaise;

    const pendingReceivablesPaise = allParties
      .filter((p) => p.type === "CUSTOMER" && p.currentBalancePaise > 0)
      .reduce((sum, p) => sum + p.currentBalancePaise, 0);

    const pendingPayablesPaise = allParties
      .filter(
        (p) =>
          p.type === "VENDOR" &&
          p.currentBalancePaise > 0 &&
          !isOwnBusinessSupplier(p.name)
      )
      .reduce((sum, p) => sum + p.currentBalancePaise, 0);

    const lowStockProducts = allProducts.filter(
      (p) => p.currentStock <= p.lowStockThreshold
    );

    const totalStockBags = allProducts.reduce((sum, p) => sum + p.currentStock, 0);
    const totalStockValuePaise = allProducts.reduce(
      (sum, p) => sum + p.currentStock * p.purchasePricePaise,
      0
    );

    return NextResponse.json({
      kpis: {
        totalRevenuePaise,
        wholesaleRevenuePaise,
        retailRevenuePaise,
        wholesaleCount: wholesaleInvoices.length,
        retailCount: retailInvoices.length,
        totalCollectedPaise,
        totalStockPurchasesPaise,
        totalOperationalExpensesPaise,
        totalExpensesPaise,
        netEarningsPaise,
        todayRevenuePaise,
        todayCollectedPaise,
        todayExpensesPaise,
        todayNetEarningsPaise,
        operationalExpenseCount: allExpenses.length,
        pendingReceivablesPaise,
        pendingPayablesPaise,
        lowStockCount: lowStockProducts.length,
        totalStockBags,
        totalStockValuePaise,
      },
      lowStockProducts,
      stockOverview: allProducts,
      recentInvoices: allInvoices.slice(0, 5),
      recentPurchases: allPurchases.slice(0, 5),
      recentPayments,
      topDebtors: allParties
        .filter((p) => p.type === "CUSTOMER" && p.currentBalancePaise > 0)
        .sort((a, b) => b.currentBalancePaise - a.currentBalancePaise)
        .slice(0, 5),
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || "Failed to load dashboard" },
      { status: 500 }
    );
  }
}

