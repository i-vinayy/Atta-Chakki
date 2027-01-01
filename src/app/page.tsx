"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  IndianRupee,
  Plus,
  Truck,
  ReceiptIndianRupee,
  ArrowUpRight,
  Package,
  MessageCircle,
  Wallet,
  Store,
  ScrollText,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { QuickExpenseModal } from "@/components/expenses/QuickExpenseModal";
import { formatDateIN, formatINR } from "@/lib/money";
import { buildWhatsAppReminderText, buildWhatsAppUrl } from "@/lib/whatsapp";
import { getBagsPerKatta } from "@/lib/units";

interface DashboardData {
  kpis: {
    totalRevenuePaise: number;
    wholesaleRevenuePaise?: number;
    retailRevenuePaise?: number;
    wholesaleCount?: number;
    retailCount?: number;
    totalCollectedPaise: number;
    totalStockPurchasesPaise: number;
    totalOperationalExpensesPaise: number;
    totalExpensesPaise: number;
    netEarningsPaise: number;
    todayRevenuePaise?: number;
    todayCollectedPaise?: number;
    todayExpensesPaise?: number;
    todayNetEarningsPaise?: number;
    operationalExpenseCount?: number;
    pendingReceivablesPaise: number;
    pendingPayablesPaise: number;
    lowStockCount: number;
    totalStockBags: number;
    totalStockValuePaise: number;
  };
  lowStockProducts: any[];
  stockOverview: any[];
  recentInvoices: any[];
  recentPurchases: any[];
  topDebtors: any[];
}

export default function DashboardPage() {
  const router = useRouter();
  const [data, setData] = useState<DashboardData | null>(null);
  const [shopName, setShopName] = useState("जैन एंटरप्राइजेज़");
  const [loading, setLoading] = useState(true);
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [heroMode, setHeroMode] = useState<"TODAY" | "NET">("TODAY");

  const loadDashboard = useCallback(async () => {
    try {
      const [res, profRes] = await Promise.all([
        fetch("/api/dashboard", { cache: "no-store" }),
        fetch("/api/shop-profile", { cache: "no-store" }),
      ]);
      if (res.ok) {
        const json = await res.json();
        setData(json);
      }
      if (profRes.ok) {
        const pJson = await profRes.json();
        if (pJson.shopProfile?.name) setShopName(pJson.shopProfile.name);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
    const handler = () => loadDashboard();
    const profileHandler = (ev: Event) => {
      const custom = ev as CustomEvent<{ name?: string }>;
      if (custom.detail?.name) setShopName(custom.detail.name);
    };
    window.addEventListener("atta-data-updated", handler);
    window.addEventListener("atta-shop-profile-updated", profileHandler);
    return () => {
      window.removeEventListener("atta-data-updated", handler);
      window.removeEventListener("atta-shop-profile-updated", profileHandler);
    };
  }, [loadDashboard]);

  if (loading || !data) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-36 rounded-[24px] bg-ledger-teal/20" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-28 rounded-[20px] bg-ledger-surface" />
          ))}
        </div>
        <div className="h-48 rounded-[20px] bg-ledger-surface" />
      </div>
    );
  }

  const { kpis } = data;
  const heroAmountPaise =
    heroMode === "TODAY"
      ? kpis.todayRevenuePaise ?? 0
      : kpis.netEarningsPaise;

  return (
    <div className="space-y-5">
      {/* Executive StoreLedger-Inspired Hero Card */}
      <Card variant="teal" className="p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-semibold uppercase tracking-widest text-white/80">
                {formatDateIN(new Date())} · {shopName}
              </p>
              <div className="inline-flex rounded-full bg-white/15 p-0.5 text-[10px] font-bold">
                <button
                  type="button"
                  onClick={() => setHeroMode("TODAY")}
                  className={`px-2.5 py-0.5 rounded-full transition-colors ${
                    heroMode === "TODAY"
                      ? "bg-white text-ledger-teal"
                      : "text-white/85 hover:text-white"
                  }`}
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => setHeroMode("NET")}
                  className={`px-2.5 py-0.5 rounded-full transition-colors ${
                    heroMode === "NET"
                      ? "bg-white text-ledger-teal"
                      : "text-white/85 hover:text-white"
                  }`}
                >
                  Net Earning
                </button>
              </div>
            </div>
            <div className="flex flex-wrap items-baseline gap-2.5 mt-1.5">
              <h2 className="text-3xl sm:text-4xl font-extrabold tabular-nums tracking-tight">
                {formatINR(heroAmountPaise, {
                  showSign: heroMode === "NET",
                })}
              </h2>
              <span className="text-xs font-semibold text-white/85">
                {heroMode === "TODAY" ? "Today's Earning" : "Net Earnings"}
              </span>
              <Link
                href="/statement"
                className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-full bg-white/20 hover:bg-white/30 border border-white/25 text-white transition-colors"
                title="Open full account statement"
              >
                <ScrollText className="w-3.5 h-3.5" />
                <span>Total Sales Revenue</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            </div>
            <p className="text-xs text-white/80 mt-2">
              {heroMode === "TODAY" ? (
                <>
                  Net Earnings:{" "}
                  <span className="font-bold text-white">
                    {formatINR(kpis.netEarningsPaise, { showSign: true })}
                  </span>
                </>
              ) : (
                <>
                  Today&apos;s Earning:{" "}
                  <span className="font-bold text-white">
                    {formatINR(kpis.todayRevenuePaise ?? 0)}
                  </span>
                </>
              )}{" "}
              · Total Sales: {formatINR(kpis.totalRevenuePaise)} · Stock:{" "}
              {kpis.totalStockBags} katta (
              {formatINR(kpis.totalStockValuePaise)})
            </p>
          </div>

          {/* Quick Actions (One-tap buttons) */}
          <div className="grid grid-cols-3 sm:flex gap-2">
            <Link
              href="/purchases/new"
              className="flex flex-col sm:flex-row items-center justify-center gap-1.5 rounded-2xl bg-white/15 hover:bg-white/25 border border-white/20 px-3 py-2.5 text-xs font-bold text-white transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Add Stock</span>
            </Link>
            <Link
              href="/invoices/new"
              className="flex flex-col sm:flex-row items-center justify-center gap-1.5 rounded-2xl bg-ledger-tealDark hover:bg-[#172554] border border-white/35 px-3.5 py-2.5 text-xs font-bold text-white shadow-sm transition-colors"
            >
              <ReceiptIndianRupee className="w-4 h-4" />
              <span>Create Invoice</span>
            </Link>
            <Link
              href="/retail"
              className="flex flex-col sm:flex-row items-center justify-center gap-1.5 rounded-2xl bg-white text-ledger-teal hover:bg-ledger-surface px-3 py-2.5 text-xs font-bold shadow-sm transition-colors"
            >
              <Store className="w-4 h-4" />
              <span>Retail</span>
            </Link>
          </div>
        </div>
      </Card>

      {/* 4 Core KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Link href="/statement" className="block">
          <Card className="p-4 h-full hover:border-ledger-green/50 transition-colors">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-ledger-secondary">
                Total Earnings
              </span>
              <div className="w-8 h-8 rounded-xl bg-ledger-greenLight text-ledger-green flex items-center justify-center">
                <TrendingUp className="w-4 h-4" />
              </div>
            </div>
            <p className="text-xl sm:text-2xl font-extrabold tabular-nums text-ledger-ink">
              {formatINR(kpis.totalRevenuePaise)}
            </p>
            <p className="text-[11px] font-medium mt-1 text-ledger-green">
              Collected: {formatINR(kpis.totalCollectedPaise)}
            </p>
            {(kpis.retailRevenuePaise ?? 0) > 0 && (
              <p className="text-[10px] text-ledger-secondary mt-0.5 truncate">
                Wholesale {formatINR(kpis.wholesaleRevenuePaise ?? 0)} · Retail{" "}
                {formatINR(kpis.retailRevenuePaise ?? 0)}
              </p>
            )}
          </Card>
        </Link>

        <Link href="/expenses" className="block">
          <Card className="p-4 h-full hover:border-ledger-terracotta/50 transition-colors">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-ledger-secondary">
                Total Expenses
              </span>
              <div className="w-8 h-8 rounded-xl bg-ledger-terracottaLight text-ledger-terracotta flex items-center justify-center">
                <TrendingDown className="w-4 h-4" />
              </div>
            </div>
            <p className="text-xl sm:text-2xl font-extrabold tabular-nums text-ledger-ink">
              {formatINR(kpis.totalOperationalExpensesPaise)}
            </p>
            <p className="text-[11px] text-ledger-secondary mt-1 truncate">
              Operational costs only
              {kpis.operationalExpenseCount !== undefined
                ? ` (${kpis.operationalExpenseCount} entries)`
                : ""}
            </p>
          </Card>
        </Link>

        <Link href="/ledger" className="block">
          <Card className="p-4 h-full hover:border-ledger-terracotta/50 transition-colors">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-ledger-secondary">
                Pending Udhaar
              </span>
              <div className="w-8 h-8 rounded-xl bg-ledger-terracottaLight text-ledger-terracotta flex items-center justify-center">
                <IndianRupee className="w-4 h-4" />
              </div>
            </div>
            <p className="text-xl sm:text-2xl font-extrabold tabular-nums text-ledger-terracotta">
              {formatINR(kpis.pendingReceivablesPaise)}
            </p>
            <p className="text-[11px] text-ledger-secondary mt-1">
              Mill Payable: {formatINR(kpis.pendingPayablesPaise)}
            </p>
          </Card>
        </Link>

        <Link href="/inventory" className="block">
          <Card className="p-4 h-full hover:border-ledger-gold/60 transition-colors">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-ledger-secondary">
                Low Stock Alerts
              </span>
              <div className="w-8 h-8 rounded-xl bg-ledger-goldLight text-ledger-gold flex items-center justify-center">
                <AlertTriangle className="w-4 h-4" />
              </div>
            </div>
            <p className="text-xl sm:text-2xl font-extrabold tabular-nums text-ledger-gold">
              {kpis.lowStockCount}{" "}
              <span className="text-sm font-semibold">Varieties</span>
            </p>
            <p className="text-[11px] text-ledger-secondary mt-1">
              {kpis.totalStockBags} total katta in godown
            </p>
          </Card>
        </Link>
      </div>

      {/* Quick Stock Overview */}
      <Card className="p-4 sm:p-5">
        <div className="flex items-center justify-between mb-3.5">
          <div className="flex items-center gap-2">
            <Package className="w-4.5 h-4.5 text-ledger-teal" />
            <h3 className="text-base font-bold text-ledger-ink">
              Quick Flour Stock Overview
            </h3>
          </div>
          <Link
            href="/inventory"
            className="text-xs font-bold text-ledger-teal hover:underline inline-flex items-center gap-1"
          >
            Manage Stock <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
          {data.stockOverview.map((prod) => {
            const isOut = prod.currentStock <= 0;
            const isLow = prod.currentStock <= prod.lowStockThreshold;
            const perKatta = getBagsPerKatta(prod.bagWeightKg);
            const totalStock = Math.max(
              prod.currentStock,
              prod.totalStock || prod.currentStock
            );
            const looseAvail = prod.looseBagsAvailable || 0;
            const looseSold = prod.looseBagsSold || 0;
            const dmgKatta = prod.damagedKatta || 0;
            const dmgBags = prod.damagedBags || 0;
            return (
              <div
                key={prod.id}
                className={`rounded-2xl border p-3 transition-colors ${
                  isOut
                    ? "bg-ledger-terracottaLight/50 border-ledger-terracotta/30"
                    : isLow
                    ? "bg-ledger-goldLight/60 border-ledger-gold/30"
                    : "bg-ledger-bg/50 border-ledger-borderLight"
                }`}
              >
                <div className="flex items-start justify-between gap-1.5">
                  <p className="text-xs font-bold text-ledger-ink leading-snug line-clamp-2">
                    {prod.name}
                  </p>
                  <Badge
                    tone={isOut ? "terracotta" : isLow ? "gold" : "green"}
                    className="shrink-0 px-1.5 py-0 text-[10px]"
                  >
                    {isOut ? "Out" : isLow ? "Low" : "OK"}
                  </Badge>
                </div>
                <p className="text-[11px] text-ledger-secondary mt-0.5">
                  {prod.brand} · {prod.bagWeightKg}kg
                  {perKatta > 1 ? ` (${perKatta}/katta)` : ""}
                </p>
                <div className="flex items-baseline justify-between mt-2">
                  <span className="text-base font-extrabold tabular-nums text-ledger-ink">
                    {prod.currentStock}
                    <span className="text-xs font-semibold text-ledger-secondary">
                      /{totalStock}
                    </span>{" "}
                    <span className="text-[11px] font-medium text-ledger-secondary">
                      katta
                    </span>
                  </span>
                  <span className="text-xs font-bold tabular-nums text-ledger-teal">
                    {formatINR(prod.sellingPricePaise)}
                  </span>
                </div>
                {looseAvail > 0 && (
                  <p className="text-[10px] font-semibold text-ledger-teal mt-1">
                    Loose ready: {looseAvail} bags
                  </p>
                )}
                {perKatta > 1 && looseSold > 0 && (
                  <p className="text-[10px] font-semibold text-ledger-gold mt-0.5">
                    Loose sold: {looseSold}/{perKatta} bags
                  </p>
                )}
                {(dmgKatta > 0 || dmgBags > 0) && (
                  <p className="text-[10px] font-bold text-ledger-terracotta mt-0.5">
                    {dmgKatta > 0 && perKatta > 1
                      ? `Dmg Katta→Loose: ${dmgKatta}`
                      : dmgKatta > 0
                        ? `Unsellable: ${dmgKatta} katta`
                        : ""}
                    {dmgKatta > 0 && dmgBags > 0 ? " · " : ""}
                    {dmgBags > 0
                      ? `Unsellable: ${dmgBags} ${dmgBags === 1 ? "bag" : "bags"}`
                      : ""}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      {/* Top Udhaar Debtors (7-day chart removed as requested) */}
      <Card className="p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="text-base font-bold text-ledger-ink">
              Shop Udhaar (Receivables)
            </h3>
            <p className="text-xs text-ledger-secondary">
              Tap WhatsApp to send instant reminder
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setExpenseModalOpen(true)}
              className="inline-flex items-center gap-1 rounded-xl border border-ledger-border bg-ledger-bg px-2.5 py-1.5 text-xs font-semibold text-ledger-ink hover:bg-ledger-elevated"
            >
              <Wallet className="w-3.5 h-3.5 text-ledger-terracotta" />
              + Expense
            </button>
            <Link
              href="/ledger"
              className="text-xs font-bold text-ledger-teal hover:underline"
            >
              Full Khata
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {data.topDebtors.length === 0 ? (
            <p className="md:col-span-2 text-xs text-ledger-secondary py-6 text-center">
              All small shops are settled! 🎉
            </p>
          ) : (
            data.topDebtors.map((party) => {
              const waUrl = buildWhatsAppUrl(
                party.phone,
                buildWhatsAppReminderText({
                  partyName: party.name,
                  balancePaise: party.currentBalancePaise,
                  partyType: "CUSTOMER",
                  businessName: shopName,
                })
              );
              return (
                <div
                  key={party.id}
                  className="flex items-center justify-between gap-2 rounded-2xl border border-ledger-borderLight bg-white/70 p-3"
                >
                  <Link
                    href={`/ledger/${party.id}`}
                    className="min-w-0 flex-1"
                  >
                    <p className="text-sm font-bold text-ledger-ink truncate">
                      {party.name}
                    </p>
                    <p className="text-[11px] text-ledger-secondary">
                      {party.phone || "No phone"}
                    </p>
                  </Link>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-sm font-extrabold tabular-nums text-ledger-terracotta">
                      {formatINR(party.currentBalancePaise)}
                    </span>
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-full bg-ledger-greenLight border border-ledger-green/25 px-2.5 py-1 text-[11px] font-bold text-ledger-green hover:bg-ledger-green hover:text-white transition-colors"
                      title="Send WhatsApp Reminder"
                    >
                      <MessageCircle className="w-3 h-3" />
                      Remind
                    </a>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </Card>

      {/* Recent Bills & Mill Purchases */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="p-4 sm:p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-base font-bold text-ledger-ink">
              Recent Sales Invoices
            </h3>
            <Link
              href="/invoices"
              className="text-xs font-bold text-ledger-teal hover:underline"
            >
              All Bills
            </Link>
          </div>
          <div className="space-y-2">
            {data.recentInvoices.map((inv) => (
              <button
                key={inv.id}
                type="button"
                onClick={() => router.push(`/invoices/${inv.id}`)}
                className="w-full flex items-center justify-between rounded-2xl border border-ledger-borderLight bg-white/70 p-3 text-left hover:border-ledger-teal/40 transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="text-sm font-bold text-ledger-ink truncate">
                      {inv.customerName}
                    </p>
                    {inv.saleType === "RETAIL" && (
                      <Badge tone="teal" className="px-1.5 py-0 text-[9px]">
                        Retail
                      </Badge>
                    )}
                  </div>
                  <p className="text-[11px] text-ledger-secondary">
                    {inv.invoiceNumber} · {formatDateIN(inv.invoiceDate)}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-sm font-extrabold tabular-nums text-ledger-ink">
                    {formatINR(inv.totalAmountPaise)}
                  </p>
                  <Badge
                    tone={
                      inv.paymentStatus === "PAID"
                        ? "green"
                        : inv.paymentStatus === "PARTIAL"
                        ? "gold"
                        : "terracotta"
                    }
                  >
                    {inv.paymentStatus}
                  </Badge>
                </div>
              </button>
            ))}
          </div>
        </Card>

        <Card className="p-4 sm:p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Truck className="w-4 h-4 text-ledger-teal" />
              <h3 className="text-base font-bold text-ledger-ink">
                Recent Mill Stock Purchases
              </h3>
            </div>
            <Link
              href="/purchases"
              className="text-xs font-bold text-ledger-teal hover:underline"
            >
              All Purchases
            </Link>
          </div>
          <div className="space-y-2">
            {data.recentPurchases.map((pur) => (
              <Link
                key={pur.id}
                href="/purchases"
                className="flex items-center justify-between rounded-2xl border border-ledger-borderLight bg-white/70 p-3 hover:border-ledger-teal/40 transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-sm font-bold text-ledger-ink truncate">
                    {pur.supplierName}
                  </p>
                  <p className="text-[11px] text-ledger-secondary">
                    {pur.invoiceNumber} · {formatDateIN(pur.purchaseDate)}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-sm font-extrabold tabular-nums text-ledger-ink">
                    {formatINR(pur.totalAmountPaise)}
                  </p>
                  <Badge
                    tone={
                      pur.paymentStatus === "PAID"
                        ? "green"
                        : pur.paymentStatus === "PARTIAL"
                        ? "gold"
                        : "terracotta"
                    }
                  >
                    {pur.paymentStatus}
                  </Badge>
                </div>
              </Link>
            ))}
          </div>
        </Card>
      </div>

      <QuickExpenseModal
        open={expenseModalOpen}
        onClose={() => setExpenseModalOpen(false)}
        onSuccess={loadDashboard}
      />
    </div>
  );
}
