"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Phone,
  MessageCircle,
  IndianRupee,
  FileText,
  Truck,
  ArrowDownLeft,
  ArrowUpRight,
  Trash2,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { PaymentModal } from "@/components/ledger/PaymentModal";
import {
  DeletePurchaseConfirmModal,
  PurchaseDetailModal,
  PurchaseRecord,
} from "@/components/purchases/PurchaseDetailModal";
import {
  DeleteInvoiceConfirmModal,
  InvoiceDeleteTarget,
} from "@/components/invoices/DeleteInvoiceConfirmModal";
import { formatDateIN, formatINR } from "@/lib/money";
import { buildWhatsAppReminderText, buildWhatsAppUrl } from "@/lib/whatsapp";

interface PartyDetailResponse {
  party: {
    id: number;
    name: string;
    type: "CUSTOMER" | "VENDOR";
    phone: string;
    address: string;
    gstin: string;
    notes: string;
    currentBalancePaise: number;
    openingBalancePaise: number;
  };
  invoices: any[];
  purchases: any[];
  payments: any[];
}

export default function PartyDetailPage() {
  const params = useParams();
  const id = params?.id as string;

  const [data, setData] = useState<PartyDetailResponse | null>(null);
  const [shopName, setShopName] = useState("जैन एंटरप्राइजेज़");
  const [loading, setLoading] = useState(true);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [detailPurchase, setDetailPurchase] = useState<PurchaseRecord | null>(
    null
  );
  const [purchaseToDelete, setPurchaseToDelete] =
    useState<PurchaseRecord | null>(null);
  const [invoiceToDelete, setInvoiceToDelete] =
    useState<InvoiceDeleteTarget | null>(null);

  const loadParty = useCallback(async () => {
    try {
      const [res, profRes] = await Promise.all([
        fetch(`/api/parties/${id}`, { cache: "no-store" }),
        fetch("/api/shop-profile", { cache: "no-store" }),
      ]);
      if (res.ok) {
        const json = await res.json();
        setData(json);
      }
      if (profRes.ok) {
        const p = await profRes.json();
        if (p.shopProfile?.name) setShopName(p.shopProfile.name);
      }
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadParty();
    const dataHandler = () => loadParty();
    const profileHandler = (ev: Event) => {
      const custom = ev as CustomEvent<{ name?: string }>;
      if (custom.detail?.name) setShopName(custom.detail.name);
    };
    window.addEventListener("atta-data-updated", dataHandler);
    window.addEventListener("atta-shop-profile-updated", profileHandler);
    return () => {
      window.removeEventListener("atta-data-updated", dataHandler);
      window.removeEventListener("atta-shop-profile-updated", profileHandler);
    };
  }, [loadParty]);

  const timeline = useMemo(() => {
    if (!data) return [];
    const items: Array<{
      key: string;
      kind: "INVOICE" | "PURCHASE" | "PAYMENT";
      title: string;
      subtitle: string;
      date: string;
      amountPaise: number;
      status?: string;
      href?: string;
      direction?: string;
      purchase?: PurchaseRecord;
      invoice?: InvoiceDeleteTarget;
    }> = [];

    for (const inv of data.invoices) {
      items.push({
        key: `inv-${inv.id}`,
        kind: "INVOICE",
        title: `Sales Bill ${inv.invoiceNumber}`,
        subtitle: inv.notes || "Wholesale flour supply",
        date: inv.invoiceDate,
        amountPaise: inv.totalAmountPaise,
        status: inv.paymentStatus,
        href: `/invoices/${inv.id}`,
        invoice: {
          id: inv.id,
          invoiceNumber: inv.invoiceNumber,
          customerName: inv.customerName || data.party.name,
          totalAmountPaise: inv.totalAmountPaise,
        },
      });
    }

    for (const pur of data.purchases) {
      items.push({
        key: `pur-${pur.id}`,
        kind: "PURCHASE",
        title: `Mill Purchase ${pur.invoiceNumber}`,
        subtitle: pur.notes || "Incoming stock bill",
        date: pur.purchaseDate,
        amountPaise: pur.totalAmountPaise,
        status: pur.paymentStatus,
        purchase: pur,
      });
    }

    for (const pay of data.payments) {
      items.push({
        key: `pay-${pay.id}`,
        kind: "PAYMENT",
        title:
          pay.direction === "IN"
            ? `Payment Received (${pay.paymentMode})`
            : `Payment Paid (${pay.paymentMode})`,
        subtitle: pay.notes || "Khata settlement",
        date: pay.paymentDate,
        amountPaise: pay.amountPaise,
        direction: pay.direction,
      });
    }

    return items.sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
    );
  }, [data]);

  if (loading) {
    return <div className="h-72 rounded-[20px] bg-ledger-surface animate-pulse" />;
  }

  if (!data?.party) {
    return (
      <Card className="p-8 text-center">
        <p className="font-bold text-ledger-ink">Account not found</p>
        <Link
          href="/ledger"
          className="mt-2 inline-block text-sm font-bold text-ledger-teal"
        >
          ← Back to Khata
        </Link>
      </Card>
    );
  }

  const { party } = data;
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
    <div className="space-y-5 max-w-3xl mx-auto">
      <div className="flex items-center gap-3">
        <Link
          href="/ledger"
          className="rounded-xl border border-ledger-border bg-ledger-surface p-2 text-ledger-ink hover:bg-ledger-elevated"
        >
          <ArrowLeft className="w-4 h-4" />
        </Link>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-extrabold text-ledger-ink truncate">
              {party.name}
            </h1>
            <Badge tone={party.type === "CUSTOMER" ? "teal" : "gold"}>
              {party.type === "CUSTOMER" ? "Small Shop" : "Flour Mill"}
            </Badge>
          </div>
          <p className="text-xs text-ledger-secondary">
            {party.phone || "No phone"} {party.address ? `· ${party.address}` : ""}
          </p>
        </div>
      </div>

      {/* Balance Summary Card */}
      <Card variant="teal" className="p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-white/75">
              {party.currentBalancePaise > 0
                ? party.type === "CUSTOMER"
                  ? "Pending Udhaar (You Will Get)"
                  : "Pending Payable (You Will Give)"
                : party.currentBalancePaise < 0
                ? "Advance Balance"
                : "Account Settled"}
            </p>
            <p className="text-3xl font-extrabold tabular-nums mt-1">
              {formatINR(Math.abs(party.currentBalancePaise))}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setPaymentOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-ledger-tealDark hover:bg-[#172554] border border-white/35 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition-colors"
            >
              <IndianRupee className="w-4 h-4" />
              {party.type === "CUSTOMER" ? "Receive Payment" : "Pay Supplier"}
            </button>

            {party.phone && (
              <>
                <a
                  href={`tel:${party.phone}`}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 hover:bg-white/25 px-3 py-2.5 text-xs font-bold text-white"
                >
                  <Phone className="w-3.5 h-3.5" /> Call
                </a>
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#25D366] hover:opacity-90 px-3.5 py-2.5 text-xs font-bold text-white"
                >
                  <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                </a>
              </>
            )}
          </div>
        </div>
      </Card>

      {/* Transaction History */}
      <Card className="p-4 sm:p-5">
        <h2 className="text-base font-bold text-ledger-ink mb-3">
          Complete Khata History
        </h2>
        {timeline.length === 0 ? (
          <p className="text-xs text-ledger-secondary py-6 text-center">
            No bills or payments recorded yet.
          </p>
        ) : (
          <div className="space-y-2.5">
            {timeline.map((entry) => {
              const isPayment = entry.kind === "PAYMENT";
              const content = (
                <div className="flex items-center justify-between gap-3 rounded-2xl border border-ledger-borderLight bg-white/80 p-3.5 hover:border-ledger-teal/40 transition-colors">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        isPayment
                          ? "bg-ledger-greenLight text-ledger-green"
                          : "bg-ledger-terracottaLight text-ledger-terracotta"
                      }`}
                    >
                      {entry.kind === "INVOICE" ? (
                        <FileText className="w-4 h-4" />
                      ) : entry.kind === "PURCHASE" ? (
                        <Truck className="w-4 h-4" />
                      ) : entry.direction === "IN" ? (
                        <ArrowDownLeft className="w-4 h-4" />
                      ) : (
                        <ArrowUpRight className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-ledger-ink truncate">
                        {entry.title}
                      </p>
                      <p className="text-[11px] text-ledger-secondary truncate">
                        {formatDateIN(entry.date)} · {entry.subtitle}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <div className="text-right">
                      <p
                        className={`text-sm font-extrabold tabular-nums ${
                          isPayment
                            ? "text-ledger-green"
                            : "text-ledger-terracotta"
                        }`}
                      >
                        {isPayment ? "-" : "+"}
                        {formatINR(entry.amountPaise)}
                      </p>
                      {entry.status && (
                        <Badge
                          tone={
                            entry.status === "PAID"
                              ? "green"
                              : entry.status === "PARTIAL"
                              ? "gold"
                              : "terracotta"
                          }
                        >
                          {entry.status}
                        </Badge>
                      )}
                    </div>

                    {entry.purchase && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPurchaseToDelete(entry.purchase || null);
                        }}
                        aria-label={`Delete purchase ${entry.purchase.invoiceNumber || entry.purchase.id}`}
                        title="Delete purchase entry"
                        className="rounded-xl border border-ledger-terracotta/30 bg-ledger-terracottaLight/60 p-1.5 text-ledger-terracotta hover:bg-ledger-terracotta hover:text-white transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {entry.invoice && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setInvoiceToDelete(entry.invoice || null);
                        }}
                        aria-label={`Delete invoice ${entry.invoice.invoiceNumber}`}
                        title="Delete sales invoice"
                        className="rounded-xl border border-ledger-terracotta/30 bg-ledger-terracottaLight/60 p-1.5 text-ledger-terracotta hover:bg-ledger-terracotta hover:text-white transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );

              if (entry.href) {
                return (
                  <Link key={entry.key} href={entry.href} className="block">
                    {content}
                  </Link>
                );
              }
              if (entry.purchase) {
                return (
                  <div
                    key={entry.key}
                    role="button"
                    tabIndex={0}
                    onClick={() => setDetailPurchase(entry.purchase || null)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setDetailPurchase(entry.purchase || null);
                      }
                    }}
                    className="cursor-pointer"
                  >
                    {content}
                  </div>
                );
              }
              return <div key={entry.key}>{content}</div>;
            })}
          </div>
        )}
      </Card>

      <PaymentModal
        open={paymentOpen}
        onClose={() => setPaymentOpen(false)}
        initialParty={party}
        onSuccess={loadParty}
      />

      <PurchaseDetailModal
        purchase={detailPurchase}
        onClose={() => setDetailPurchase(null)}
        onRequestDelete={(p) => {
          setDetailPurchase(null);
          setPurchaseToDelete(p);
        }}
      />

      <DeletePurchaseConfirmModal
        purchase={purchaseToDelete}
        onClose={() => setPurchaseToDelete(null)}
        onDeleted={loadParty}
      />

      <DeleteInvoiceConfirmModal
        invoice={invoiceToDelete}
        onClose={() => setInvoiceToDelete(null)}
        onDeleted={loadParty}
      />
    </div>
  );
}

