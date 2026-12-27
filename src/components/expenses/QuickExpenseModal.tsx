"use client";

import React, { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import { formatINR, rupeesToPaise } from "@/lib/money";
import { Check } from "lucide-react";

const CATEGORIES = [
  { id: "TRANSPORT", label: "Transport / Freight" },
  { id: "LABOR", label: "Loading / Palledari" },
  { id: "RENT", label: "Shop / Godown Rent" },
  { id: "ELECTRICITY", label: "Electricity / Chakki" },
  { id: "MAINTENANCE", label: "Maintenance / Bags" },
  { id: "OTHER", label: "Other Expense" },
];

export function QuickExpenseModal({
  open,
  onClose,
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}) {
  const { showToast } = useToast();
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("TRANSPORT");
  const [amountRupees, setAmountRupees] = useState("");
  const [paymentMode, setPaymentMode] = useState("CASH");
  const [expenseDate, setExpenseDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountPaise = rupeesToPaise(amountRupees);
    if (!title.trim() || amountPaise <= 0) {
      showToast({
        title: "Enter expense title and amount",
        variant: "error",
      });
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/expenses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          category,
          amountPaise,
          paymentMode,
          expenseDate,
          notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to log expense");

      showToast({
        title: "Expense Recorded",
        description: `${title} — ${formatINR(amountPaise)}`,
      });
      setTitle("");
      setAmountRupees("");
      setNotes("");
      onClose();
      onSuccess?.();
    } catch (err: any) {
      showToast({
        title: "Error",
        description: err?.message,
        variant: "error",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Log Operational Expense"
      subtitle="Transport, labor, rent, electricity & shop overhead"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-ledger-secondary mb-1.5">
            Expense Title
          </label>
          <input
            type="text"
            placeholder="e.g., Tempo delivery to Main Market"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full rounded-xl border border-ledger-border bg-white px-3.5 py-3 text-sm font-medium text-ledger-ink focus:outline-none focus:ring-2 focus:ring-ledger-teal"
            required
          />
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-ledger-secondary mb-1.5">
            Category
          </label>
          <div className="grid grid-cols-2 gap-2">
            {CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCategory(c.id)}
                className={`rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-all ${
                  category === c.id
                    ? "bg-ledger-teal text-white border-ledger-teal"
                    : "bg-white text-ledger-secondary border-ledger-border hover:bg-ledger-elevated/50"
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-ledger-secondary mb-1.5">
              Amount (₹)
            </label>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              min="1"
              placeholder="0"
              value={amountRupees}
              onChange={(e) => setAmountRupees(e.target.value)}
              className="w-full rounded-xl border border-ledger-border bg-white px-3.5 py-3 text-base font-bold tabular-nums text-ledger-ink focus:outline-none focus:ring-2 focus:ring-ledger-teal"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-ledger-secondary mb-1.5">
              Date
            </label>
            <input
              type="date"
              value={expenseDate}
              onChange={(e) => setExpenseDate(e.target.value)}
              className="w-full rounded-xl border border-ledger-border bg-white px-3 py-3 text-sm font-medium text-ledger-ink focus:outline-none focus:ring-2 focus:ring-ledger-teal"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-ledger-secondary mb-1.5">
              Paid Via
            </label>
            <select
              value={paymentMode}
              onChange={(e) => setPaymentMode(e.target.value)}
              className="w-full rounded-xl border border-ledger-border bg-white px-3 py-2.5 text-sm font-medium text-ledger-ink"
            >
              <option value="CASH">Cash</option>
              <option value="UPI">UPI</option>
              <option value="BANK_TRANSFER">Bank Transfer</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-ledger-secondary mb-1.5">
              Notes
            </label>
            <input
              type="text"
              placeholder="Optional note"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-xl border border-ledger-border bg-white px-3 py-2.5 text-sm text-ledger-ink"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full flex items-center justify-center gap-2 rounded-2xl bg-ledger-teal hover:bg-ledger-tealDark disabled:opacity-60 text-white font-bold py-3.5 text-sm shadow-sm transition-colors"
        >
          <Check className="w-4 h-4" />
          {submitting ? "Saving..." : "Save Expense"}
        </button>
      </form>
    </Modal>
  );
}

