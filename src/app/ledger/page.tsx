"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  Search,
  MessageCircle,
  IndianRupee,
  Clock,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { PaymentModal, SimpleParty } from "@/components/ledger/PaymentModal";
import { formatINR, formatRelativeDate } from "@/lib/money";
import { buildWhatsAppReminderText, buildWhatsAppUrl } from "@/lib/whatsapp";

interface PartyRow {
  id: number;
  name: string;
  type: "CUSTOMER" | "VENDOR";
  phone: string;
  address: string;
  currentBalancePaise: number;
  lastTransactionAt: string | null;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase() || "?";
}

export default function LedgerPage() {
  const [parties, setParties] = useState<PartyRow[]>([]);
  const [shopName, setShopName] = useState("जैन एंटरप्राइजेज़");
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"CUSTOMER" | "VENDOR">("CUSTOMER");
  const [search, setSearch] = useState("");
  const [dueFilter, setDueFilter] = useState<"ALL" | "DUE" | "SETTLED">("ALL");

  const [paymentParty, setPaymentParty] = useState<SimpleParty | null>(null);
  const [paymentOpen, setPaymentOpen] = useState(false);

  const loadParties = useCallback(async () => {
    try {
      const [res, profRes] = await Promise.all([
        fetch("/api/parties", { cache: "no-store" }),
        fetch("/api/shop-profile", { cache: "no-store" }),
      ]);
      if (res.ok) {
        const d = await res.json();
        setParties(d.parties || []);
      }
      if (profRes.ok) {
        const p = await profRes.json();
        if (p.shopProfile?.name) setShopName(p.shopProfile.name);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadParties();
    const handler = () => loadParties();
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
  }, [loadParties]);

  const tabParties = useMemo(
    () => parties.filter((p) => p.type === tab),
    [parties, tab]
  );

  const totalBalancePaise = useMemo(
    () =>
      tabParties
        .filter((p) => p.currentBalancePaise > 0)
        .reduce((s, p) => s + p.currentBalancePaise, 0),
    [tabParties]
  );

  const filtered = useMemo(() => {
    return tabParties.filter((p) => {
      if (dueFilter === "DUE" && p.currentBalancePaise <= 0) return false;
      if (dueFilter === "SETTLED" && p.currentBalancePaise !== 0) return false;
      const q = search.trim().toLowerCase();
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.phone.includes(q) ||
        p.address.toLowerCase().includes(q)
      );
    });
  }, [tabParties, search, dueFilter]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-ledger-ink tracking-tight">
            Khata Ledger
          </h1>
          <p className="text-xs text-ledger-secondary mt-0.5">
            Track small shop Udhaar receivables & flour mill payables
          </p>
        </div>
        <div>
          <button
            type="button"
            onClick={() => {
              setPaymentParty(null);
              setPaymentOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-ledger-teal hover:bg-ledger-tealDark px-4 py-2.5 text-xs font-bold text-white shadow-sm transition-colors"
          >
            <IndianRupee className="w-4 h-4" />
            Record Pay
          </button>
        </div>
      </div>

      {/* StoreLedger-Style Tabs + Summary Banner */}
      <Card variant="teal" className="p-4 sm:p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="inline-flex rounded-2xl bg-black/20 p-1">
            <button
              type="button"
              onClick={() => setTab("CUSTOMER")}
              className={`rounded-xl px-4 py-2 text-xs font-bold transition-all ${
                tab === "CUSTOMER"
                  ? "bg-white text-ledger-teal shadow-sm"
                  : "text-white/80 hover:text-white"
              }`}
            >
              Small Shops
            </button>
            <button
              type="button"
              onClick={() => setTab("VENDOR")}
              className={`rounded-xl px-4 py-2 text-xs font-bold transition-all ${
                tab === "VENDOR"
                  ? "bg-white text-ledger-teal shadow-sm"
                  : "text-white/80 hover:text-white"
              }`}
            >
              Flour Mills (Payables)
            </button>
          </div>

          <div className="sm:text-right">
            <p className="text-[11px] uppercase tracking-wider text-white/75 font-semibold">
              {tab === "CUSTOMER"
                ? "Total You Will Get (Receivable)"
                : "Total You Will Give (Payable)"}
            </p>
            <p className="text-2xl sm:text-3xl font-extrabold tabular-nums">
              {formatINR(totalBalancePaise)}
            </p>
          </div>
        </div>
      </Card>

      {/* Search & Filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-ledger-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder={`Search ${tab === "CUSTOMER" ? "shop" : "mill"} name or phone...`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-2xl border border-ledger-border bg-ledger-surface pl-10 pr-4 py-2.5 text-sm"
          />
        </div>
        <div className="flex items-center gap-1.5">
          {[
            { id: "ALL", label: "All" },
            { id: "DUE", label: tab === "CUSTOMER" ? "Due" : "Payable" },
            { id: "SETTLED", label: "Settled" },
          ].map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setDueFilter(c.id as any)}
              className={`rounded-full px-3.5 py-2 text-xs font-bold border ${
                dueFilter === c.id
                  ? "bg-ledger-teal text-white border-ledger-teal"
                  : "bg-ledger-surface text-ledger-secondary border-ledger-border"
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {/* StoreLedger CustomerCard List */}
      {loading ? (
        <div className="space-y-3 animate-pulse">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-20 rounded-[20px] bg-ledger-surface" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <Card className="p-8 text-center">
          <BookOpen className="w-10 h-10 text-ledger-muted mx-auto mb-2" />
          <p className="text-sm font-bold text-ledger-ink">
            No {tab === "CUSTOMER" ? "shops" : "mills"} match your filter
          </p>
        </Card>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((party) => {
            const hasDue = party.currentBalancePaise > 0;
            const hasAdvance = party.currentBalancePaise < 0;
            const waUrl = buildWhatsAppUrl(
              party.phone,
              buildWhatsAppReminderText({
                partyName: party.name,
                balancePaise: party.currentBalancePaise,
                partyType: party.type,
                businessName: shopName,
              })
            );

            return (
              <Card
                key={party.id}
                className="relative overflow-hidden p-3.5 sm:p-4 flex items-center justify-between gap-3 hover:border-ledger-teal/40 transition-colors"
              >
                {/* Quiet Ledger Left Status Indicator Strip */}
                <div
                  className={`absolute left-0 top-0 bottom-0 w-1.5 ${
                    hasDue
                      ? "bg-ledger-terracotta"
                      : hasAdvance
                      ? "bg-ledger-green"
                      : "bg-ledger-border"
                  }`}
                />

                <Link
                  href={`/ledger/${party.id}`}
                  className="flex items-center gap-3 min-w-0 flex-1 pl-2"
                >
                  {/* Squircle Avatar */}
                  <div className="w-11 h-11 rounded-2xl bg-ledger-elevated border border-ledger-border flex items-center justify-center text-sm font-extrabold text-ledger-ink shrink-0">
                    {getInitials(party.name)}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm sm:text-base font-bold text-ledger-ink truncate">
                      {party.name}
                    </p>
                    <p className="text-[11px] text-ledger-secondary flex items-center gap-1.5 mt-0.5">
                      <Clock className="w-3 h-3 text-ledger-muted" />
                      <span>{formatRelativeDate(party.lastTransactionAt)}</span>
                      {party.phone && (
                        <>
                          <span>·</span>
                          <span>{party.phone}</span>
                        </>
                      )}
                    </p>
                  </div>
                </Link>

                <div className="flex flex-col items-end gap-1.5 shrink-0">
                  <Link
                    href={`/ledger/${party.id}`}
                    className={`text-base sm:text-lg font-extrabold tabular-nums ${
                      hasDue
                        ? "text-ledger-terracotta"
                        : hasAdvance
                        ? "text-ledger-green"
                        : "text-ledger-muted"
                    }`}
                  >
                    {formatINR(Math.abs(party.currentBalancePaise))}
                  </Link>

                  <div className="flex items-center gap-1.5">
                    {hasDue && party.type === "CUSTOMER" && (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-full bg-ledger-greenLight border border-ledger-green/25 px-2.5 py-0.5 text-[11px] font-bold text-ledger-green hover:bg-ledger-green hover:text-white transition-colors"
                      >
                        <MessageCircle className="w-3 h-3" />
                        Remind
                      </a>
                    )}
                    {hasDue ? (
                      <button
                        type="button"
                        onClick={() => {
                          setPaymentParty(party);
                          setPaymentOpen(true);
                        }}
                        className="rounded-full bg-ledger-tealLight border border-ledger-teal/25 px-2.5 py-0.5 text-[11px] font-bold text-ledger-teal hover:bg-ledger-teal hover:text-white transition-colors"
                      >
                        {party.type === "CUSTOMER" ? "Receive" : "Pay"}
                      </button>
                    ) : (
                      <Badge tone={hasAdvance ? "green" : "neutral"}>
                        {hasAdvance ? "Advance" : "Settled"}
                      </Badge>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <PaymentModal
        open={paymentOpen}
        onClose={() => setPaymentOpen(false)}
        initialParty={paymentParty}
        defaultDirection={tab === "VENDOR" ? "OUT" : "IN"}
        onSuccess={loadParties}
      />
    </div>
  );
}

