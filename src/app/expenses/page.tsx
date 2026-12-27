"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Wallet, Plus, Trash2, Calendar } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { QuickExpenseModal } from "@/components/expenses/QuickExpenseModal";
import { useToast } from "@/components/ui/ToastProvider";
import { formatDateIN, formatINR } from "@/lib/money";

interface ExpenseRow {
  id: number;
  title: string;
  category: string;
  amountPaise: number;
  paymentMode: string;
  expenseDate: string;
  notes: string;
}

const CATEGORY_LABELS: Record<string, string> = {
  TRANSPORT: "Transport / Freight",
  LABOR: "Loading / Palledari",
  RENT: "Shop / Godown Rent",
  ELECTRICITY: "Electricity",
  MAINTENANCE: "Maintenance",
  OTHER: "Other",
};

export default function ExpensesPage() {
  const { showToast } = useToast();
  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);

  const loadExpenses = useCallback(async () => {
    try {
      const res = await fetch("/api/expenses", { cache: "no-store" });
      if (res.ok) {
        const d = await res.json();
        setExpenses(d.expenses || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadExpenses();
    const handler = () => loadExpenses();
    window.addEventListener("atta-data-updated", handler);
    return () => window.removeEventListener("atta-data-updated", handler);
  }, [loadExpenses]);

  const handleDelete = async (id: number) => {
    const res = await fetch(`/api/expenses/${id}`, { method: "DELETE" });
    if (res.ok) {
      showToast({ title: "Expense removed" });
      loadExpenses();
    }
  };

  const totalPaise = useMemo(
    () => expenses.reduce((s, e) => s + e.amountPaise, 0),
    [expenses]
  );

  const byCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of expenses) {
      map.set(e.category, (map.get(e.category) || 0) + e.amountPaise);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [expenses]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-ledger-ink tracking-tight">
            Operational Expenses
          </h1>
          <p className="text-xs text-ledger-secondary mt-0.5">
            Transport, palledari labor, godown rent & electricity overhead
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-ledger-teal hover:bg-ledger-tealDark px-4 py-2.5 text-xs font-bold text-white shadow-sm transition-colors"
        >
          <Plus className="w-4 h-4" />
          Add Expense
        </button>
      </div>

      {/* Total & Category Breakdown */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <Card variant="teal" className="p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-white/75">
            Total Operational Spend
          </p>
          <p className="text-2xl font-extrabold tabular-nums mt-1">
            {formatINR(totalPaise)}
          </p>
          <p className="text-xs text-white/80 mt-1">
            {expenses.length} recorded entries
          </p>
        </Card>

        <Card className="md:col-span-2 p-4">
          <p className="text-xs font-bold text-ledger-ink mb-2.5">
            Breakdown by Category
          </p>
          <div className="flex flex-wrap gap-2">
            {byCategory.length === 0 ? (
              <p className="text-xs text-ledger-secondary">No expenses yet.</p>
            ) : (
              byCategory.map(([cat, amt]) => (
                <div
                  key={cat}
                  className="rounded-xl border border-ledger-border bg-ledger-bg px-3 py-2 text-xs"
                >
                  <span className="text-ledger-secondary font-medium">
                    {CATEGORY_LABELS[cat] || cat}:{" "}
                  </span>
                  <span className="font-extrabold tabular-nums text-ledger-ink">
                    {formatINR(amt)}
                  </span>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

      {/* Expense List */}
      {loading ? (
        <div className="space-y-2.5 animate-pulse">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-20 rounded-[20px] bg-ledger-surface" />
          ))}
        </div>
      ) : expenses.length === 0 ? (
        <Card className="p-8 text-center">
          <Wallet className="w-10 h-10 text-ledger-muted mx-auto mb-2" />
          <p className="text-sm font-bold text-ledger-ink">
            No operational expenses logged yet
          </p>
        </Card>
      ) : (
        <div className="space-y-2.5">
          {expenses.map((exp) => (
            <Card
              key={exp.id}
              className="p-4 flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="text-sm font-bold text-ledger-ink">
                    {exp.title}
                  </p>
                  <Badge tone="gold">
                    {CATEGORY_LABELS[exp.category] || exp.category}
                  </Badge>
                </div>
                <p className="text-xs text-ledger-secondary flex items-center gap-2 mt-1">
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="w-3 h-3" />
                    {formatDateIN(exp.expenseDate)}
                  </span>
                  <span>·</span>
                  <span>{exp.paymentMode}</span>
                  {exp.notes && (
                    <>
                      <span>·</span>
                      <span className="truncate">{exp.notes}</span>
                    </>
                  )}
                </p>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <span className="text-base font-extrabold tabular-nums text-ledger-terracotta">
                  {formatINR(exp.amountPaise)}
                </span>
                <button
                  type="button"
                  onClick={() => handleDelete(exp.id)}
                  className="rounded-xl p-2 text-ledger-muted hover:text-ledger-terracotta hover:bg-ledger-terracottaLight transition-colors"
                  aria-label="Delete expense"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <QuickExpenseModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSuccess={loadExpenses}
      />
    </div>
  );
}

