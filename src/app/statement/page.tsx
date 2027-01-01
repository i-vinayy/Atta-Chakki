"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowDownLeft,
  ArrowUpRight,
  Calendar,
  Download,
  Printer,
  ScrollText,
  Clock,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { formatDateIN, formatINR, paiseToRupees } from "@/lib/money";
import type {
  StatementCategory,
  StatementEntry,
  StatementSummary,
} from "@/lib/statement";

type RangeOption = "30" | "60" | "custom";
type FilterOption = "ALL" | "SALE" | "EXPENSE" | "STOCK" | "KHATA";

function todayISTInput(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function shiftDaysInput(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + deltaDays)).toISOString().slice(0, 10);
}

export default function AccountStatementPage() {
  const today = useMemo(() => todayISTInput(), []);
  const [range, setRange] = useState<RangeOption>("30");
  const [fromDate, setFromDate] = useState(() => shiftDaysInput(today, -29));
  const [toDate, setToDate] = useState(() => today);
  const [filter, setFilter] = useState<FilterOption>("ALL");
  const [entries, setEntries] = useState<StatementEntry[]>([]);
  const [summary, setSummary] = useState<StatementSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadStatement = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams({ range });
      if (range === "custom") {
        if (fromDate) qs.set("from", fromDate);
        if (toDate) qs.set("to", toDate);
      }
      const res = await fetch(`/api/statement?${qs.toString()}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Failed to load account statement");
      }
      setEntries(json.entries || []);
      setSummary(json.summary || null);
    } catch (err: any) {
      setError(err?.message || "Could not load statement");
    } finally {
      setLoading(false);
    }
  }, [range, fromDate, toDate]);

  useEffect(() => {
    loadStatement();
    const handler = () => loadStatement();
    window.addEventListener("atta-data-updated", handler);
    return () => window.removeEventListener("atta-data-updated", handler);
  }, [loadStatement]);

  const filteredEntries = useMemo(() => {
    if (filter === "ALL") return entries;
    if (filter === "KHATA") {
      return entries.filter(
        (e) => e.category === "KHATA_IN" || e.category === "KHATA_OUT"
      );
    }
    return entries.filter((e) => e.category === (filter as StatementCategory));
  }, [entries, filter]);

  const handleExportCsv = () => {
    const headers = [
      "Date",
      "Type",
      "Flow",
      "Title",
      "Details",
      "Mode",
      "Amount (INR)",
      "Running Cash Balance (INR)",
    ];
    const rows = filteredEntries.map((e) => [
      e.dateKey,
      e.badge || e.category,
      e.flow === "IN"
        ? "CREDIT"
        : e.flow === "OUT"
          ? "DEBIT"
          : e.flow === "INFO_IN"
            ? "UDHAAR DUE"
            : "PAYABLE DUE",
      `"${(e.title || "").replace(/"/g, '""')}"`,
      `"${(e.subtitle || "").replace(/"/g, '""')}"`,
      e.paymentMode || "",
      paiseToRupees(
        e.flow === "OUT" || e.flow === "INFO_OUT"
          ? -e.amountPaise
          : e.amountPaise
      ).toFixed(2),
      paiseToRupees(e.runningBalancePaise).toFixed(2),
    ]);
    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `account-statement-${summary?.fromDate || fromDate}-to-${summary?.toDate || toDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 no-print">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="rounded-xl border border-ledger-border bg-ledger-surface p-2 text-ledger-ink hover:bg-ledger-elevated"
            aria-label="Back to Dashboard"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-ledger-ink tracking-tight flex items-center gap-2">
              <ScrollText className="w-5 h-5 text-ledger-teal" />
              Account Statement
            </h1>
            <p className="text-xs text-ledger-secondary mt-0.5">
              All money entries (sales, Khata, operational expenses & mill stock)
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredEntries.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl border border-ledger-border bg-ledger-surface hover:bg-ledger-elevated disabled:opacity-50 px-3.5 py-2 text-xs font-bold text-ledger-ink transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-ledger-teal hover:bg-ledger-tealDark px-3.5 py-2 text-xs font-bold text-white shadow-sm transition-colors"
          >
            <Printer className="w-3.5 h-3.5" />
            Print
          </button>
        </div>
      </div>

      {/* Date Range Selector: 30d | 60d | Custom */}
      <Card className="p-4 space-y-3 no-print">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-ledger-ink">
            <Calendar className="w-4 h-4 text-ledger-teal" />
            <span>Statement Period</span>
          </div>
          <div className="inline-flex rounded-xl border border-ledger-border bg-ledger-bg p-1 gap-1">
            {(
              [
                { id: "30", label: "30 Days" },
                { id: "60", label: "60 Days" },
                { id: "custom", label: "Custom" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRange(opt.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                  range === opt.id
                    ? "bg-ledger-teal text-white shadow-sm"
                    : "text-ledger-secondary hover:text-ledger-ink"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {range === "custom" ? (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-ledger-secondary mb-1">
                From Date
              </label>
              <input
                type="date"
                value={fromDate}
                max={toDate || today}
                onChange={(e) => setFromDate(e.target.value)}
                className="w-full rounded-xl border border-ledger-border bg-white px-3 py-2 text-xs font-semibold text-ledger-ink"
              />
            </div>
            <div>
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-ledger-secondary mb-1">
                To Date (defaults to Today)
              </label>
              <input
                type="date"
                value={toDate}
                min={fromDate}
                max={today}
                onChange={(e) => setToDate(e.target.value)}
                className="w-full rounded-xl border border-ledger-border bg-white px-3 py-2 text-xs font-semibold text-ledger-ink"
              />
            </div>
            <div className="flex items-end">
              <button
                type="button"
                onClick={() => setToDate(today)}
                className="w-full rounded-xl border border-ledger-teal/30 bg-ledger-tealLight hover:bg-ledger-teal hover:text-white px-3 py-2 text-xs font-bold text-ledger-teal transition-colors"
              >
                Set End to Today
              </button>
            </div>
          </div>
        ) : (
          summary && (
            <p className="text-[11px] text-ledger-secondary">
              Showing entries from{" "}
              <strong className="text-ledger-ink">
                {formatDateIN(summary.fromDate)}
              </strong>{" "}
              to{" "}
              <strong className="text-ledger-ink">
                {formatDateIN(summary.toDate)}
              </strong>
            </p>
          )
        )}
      </Card>

      {/* Summary KPI Cards */}
      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Card className="p-3.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-ledger-secondary">
              Cash In (Received)
            </p>
            <p className="text-lg sm:text-xl font-extrabold tabular-nums text-ledger-green mt-1">
              +{formatINR(summary.cashInPaise)}
            </p>
            <p className="text-[10px] text-ledger-secondary mt-0.5 truncate">
              Sales + Khata collected
            </p>
          </Card>

          <Card className="p-3.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-ledger-secondary">
              Cash Out (Paid)
            </p>
            <p className="text-lg sm:text-xl font-extrabold tabular-nums text-ledger-terracotta mt-1">
              -{formatINR(summary.cashOutPaise)}
            </p>
            <p className="text-[10px] text-ledger-secondary mt-0.5 truncate">
              Ops {formatINR(summary.operationalExpensesPaise)} · Stock{" "}
              {formatINR(summary.stockPurchasesPaise)}
            </p>
          </Card>

          <Card className="p-3.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-ledger-secondary">
              Net Cash Flow
            </p>
            <p
              className={`text-lg sm:text-xl font-extrabold tabular-nums mt-1 ${
                summary.netCashPaise >= 0
                  ? "text-ledger-green"
                  : "text-ledger-terracotta"
              }`}
            >
              {formatINR(summary.netCashPaise, { showSign: true })}
            </p>
            <p className="text-[10px] text-ledger-secondary mt-0.5">
              {summary.entryCount} total entries
            </p>
          </Card>

          <Card className="p-3.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-ledger-secondary">
              Total Sales Billed
            </p>
            <p className="text-lg sm:text-xl font-extrabold tabular-nums text-ledger-teal mt-1">
              {formatINR(summary.salesBilledPaise)}
            </p>
            <p className="text-[10px] text-ledger-secondary mt-0.5 truncate">
              W: {formatINR(summary.wholesaleBilledPaise)} · R:{" "}
              {formatINR(summary.retailBilledPaise)}
            </p>
          </Card>
        </div>
      )}

      {/* Filter Chips */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-print">
        {(
          [
            { id: "ALL", label: "All Entries" },
            { id: "SALE", label: "Sales / In" },
            { id: "EXPENSE", label: "Expenses" },
            { id: "STOCK", label: "Stock / Mill" },
            { id: "KHATA", label: "Khata Pay" },
          ] as const
        ).map((chip) => (
          <button
            key={chip.id}
            type="button"
            onClick={() => setFilter(chip.id)}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold border transition-colors ${
              filter === chip.id
                ? "bg-ledger-teal text-white border-ledger-teal"
                : "bg-ledger-surface text-ledger-secondary border-ledger-border hover:bg-ledger-elevated"
            }`}
          >
            {chip.label}
          </button>
        ))}
      </div>

      {/* Entries List */}
      <Card className="overflow-hidden">
        {error ? (
          <div className="p-6 text-center text-sm text-ledger-terracotta font-semibold">
            {error}
          </div>
        ) : loading ? (
          <div className="p-4 space-y-2.5 animate-pulse">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-14 rounded-xl bg-ledger-bg" />
            ))}
          </div>
        ) : filteredEntries.length === 0 ? (
          <div className="p-10 text-center">
            <ScrollText className="w-9 h-9 text-ledger-muted mx-auto mb-2" />
            <p className="text-sm font-bold text-ledger-ink">
              No entries in this period
            </p>
            <p className="text-xs text-ledger-secondary mt-1">
              Try selecting 60 Days or a wider custom date range.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-ledger-borderLight">
            {filteredEntries.map((entry) => {
              const isCredit = entry.flow === "IN";
              const isDebit = entry.flow === "OUT";
              const isInfo =
                entry.flow === "INFO_IN" || entry.flow === "INFO_OUT";

              const content = (
                <div className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-ledger-bg/60 transition-colors">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        isCredit
                          ? "bg-ledger-greenLight text-ledger-green"
                          : isDebit
                            ? "bg-ledger-terracottaLight text-ledger-terracotta"
                            : "bg-ledger-goldLight text-ledger-gold"
                      }`}
                    >
                      {isCredit ? (
                        <ArrowDownLeft className="w-4 h-4" />
                      ) : isDebit ? (
                        <ArrowUpRight className="w-4 h-4" />
                      ) : (
                        <Clock className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="text-sm font-bold text-ledger-ink truncate">
                          {entry.title}
                        </p>
                        {entry.badge && (
                          <Badge
                            tone={
                              isCredit
                                ? "green"
                                : isDebit
                                  ? "terracotta"
                                  : "gold"
                            }
                            className="px-1.5 py-0 text-[9px]"
                          >
                            {entry.badge}
                          </Badge>
                        )}
                        {entry.paymentMode && (
                          <span className="text-[10px] font-semibold text-ledger-muted uppercase">
                            {entry.paymentMode.replace("_", " ")}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-ledger-secondary truncate mt-0.5">
                        {formatDateIN(entry.date)} · {entry.subtitle}
                      </p>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <p
                      className={`text-sm font-extrabold tabular-nums ${
                        isCredit
                          ? "text-ledger-green"
                          : isDebit
                            ? "text-ledger-terracotta"
                            : "text-ledger-gold"
                      }`}
                    >
                      {isCredit ? "+" : isDebit ? "-" : ""}
                      {formatINR(entry.amountPaise)}
                    </p>
                    {!isInfo ? (
                      <p className="text-[10px] text-ledger-muted tabular-nums">
                        Bal: {formatINR(entry.runningBalancePaise)}
                      </p>
                    ) : (
                      <p className="text-[10px] text-ledger-muted">
                        Not yet paid
                      </p>
                    )}
                  </div>
                </div>
              );

              return entry.referenceUrl ? (
                <Link key={entry.id} href={entry.referenceUrl} className="block">
                  {content}
                </Link>
              ) : (
                <div key={entry.id}>{content}</div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
