"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/ToastProvider";
import { formatINR, rupeesToPaise, paiseToRupees } from "@/lib/money";
import {
  Banknote,
  Smartphone,
  Building2,
  Check,
  Search,
  Loader2,
  RefreshCw,
  ArrowDownLeft,
  ArrowUpRight,
} from "lucide-react";

export interface SimpleParty {
  id: number;
  name: string;
  type: string;
  phone: string;
  currentBalancePaise: number;
}

interface PaymentModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  initialParty?: SimpleParty | null;
  defaultDirection?: "IN" | "OUT";
}

export function PaymentModal({
  open,
  onClose,
  onSuccess,
  initialParty,
  defaultDirection = "IN",
}: PaymentModalProps) {
  const { showToast } = useToast();

  // Default is Name input only; toggling "Existing" loads the saved party list
  const [useExisting, setUseExisting] = useState(false);
  const [partyNameInput, setPartyNameInput] = useState("");
  const [direction, setDirection] = useState<"IN" | "OUT">(defaultDirection);

  const [parties, setParties] = useState<SimpleParty[]>([]);
  const [loadingParties, setLoadingParties] = useState(false);
  const [partiesError, setPartiesError] = useState<string | null>(null);

  const [partyId, setPartyId] = useState<number | "">("");
  const [partySearch, setPartySearch] = useState("");
  const [partyTypeFilter, setPartyTypeFilter] = useState<
    "ALL" | "CUSTOMER" | "VENDOR"
  >("ALL");

  const [amountRupees, setAmountRupees] = useState("");
  const [paymentMode, setPaymentMode] = useState<
    "CASH" | "UPI" | "BANK_TRANSFER"
  >("CASH");
  const [notes, setNotes] = useState("");
  const [paymentDate, setPaymentDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [submitting, setSubmitting] = useState(false);

  const initialPartyId = initialParty?.id ?? null;
  const initialPartyRef = useRef<SimpleParty | null | undefined>(initialParty);
  initialPartyRef.current = initialParty;

  const abortRef = useRef<AbortController | null>(null);

  const fetchParties = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoadingParties(true);
    setPartiesError(null);
    try {
      const res = await fetch("/api/parties", {
        cache: "no-store",
        signal: controller.signal,
      });
      const d = await res.json();
      if (!res.ok) {
        throw new Error(d?.error || "Failed to load parties");
      }
      setParties(Array.isArray(d.parties) ? d.parties : []);
    } catch (err: any) {
      if (err?.name === "AbortError") return;
      setPartiesError(err?.message || "Could not load shops & mills");
    } finally {
      if (!controller.signal.aborted) {
        setLoadingParties(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!open) {
      abortRef.current?.abort();
      return;
    }

    const initParty = initialPartyRef.current;
    if (initialPartyId && initParty) {
      setUseExisting(true);
      setPartyId(initialPartyId);
      setDirection(initParty.type === "VENDOR" ? "OUT" : "IN");
      fetchParties();
    } else {
      setUseExisting(false);
      setPartyId("");
      setDirection(defaultDirection);
    }

    setPartyNameInput("");
    setPartySearch("");
    setPartyTypeFilter("ALL");
    setAmountRupees("");
    setNotes("");
    setPaymentMode("CASH");
    setPaymentDate(new Date().toISOString().slice(0, 10));

    return () => abortRef.current?.abort();
  }, [open, initialPartyId, defaultDirection, fetchParties]);

  const handleToggleMode = (nextExisting: boolean) => {
    setUseExisting(nextExisting);
    if (nextExisting && parties.length === 0 && !loadingParties) {
      fetchParties();
    }
  };

  const selectedParty = useExisting
    ? parties.find((p) => p.id === partyId) ||
      (initialPartyRef.current && initialPartyRef.current.id === partyId
        ? initialPartyRef.current
        : null) ||
      null
    : null;

  const filteredParties = useMemo(() => {
    const q = partySearch.trim().toLowerCase();
    return parties.filter((p) => {
      if (partyTypeFilter !== "ALL" && p.type !== partyTypeFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.phone || "").toLowerCase().includes(q)
      );
    });
  }, [parties, partySearch, partyTypeFilter]);

  const quickChips = [1000, 5000, 10000, 25000];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountPaise = rupeesToPaise(amountRupees);

    if (useExisting && !selectedParty) {
      showToast({
        title: "Select an existing Shop or Mill from the list",
        variant: "error",
      });
      return;
    }

    if (!useExisting && !partyNameInput.trim()) {
      showToast({
        title: "Enter person, shop, or mill name",
        variant: "error",
      });
      return;
    }

    if (amountPaise <= 0) {
      showToast({
        title: "Enter a valid amount",
        variant: "error",
      });
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          partyId: useExisting && selectedParty ? selectedParty.id : null,
          partyName: !useExisting ? partyNameInput.trim() : undefined,
          direction,
          amountPaise,
          paymentMode,
          paymentDate,
          notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to record payment");

      const displayName =
        data.party?.name || selectedParty?.name || partyNameInput.trim();
      showToast({
        title:
          direction === "OUT"
            ? "Outgoing Payment Saved (Payable)"
            : "Incoming Payment Saved (Received)",
        description: `${formatINR(amountPaise)} ${
          direction === "OUT" ? "paid to" : "received from"
        } ${displayName}`,
      });
      window.dispatchEvent(new CustomEvent("atta-data-updated"));
      onClose();
      onSuccess?.();
    } catch (err: any) {
      showToast({
        title: "Payment Failed",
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
      title="Record Pay"
      subtitle="Enter name & payment type, or toggle Existing to pick from list"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Left-aligned Toggle Tab: New Name (Default Input Only) vs Existing (Loads List) */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex rounded-xl border border-ledger-border bg-ledger-bg p-0.5">
              <button
                type="button"
                onClick={() => handleToggleMode(false)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                  !useExisting
                    ? "bg-ledger-teal text-white shadow-sm"
                    : "text-ledger-secondary hover:text-ledger-ink"
                }`}
              >
                New Entry
              </button>
              <button
                type="button"
                onClick={() => handleToggleMode(true)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors inline-flex items-center gap-1.5 ${
                  useExisting
                    ? "bg-ledger-teal text-white shadow-sm"
                    : "text-ledger-secondary hover:text-ledger-ink"
                }`}
              >
                Existing
                {loadingParties && <Loader2 className="w-3 h-3 animate-spin" />}
              </button>
            </div>

            {useExisting && (
              <button
                type="button"
                onClick={fetchParties}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-ledger-teal hover:underline"
              >
                <RefreshCw className="w-3 h-3" /> Refresh
              </button>
            )}
          </div>

          {!useExisting ? (
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-ledger-secondary mb-1.5">
                Name *
              </label>
              <input
                type="text"
                value={partyNameInput}
                onChange={(e) => setPartyNameInput(e.target.value)}
                placeholder="Enter shop, mill, or person name..."
                className="w-full rounded-xl border border-ledger-border bg-white px-3.5 py-3 text-sm font-semibold text-ledger-ink focus:outline-none focus:ring-2 focus:ring-ledger-teal"
                required
              />
            </div>
          ) : (
            <div className="rounded-2xl border border-ledger-border bg-white overflow-hidden">
              <div className="p-2.5 border-b border-ledger-borderLight bg-ledger-bg/50 space-y-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-ledger-muted absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={partySearch}
                    onChange={(e) => setPartySearch(e.target.value)}
                    placeholder="Search existing shop or mill..."
                    className="w-full rounded-xl border border-ledger-border bg-white pl-8 pr-3 py-2 text-xs font-medium text-ledger-ink focus:outline-none focus:ring-2 focus:ring-ledger-teal"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  {(
                    [
                      { id: "ALL", label: `All (${parties.length})` },
                      {
                        id: "CUSTOMER",
                        label: `Shops (${
                          parties.filter((p) => p.type === "CUSTOMER").length
                        })`,
                      },
                      {
                        id: "VENDOR",
                        label: `Mills (${
                          parties.filter((p) => p.type === "VENDOR").length
                        })`,
                      },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setPartyTypeFilter(t.id)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors ${
                        partyTypeFilter === t.id
                          ? "bg-ledger-teal text-white"
                          : "bg-white border border-ledger-border text-ledger-secondary hover:bg-ledger-elevated"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="max-h-48 overflow-y-auto divide-y divide-ledger-borderLight">
                {loadingParties ? (
                  <div className="py-6 text-center text-xs text-ledger-secondary flex items-center justify-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-ledger-teal" />
                    Loading existing accounts...
                  </div>
                ) : partiesError ? (
                  <div className="p-4 text-center space-y-2">
                    <p className="text-xs font-semibold text-ledger-terracotta">
                      {partiesError}
                    </p>
                    <button
                      type="button"
                      onClick={fetchParties}
                      className="inline-flex items-center gap-1 rounded-lg bg-ledger-tealLight px-3 py-1.5 text-xs font-bold text-ledger-teal"
                    >
                      <RefreshCw className="w-3 h-3" /> Retry
                    </button>
                  </div>
                ) : filteredParties.length === 0 ? (
                  <div className="p-4 text-center space-y-1">
                    <p className="text-xs font-bold text-ledger-ink">
                      {parties.length === 0
                        ? "No saved accounts yet"
                        : "No matching account"}
                    </p>
                    <p className="text-[11px] text-ledger-secondary">
                      Switch to &ldquo;New Entry&rdquo; tab above to type a name directly.
                    </p>
                  </div>
                ) : (
                  filteredParties.map((p) => {
                    const isSelected = p.id === partyId;
                    const bal = p.currentBalancePaise;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setPartyId(p.id);
                          setDirection(p.type === "VENDOR" ? "OUT" : "IN");
                        }}
                        className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors ${
                          isSelected
                            ? "bg-ledger-tealLight"
                            : "bg-white hover:bg-ledger-bg/70"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-ledger-ink truncate">
                              {p.name}
                            </span>
                            <Badge tone={p.type === "VENDOR" ? "gold" : "teal"}>
                              {p.type === "VENDOR" ? "Mill" : "Shop"}
                            </Badge>
                          </div>
                          {p.phone && (
                            <p className="text-[11px] text-ledger-secondary truncate">
                              {p.phone}
                            </p>
                          )}
                        </div>
                        <div className="text-right shrink-0">
                          <p
                            className={`text-xs font-extrabold tabular-nums ${
                              bal > 0
                                ? "text-ledger-terracotta"
                                : bal < 0
                                  ? "text-ledger-green"
                                  : "text-ledger-secondary"
                            }`}
                          >
                            {bal === 0
                              ? "Settled"
                              : `${p.type === "VENDOR" ? "Payable" : "Due"} ${formatINR(Math.abs(bal))}`}
                          </p>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {/* Selected Existing Party Balance + Quick Fill */}
        {selectedParty && (
          <div className="flex items-center justify-between rounded-xl border border-ledger-border bg-ledger-elevated/60 px-3.5 py-2.5">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-ledger-secondary">
                {selectedParty.name} ·{" "}
                {selectedParty.type === "VENDOR"
                  ? "Current Payable"
                  : "Current Udhaar Due"}
              </span>
              <p className="text-base font-bold tabular-nums text-ledger-ink">
                {formatINR(Math.abs(selectedParty.currentBalancePaise))}
              </p>
            </div>
            {selectedParty.currentBalancePaise > 0 && (
              <button
                type="button"
                onClick={() =>
                  setAmountRupees(
                    String(paiseToRupees(selectedParty.currentBalancePaise))
                  )
                }
                className="rounded-lg bg-ledger-tealLight px-3 py-1.5 text-xs font-bold text-ledger-teal hover:bg-ledger-teal hover:text-white transition-colors"
              >
                Fill Full Due
              </button>
            )}
          </div>
        )}

        {/* Payment Direction Checkboxes: Incoming (Received) vs Outgoing (Payable) */}
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-ledger-secondary mb-1.5">
            Payment Type *
          </label>
          <div className="grid grid-cols-2 gap-2.5">
            <label
              className={`cursor-pointer flex items-center gap-2.5 rounded-xl border p-3 transition-all ${
                direction === "IN"
                  ? "border-ledger-teal bg-ledger-tealLight/90 ring-1 ring-ledger-teal/30"
                  : "border-ledger-border bg-white hover:bg-ledger-elevated/40"
              }`}
            >
              <input
                type="checkbox"
                checked={direction === "IN"}
                onChange={() => setDirection("IN")}
                className="w-4 h-4 rounded accent-ledger-teal shrink-0"
              />
              <div className="min-w-0">
                <p className="text-xs font-bold text-ledger-ink flex items-center gap-1">
                  <ArrowDownLeft className="w-3.5 h-3.5 text-ledger-green shrink-0" />
                  Incoming Payment
                </p>
                <p className="text-[11px] text-ledger-secondary">Received</p>
              </div>
            </label>

            <label
              className={`cursor-pointer flex items-center gap-2.5 rounded-xl border p-3 transition-all ${
                direction === "OUT"
                  ? "border-ledger-teal bg-ledger-tealLight/90 ring-1 ring-ledger-teal/30"
                  : "border-ledger-border bg-white hover:bg-ledger-elevated/40"
              }`}
            >
              <input
                type="checkbox"
                checked={direction === "OUT"}
                onChange={() => setDirection("OUT")}
                className="w-4 h-4 rounded accent-ledger-teal shrink-0"
              />
              <div className="min-w-0">
                <p className="text-xs font-bold text-ledger-ink flex items-center gap-1">
                  <ArrowUpRight className="w-3.5 h-3.5 text-ledger-terracotta shrink-0" />
                  Outgoing Payment
                </p>
                <p className="text-[11px] text-ledger-secondary">Payable</p>
              </div>
            </label>
          </div>
        </div>

        {/* Amount */}
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-ledger-secondary mb-1.5">
            Amount (₹)
          </label>
          <div className="relative">
            <span className="absolute left-4 top-1/2 -translate-y-1/2 text-lg font-bold text-ledger-secondary">
              ₹
            </span>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              min="1"
              placeholder="0"
              value={amountRupees}
              onChange={(e) => setAmountRupees(e.target.value)}
              className="w-full rounded-xl border border-ledger-border bg-white pl-9 pr-4 py-3 text-xl font-bold tabular-nums text-ledger-ink focus:outline-none focus:ring-2 focus:ring-ledger-teal"
              required
            />
          </div>
          <div className="flex flex-wrap gap-2 mt-2">
            {quickChips.map((amt) => (
              <button
                key={amt}
                type="button"
                onClick={() => setAmountRupees(String(amt))}
                className="rounded-lg border border-ledger-border bg-ledger-bg px-2.5 py-1 text-xs font-semibold text-ledger-ink hover:bg-ledger-elevated transition-colors"
              >
                + ₹{amt.toLocaleString("en-IN")}
              </button>
            ))}
          </div>
        </div>

        {/* Mode & Date */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-ledger-secondary mb-1.5">
              Payment Mode
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { id: "CASH", label: "Cash", icon: Banknote },
                { id: "UPI", label: "UPI", icon: Smartphone },
                { id: "BANK_TRANSFER", label: "Bank", icon: Building2 },
              ].map((m) => {
                const Icon = m.icon;
                const active = paymentMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPaymentMode(m.id as any)}
                    className={`flex items-center justify-center gap-1 rounded-xl border py-2.5 text-xs font-semibold transition-all ${
                      active
                        ? "bg-ledger-teal text-white border-ledger-teal"
                        : "bg-white text-ledger-secondary border-ledger-border hover:bg-ledger-elevated/50"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-ledger-secondary mb-1.5">
              Date
            </label>
            <input
              type="date"
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
              className="w-full rounded-xl border border-ledger-border bg-white px-3 py-2.5 text-sm font-medium text-ledger-ink focus:outline-none focus:ring-2 focus:ring-ledger-teal"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-ledger-secondary mb-1.5">
            Notes (Optional)
          </label>
          <input
            type="text"
            placeholder="e.g., Received by GPay / Cash counter"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full rounded-xl border border-ledger-border bg-white px-3.5 py-2.5 text-sm text-ledger-ink focus:outline-none focus:ring-2 focus:ring-ledger-teal"
          />
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full flex items-center justify-center gap-2 rounded-2xl bg-ledger-teal hover:bg-ledger-tealDark disabled:opacity-60 text-white font-bold py-3.5 text-sm shadow-sm transition-colors"
        >
          <Check className="w-4 h-4" />
          {submitting
            ? "Saving..."
            : direction === "OUT"
              ? "Save Outgoing Payment (Payable)"
              : "Save Incoming Payment (Received)"}
        </button>
      </form>
    </Modal>
  );
}
