"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  FileText,
  Plus,
  Search,
  MessageCircle,
  ChevronRight,
  Trash2,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import {
  DeleteInvoiceConfirmModal,
  InvoiceDeleteTarget,
} from "@/components/invoices/DeleteInvoiceConfirmModal";
import { formatDateIN, formatINR } from "@/lib/money";
import { buildWhatsAppInvoiceText, buildWhatsAppUrl } from "@/lib/whatsapp";

interface InvoiceRow {
  id: number;
  invoiceNumber: string;
  customerName: string;
  customerPhone: string;
  invoiceDate: string;
  saleType?: string;
  subtotalPaise: number;
  discountPaise: number;
  totalAmountPaise: number;
  paidAmountPaise: number;
  paymentStatus: string;
  items: {
    id: number;
    productName: string;
    quantity: number;
    unitType?: string;
    ratePaise: number;
    totalPaise: number;
  }[];
}

export default function InvoicesPage() {
  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [shopName, setShopName] = useState("जैन एंटरप्राइजेज़");
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | "PAID" | "PARTIAL" | "UNPAID"
  >("ALL");
  const [typeFilter, setTypeFilter] = useState<"ALL" | "WHOLESALE" | "RETAIL">(
    "ALL"
  );
  const [invoiceToDelete, setInvoiceToDelete] =
    useState<InvoiceDeleteTarget | null>(null);

  const loadInvoices = useCallback(async () => {
    try {
      const [res, profRes] = await Promise.all([
        fetch("/api/invoices", { cache: "no-store" }),
        fetch("/api/shop-profile", { cache: "no-store" }),
      ]);
      if (res.ok) {
        const d = await res.json();
        setInvoices(d.invoices || []);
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
    loadInvoices();
    const profileHandler = (ev: Event) => {
      const custom = ev as CustomEvent<{ name?: string }>;
      if (custom.detail?.name) setShopName(custom.detail.name);
    };
    window.addEventListener("atta-shop-profile-updated", profileHandler);
    const dataHandler = () => loadInvoices();
    window.addEventListener("atta-data-updated", dataHandler);
    return () => {
      window.removeEventListener("atta-shop-profile-updated", profileHandler);
      window.removeEventListener("atta-data-updated", dataHandler);
    };
  }, [loadInvoices]);

  const filtered = useMemo(() => {
    return invoices.filter((inv) => {
      const invType = (inv.saleType || "WHOLESALE").toUpperCase();
      if (typeFilter !== "ALL" && invType !== typeFilter) return false;
      if (statusFilter !== "ALL" && inv.paymentStatus !== statusFilter)
        return false;
      const q = search.trim().toLowerCase();
      if (!q) return true;
      return (
        inv.customerName.toLowerCase().includes(q) ||
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.customerPhone.includes(q)
      );
    });
  }, [invoices, search, statusFilter, typeFilter]);

  const originUrl =
    typeof window !== "undefined" ? window.location.origin : undefined;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-ledger-ink tracking-tight">
            Sales Invoices (Wholesale & Retail)
          </h1>
          <p className="text-xs text-ledger-secondary mt-0.5">
            All wholesale (katta) & retail (bag) bills synced with Total Earnings
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/retail"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-ledger-teal/35 bg-ledger-tealLight hover:bg-ledger-teal hover:text-white px-3.5 py-2.5 text-xs font-bold text-ledger-teal transition-colors"
          >
            <Plus className="w-4 h-4" />
            Retail Sale
          </Link>
          <Link
            href="/invoices/new"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-ledger-teal hover:bg-ledger-tealDark px-4 py-2.5 text-xs font-bold text-white shadow-sm transition-colors"
          >
            <Plus className="w-4 h-4" />
            New Invoice
          </Link>
        </div>
      </div>

      {/* Search + Type & Status Filter */}
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-ledger-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search shop/customer name, phone, or INV/RET-#..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-2xl border border-ledger-border bg-ledger-surface pl-10 pr-4 py-2.5 text-sm"
            />
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
            {(["ALL", "WHOLESALE", "RETAIL"] as const).map((tp) => (
              <button
                key={tp}
                type="button"
                onClick={() => setTypeFilter(tp)}
                className={`shrink-0 rounded-full px-3.5 py-2 text-xs font-bold border ${
                  typeFilter === tp
                    ? "bg-ledger-ink text-white border-ledger-ink"
                    : "bg-ledger-surface text-ledger-secondary border-ledger-border"
                }`}
              >
                {tp === "ALL"
                  ? "All Types"
                  : tp === "WHOLESALE"
                    ? "Wholesale"
                    : "Retail"}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          {(["ALL", "PAID", "PARTIAL", "UNPAID"] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold border ${
                statusFilter === st
                  ? "bg-ledger-teal text-white border-ledger-teal"
                  : "bg-ledger-surface text-ledger-secondary border-ledger-border"
              }`}
            >
              {st === "ALL" ? "All Status" : st}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="space-y-3 animate-pulse">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-24 rounded-[20px] bg-ledger-surface" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <Card className="p-8 text-center">
          <FileText className="w-10 h-10 text-ledger-muted mx-auto mb-2" />
          <p className="text-sm font-bold text-ledger-ink">
            No matching invoices found
          </p>
          <Link
            href="/invoices/new"
            className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-ledger-teal hover:bg-ledger-tealDark px-4 py-2 text-xs font-bold text-white transition-colors"
          >
            <Plus className="w-4 h-4" /> Create First Bill
          </Link>
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map((inv) => {
            const duePaise = Math.max(
              0,
              inv.totalAmountPaise - inv.paidAmountPaise
            );
            const waText = buildWhatsAppInvoiceText({
              invoiceId: inv.id,
              invoiceNumber: inv.invoiceNumber,
              customerName: inv.customerName,
              customerPhone: inv.customerPhone,
              invoiceDate: inv.invoiceDate,
              saleType: inv.saleType,
              items: inv.items,
              subtotalPaise: inv.subtotalPaise,
              discountPaise: inv.discountPaise,
              totalAmountPaise: inv.totalAmountPaise,
              paidAmountPaise: inv.paidAmountPaise,
              paymentStatus: inv.paymentStatus,
              originUrl,
              businessName: shopName,
            });
            const waUrl = buildWhatsAppUrl(inv.customerPhone, waText);

            return (
              <Card key={inv.id} className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <Link href={`/invoices/${inv.id}`} className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base font-bold text-ledger-ink">
                        {inv.customerName}
                      </h3>
                      {inv.saleType === "RETAIL" && (
                        <Badge tone="teal">RETAIL</Badge>
                      )}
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
                    <p className="text-xs text-ledger-secondary mt-0.5">
                      {inv.invoiceNumber} · {formatDateIN(inv.invoiceDate)} ·{" "}
                      {inv.items.length} item(s)
                    </p>
                  </Link>

                  <div className="text-right shrink-0">
                    <p className="text-lg font-extrabold tabular-nums text-ledger-ink">
                      {formatINR(inv.totalAmountPaise)}
                    </p>
                    {duePaise > 0 && (
                      <p className="text-[11px] font-semibold text-ledger-terracotta">
                        Due: {formatINR(duePaise)}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 mt-3 pt-3 border-t border-ledger-borderLight">
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-full bg-ledger-greenLight border border-ledger-green/25 px-3 py-1.5 text-xs font-bold text-ledger-green hover:bg-ledger-green hover:text-white transition-colors"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    Send on WhatsApp
                  </a>
                  <div className="flex items-center gap-2">
                    <Link
                      href={`/invoices/${inv.id}`}
                      className="inline-flex items-center gap-1 text-xs font-bold text-ledger-teal hover:underline"
                    >
                      View / Download PDF <ChevronRight className="w-4 h-4" />
                    </Link>
                    <button
                      type="button"
                      onClick={() =>
                        setInvoiceToDelete({
                          id: inv.id,
                          invoiceNumber: inv.invoiceNumber,
                          customerName: inv.customerName,
                          totalAmountPaise: inv.totalAmountPaise,
                        })
                      }
                      aria-label={`Delete invoice ${inv.invoiceNumber}`}
                      title="Delete invoice"
                      className="rounded-xl border border-ledger-terracotta/30 bg-ledger-terracottaLight/60 p-1.5 text-ledger-terracotta hover:bg-ledger-terracotta hover:text-white transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <DeleteInvoiceConfirmModal
        invoice={invoiceToDelete}
        onClose={() => setInvoiceToDelete(null)}
        onDeleted={loadInvoices}
      />
    </div>
  );
}

