"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  BookOpen,
  Download,
  MessageCircle,
  Printer,
  Share2,
  Trash2,
  Wheat,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/ToastProvider";
import { DeleteInvoiceConfirmModal } from "@/components/invoices/DeleteInvoiceConfirmModal";
import { formatDateIN, formatINR } from "@/lib/money";
import {
  BUSINESS_INFO,
  buildWhatsAppInvoiceText,
  buildWhatsAppUrl,
} from "@/lib/whatsapp";
import {
  downloadInvoicePdf,
  generateInvoicePngBlob,
} from "@/lib/invoice-pdf";

interface InvoiceDetail {
  id: number;
  invoiceNumber: string;
  partyId: number | null;
  customerName: string;
  customerPhone: string;
  invoiceDate: string;
  subtotalPaise: number;
  discountPaise: number;
  previousBalancePaise: number;
  totalAmountPaise: number;
  paidAmountPaise: number;
  paymentStatus: string;
  saleType?: string;
  notes: string;
  items: {
    id: number;
    productName: string;
    brand: string;
    bagWeightKg: number;
    unitType?: string;
    bagsPerKatta?: number;
    quantity: number;
    ratePaise: number;
    totalPaise: number;
  }[];
}

export default function InvoiceDetailPage() {
  const params = useParams();
  const router = useRouter();
  const id = params?.id as string;
  const { showToast } = useToast();
  const invoiceRef = useRef<HTMLDivElement>(null);

  const [invoice, setInvoice] = useState<InvoiceDetail | null>(null);
  const [partyAddress, setPartyAddress] = useState("");
  const [shopProfile, setShopProfile] = useState({
    name: BUSINESS_INFO.name,
    address: BUSINESS_INFO.address,
    phone: BUSINESS_INFO.phone,
  });
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);

  const loadInvoice = useCallback(async () => {
    try {
      const [invRes, profRes] = await Promise.all([
        fetch(`/api/invoices/${id}`, { cache: "no-store" }),
        fetch("/api/shop-profile", { cache: "no-store" }),
      ]);
      if (invRes.ok) {
        const d = await invRes.json();
        setInvoice(d.invoice);
        setPartyAddress(d.party?.address || "");
      }
      if (profRes.ok) {
        const p = await profRes.json();
        if (p.shopProfile) setShopProfile(p.shopProfile);
      }
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadInvoice();
    const handler = (ev: Event) => {
      const custom = ev as CustomEvent<{
        name: string;
        address: string;
        phone: string;
      }>;
      if (custom.detail?.name) setShopProfile(custom.detail);
    };
    window.addEventListener("atta-shop-profile-updated", handler);
    return () =>
      window.removeEventListener("atta-shop-profile-updated", handler);
  }, [loadInvoice]);

  if (loading) {
    return <div className="h-96 rounded-[20px] bg-ledger-surface animate-pulse" />;
  }

  if (!invoice) {
    return (
      <Card className="p-8 text-center">
        <p className="text-base font-bold text-ledger-ink">Invoice not found</p>
        <Link
          href="/invoices"
          className="mt-3 inline-block text-sm font-bold text-ledger-teal hover:underline"
        >
          ← Back to Invoices
        </Link>
      </Card>
    );
  }

  const originUrl =
    typeof window !== "undefined" ? window.location.origin : undefined;

  const isRetail =
    String(invoice.saleType || "WHOLESALE").toUpperCase() === "RETAIL";

  const waText = buildWhatsAppInvoiceText({
    invoiceId: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    customerName: invoice.customerName,
    customerPhone: invoice.customerPhone,
    invoiceDate: invoice.invoiceDate,
    saleType: invoice.saleType,
    items: invoice.items,
    subtotalPaise: invoice.subtotalPaise,
    discountPaise: invoice.discountPaise,
    totalAmountPaise: invoice.totalAmountPaise,
    paidAmountPaise: invoice.paidAmountPaise,
    paymentStatus: invoice.paymentStatus,
    originUrl,
    businessName: shopProfile.name,
  });

  const waUrl = buildWhatsAppUrl(invoice.customerPhone, waText);

  const handleDownloadPdf = async () => {
    if (!invoiceRef.current) return;
    setBusyAction("pdf");
    try {
      await downloadInvoicePdf(invoiceRef.current, invoice.invoiceNumber);
      showToast({
        title: "PDF Downloaded",
        description: `${invoice.invoiceNumber}.pdf saved`,
      });
    } catch (err: any) {
      showToast({
        title: "PDF Export Failed",
        description: err?.message,
        variant: "error",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleNativeShare = async () => {
    if (!invoiceRef.current) return;
    setBusyAction("share");
    try {
      const pngBlob = await generateInvoicePngBlob(invoiceRef.current);
      const file = new File([pngBlob], `${invoice.invoiceNumber}.png`, {
        type: "image/png",
      });

      if (
        typeof navigator !== "undefined" &&
        navigator.canShare &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({
          title: `Invoice ${invoice.invoiceNumber}`,
          text: waText,
          files: [file],
        });
      } else if (typeof navigator !== "undefined" && navigator.share) {
        await navigator.share({
          title: `Invoice ${invoice.invoiceNumber}`,
          text: waText,
          url: window.location.href,
        });
      } else {
        // Fallback: download PNG image
        const url = URL.createObjectURL(pngBlob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${invoice.invoiceNumber}.png`;
        a.click();
        URL.revokeObjectURL(url);
        showToast({
          title: "Invoice Image Downloaded",
          description: "Attach the downloaded PNG directly in WhatsApp!",
        });
      }
    } catch (err: any) {
      if (err?.name !== "AbortError") {
        showToast({
          title: "Share Cancelled",
          description: err?.message,
          variant: "error",
        });
      }
    } finally {
      setBusyAction(null);
    }
  };

  const balanceDue = Math.max(
    0,
    invoice.totalAmountPaise - invoice.paidAmountPaise
  );

  const totalUnits = invoice.items.reduce((s, it) => s + it.quantity, 0);
  const totalKg = invoice.items.reduce(
    (s, it) => s + it.quantity * it.bagWeightKg,
    0
  );

  return (
    <div className="space-y-4 max-w-3xl mx-auto">
      {/* Top Action Bar */}
      <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Link
            href="/invoices"
            className="rounded-xl border border-ledger-border bg-ledger-surface p-2 text-ledger-ink hover:bg-ledger-elevated"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <h1 className="text-lg font-extrabold text-ledger-ink">
              {invoice.invoiceNumber}
            </h1>
            <p className="text-xs text-ledger-secondary">
              {invoice.customerName}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#25D366] hover:opacity-90 px-4 py-2.5 text-xs font-extrabold text-white shadow-sm"
          >
            <MessageCircle className="w-4 h-4" />
            Send on WhatsApp
          </a>

          <button
            type="button"
            onClick={handleNativeShare}
            disabled={busyAction !== null}
            className="inline-flex items-center gap-1.5 rounded-xl bg-ledger-teal hover:bg-ledger-tealDark px-3.5 py-2.5 text-xs font-bold text-white shadow-sm"
          >
            <Share2 className="w-4 h-4" />
            {busyAction === "share" ? "Preparing..." : "Share Image"}
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={busyAction !== null}
            className="inline-flex items-center gap-1.5 rounded-xl border border-ledger-border bg-ledger-surface hover:bg-ledger-elevated px-3.5 py-2.5 text-xs font-bold text-ledger-ink"
          >
            <Download className="w-4 h-4" />
            {busyAction === "pdf" ? "Exporting..." : "PDF"}
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-ledger-border bg-ledger-surface hover:bg-ledger-elevated px-3.5 py-2.5 text-xs font-bold text-ledger-ink"
          >
            <Printer className="w-4 h-4" />
            Print
          </button>

          <Link
            href={invoice.partyId ? `/ledger/${invoice.partyId}` : "/ledger"}
            className="inline-flex items-center gap-1.5 rounded-xl border border-ledger-teal/30 bg-ledger-tealLight hover:bg-ledger-teal hover:text-white px-3.5 py-2.5 text-xs font-bold text-ledger-teal transition-colors"
          >
            <BookOpen className="w-4 h-4" />
            Khata
          </Link>

          <button
            type="button"
            onClick={() => setDeleteOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-ledger-terracotta/35 bg-ledger-terracottaLight/70 hover:bg-ledger-terracotta hover:text-white px-3.5 py-2.5 text-xs font-bold text-ledger-terracotta transition-colors"
          >
            <Trash2 className="w-4 h-4" />
            Delete
          </button>
        </div>
      </div>

      {/* Printable Clean Invoice Card */}
      <div
        ref={invoiceRef}
        className="print-only-area rounded-[24px] border border-ledger-border bg-white p-6 sm:p-8 shadow-card text-[#161B18]"
      >
        {/* Business Header */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b-2 border-[#1D4ED8]">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#1D4ED8] text-white flex items-center justify-center shrink-0">
              <Wheat className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl font-extrabold text-[#161B18] tracking-tight">
                {shopProfile.name}
              </h2>
              {shopProfile.address && (
                <p className="text-xs text-[#5C5950] mt-0.5">
                  {shopProfile.address}
                </p>
              )}
              {shopProfile.phone && (
                <p className="text-xs font-semibold text-[#1D4ED8] mt-0.5">
                  Ph: {shopProfile.phone}
                </p>
              )}
            </div>
          </div>

          <div className="sm:text-right">
            <p className="text-[11px] font-bold uppercase tracking-widest text-[#8C887C]">
              {isRetail ? "Retail Bill" : "Wholesale Supply Bill"}
            </p>
            <p className="text-lg font-extrabold text-[#1D4ED8]">
              {invoice.invoiceNumber}
            </p>
            <p className="text-xs text-[#5C5950]">
              Date: {formatDateIN(invoice.invoiceDate)}
            </p>
          </div>
        </div>

        {/* Bill To */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-4 border-b border-[#E8E1D3]">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#8C887C]">
              {isRetail ? "Customer" : "Billed To Shop"}
            </p>
            <p className="text-base font-bold text-[#161B18]">
              {invoice.customerName}
            </p>
            {invoice.customerPhone && (
              <p className="text-xs text-[#5C5950]">
                WhatsApp / Ph: {invoice.customerPhone}
              </p>
            )}
            {partyAddress && (
              <p className="text-xs text-[#5C5950]">{partyAddress}</p>
            )}
          </div>
          <div className="sm:text-right">
            <Badge
              tone={
                invoice.paymentStatus === "PAID"
                  ? "green"
                  : invoice.paymentStatus === "PARTIAL"
                  ? "gold"
                  : "terracotta"
              }
            >
              STATUS: {invoice.paymentStatus}
            </Badge>
            <p className="text-xs text-[#5C5950] mt-1.5">
              Total Load:{" "}
              <strong>
                {totalUnits} {isRetail ? "bags" : "katta"}
              </strong>{" "}
              ({totalKg} kg / {(totalKg / 100).toFixed(2)} Qtl)
            </p>
          </div>
        </div>

        {/* Line Items Table */}
        <div className="overflow-x-auto my-5">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#DCD4C5] text-[11px] font-bold uppercase tracking-wider text-[#5C5950]">
                <th className="py-2 pr-2">#</th>
                <th className="py-2 pr-2">Flour Variety</th>
                <th className="py-2 px-2 text-right">
                  Qty ({isRetail ? "Bags" : "Katta"})
                </th>
                <th className="py-2 px-2 text-right">Rate</th>
                <th className="py-2 pl-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFEBE1] text-sm">
              {invoice.items.map((item, idx) => (
                <tr key={item.id}>
                  <td className="py-3 pr-2 text-xs text-[#8C887C]">
                    {idx + 1}
                  </td>
                  <td className="py-3 pr-2">
                    <p className="font-bold text-[#161B18]">
                      {item.productName}
                    </p>
                    <p className="text-[11px] text-[#5C5950]">
                      {item.brand ? `${item.brand} · ` : ""}
                      {item.bagWeightKg} kg/
                      {item.unitType === "BAG" || isRetail ? "bag" : "katta"}
                    </p>
                  </td>
                  <td className="py-3 px-2 text-right font-semibold tabular-nums">
                    {item.quantity}
                  </td>
                  <td className="py-3 px-2 text-right tabular-nums text-[#5C5950]">
                    {formatINR(item.ratePaise)}
                  </td>
                  <td className="py-3 pl-2 text-right font-bold tabular-nums text-[#161B18]">
                    {formatINR(item.totalPaise)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Totals Breakdown */}
        <div className="flex flex-col sm:flex-row justify-between gap-4 pt-4 border-t-2 border-[#EFEBE1]">
          <div className="text-xs text-[#5C5950] space-y-1 max-w-xs">
            {invoice.notes && (
              <p>
                <span className="font-bold text-[#161B18]">Notes:</span>{" "}
                {invoice.notes}
              </p>
            )}
            <p>Thank you for your continued wholesale partnership!</p>
          </div>

          <div className="sm:w-64 space-y-1.5 text-sm">
            <div className="flex justify-between text-[#5C5950]">
              <span>Subtotal</span>
              <span className="font-semibold tabular-nums">
                {formatINR(invoice.subtotalPaise)}
              </span>
            </div>
            {invoice.discountPaise > 0 && (
              <div className="flex justify-between text-[#2E7D52]">
                <span>Discount</span>
                <span className="font-semibold tabular-nums">
                  -{formatINR(invoice.discountPaise)}
                </span>
              </div>
            )}
            <div className="flex justify-between text-base font-extrabold text-[#161B18] pt-1.5 border-t border-[#DCD4C5]">
              <span>Bill Total</span>
              <span className="tabular-nums">
                {formatINR(invoice.totalAmountPaise)}
              </span>
            </div>
            <div className="flex justify-between text-xs text-[#2E7D52] font-semibold">
              <span>Paid on Bill</span>
              <span className="tabular-nums">
                {formatINR(invoice.paidAmountPaise)}
              </span>
            </div>
            {balanceDue > 0 && (
              <div className="flex justify-between text-sm font-extrabold text-[#BA482C] pt-1">
                <span>Bill Balance Due</span>
                <span className="tabular-nums">{formatINR(balanceDue)}</span>
              </div>
            )}
            {invoice.previousBalancePaise > 0 && (
              <div className="flex justify-between text-xs text-[#5C5950] pt-1 border-t border-dashed border-[#DCD4C5]">
                <span>Prior Udhaar Snapshot</span>
                <span className="font-bold tabular-nums">
                  {formatINR(invoice.previousBalancePaise)}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      <DeleteInvoiceConfirmModal
        invoice={
          deleteOpen
            ? {
                id: invoice.id,
                invoiceNumber: invoice.invoiceNumber,
                customerName: invoice.customerName,
                totalAmountPaise: invoice.totalAmountPaise,
              }
            : null
        }
        onClose={() => setDeleteOpen(false)}
        onDeleted={() => router.push("/invoices")}
      />
    </div>
  );
}

