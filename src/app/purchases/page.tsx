"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Truck,
  Plus,
  Image as ImageIcon,
  Calendar,
  PackagePlus,
  Trash2,
  Eye,
  Edit3,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import {
  DeletePurchaseConfirmModal,
  PurchaseDetailModal,
  PurchaseRecord,
} from "@/components/purchases/PurchaseDetailModal";
import { PurchaseEditModal } from "@/components/purchases/PurchaseEditModal";
import { formatDateIN, formatINR } from "@/lib/money";

export default function PurchasesPage() {
  const [purchases, setPurchases] = useState<PurchaseRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [previewPurchase, setPreviewPurchase] = useState<PurchaseRecord | null>(
    null
  );
  const [purchaseToEdit, setPurchaseToEdit] = useState<PurchaseRecord | null>(
    null
  );
  const [purchaseToDelete, setPurchaseToDelete] =
    useState<PurchaseRecord | null>(null);

  const loadPurchases = useCallback(async () => {
    try {
      const res = await fetch("/api/purchases", { cache: "no-store" });
      if (res.ok) {
        const d = await res.json();
        setPurchases(d.purchases || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPurchases();
    const handler = () => loadPurchases();
    window.addEventListener("atta-data-updated", handler);
    return () => window.removeEventListener("atta-data-updated", handler);
  }, [loadPurchases]);

  const totalSpendPaise = purchases.reduce((s, p) => s + p.totalAmountPaise, 0);
  const totalPaidPaise = purchases.reduce((s, p) => s + p.paidAmountPaise, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-ledger-ink tracking-tight">
            Mill Stock Purchases
          </h1>
          <p className="text-xs text-ledger-secondary mt-0.5">
            Same mill/supplier entries automatically merge — tap Edit anytime to adjust
          </p>
        </div>
        <Link
          href="/purchases/new"
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-ledger-teal hover:bg-ledger-tealDark px-4 py-2.5 text-xs font-bold text-white shadow-sm transition-colors"
        >
          <Plus className="w-4 h-4" />
          Add Incoming Stock
        </Link>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-3 gap-3">
        <Card className="p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ledger-secondary">
            Total Purchased
          </p>
          <p className="text-lg sm:text-xl font-extrabold tabular-nums text-ledger-ink mt-1">
            {formatINR(totalSpendPaise)}
          </p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ledger-secondary">
            Paid to Mills
          </p>
          <p className="text-lg sm:text-xl font-extrabold tabular-nums text-ledger-green mt-1">
            {formatINR(totalPaidPaise)}
          </p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ledger-secondary">
            Pending Payable
          </p>
          <p className="text-lg sm:text-xl font-extrabold tabular-nums text-ledger-terracotta mt-1">
            {formatINR(Math.max(0, totalSpendPaise - totalPaidPaise))}
          </p>
        </Card>
      </div>

      {loading ? (
        <div className="space-y-3 animate-pulse">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-28 rounded-[20px] bg-ledger-surface" />
          ))}
        </div>
      ) : purchases.length === 0 ? (
        <Card className="p-8 text-center">
          <Truck className="w-10 h-10 text-ledger-muted mx-auto mb-2" />
          <p className="text-sm font-bold text-ledger-ink">
            No mill purchases recorded yet
          </p>
          <Link
            href="/purchases/new"
            className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-ledger-teal px-4 py-2 text-xs font-bold text-white"
          >
            <Plus className="w-4 h-4" /> Log First Mill Bill
          </Link>
        </Card>
      ) : (
        <div className="space-y-3">
          {purchases.map((p) => (
            <Card key={p.id} className="p-4">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base font-bold text-ledger-ink">
                      {p.supplierName}
                    </h3>
                    <Badge
                      tone={
                        p.paymentStatus === "PAID"
                          ? "green"
                          : p.paymentStatus === "PARTIAL"
                          ? "gold"
                          : "terracotta"
                      }
                    >
                      {p.paymentStatus}
                    </Badge>
                    {p.invoiceImageUrl && (
                      <Badge tone="teal">
                        <ImageIcon className="w-3 h-3" /> Photo Attached
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-ledger-secondary flex items-center gap-2">
                    <span>Bill #{p.invoiceNumber || "—"}</span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3 h-3" />
                      {formatDateIN(p.purchaseDate)}
                    </span>
                  </p>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-2 sm:gap-3 shrink-0">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPreviewPurchase(p)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-ledger-teal/30 bg-ledger-tealLight px-3 py-1.5 text-xs font-bold text-ledger-teal hover:bg-ledger-teal hover:text-white transition-colors"
                    >
                      {p.invoiceImageUrl ? (
                        <>
                          <ImageIcon className="w-3.5 h-3.5" />
                          View Bill
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5" />
                          Details
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPurchaseToEdit(p)}
                      aria-label={`Edit purchase ${p.invoiceNumber || p.id}`}
                      title="Edit purchase entry"
                      className="inline-flex items-center justify-center rounded-xl border border-ledger-border bg-white p-1.5 text-ledger-ink hover:bg-ledger-elevated transition-colors"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setPurchaseToDelete(p)}
                      aria-label={`Delete purchase ${p.invoiceNumber || p.id}`}
                      title="Delete purchase entry"
                      className="inline-flex items-center justify-center rounded-xl border border-ledger-terracotta/30 bg-ledger-terracottaLight/60 p-1.5 text-ledger-terracotta hover:bg-ledger-terracotta hover:text-white transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="text-right">
                    <p className="text-lg font-extrabold tabular-nums text-ledger-ink">
                      {formatINR(p.totalAmountPaise)}
                    </p>
                    <p className="text-[11px] text-ledger-secondary">
                      Paid: {formatINR(p.paidAmountPaise)}
                    </p>
                  </div>
                </div>
              </div>

              {p.items && p.items.length > 0 && (
                <div className="mt-3 pt-3 border-t border-ledger-borderLight flex flex-wrap gap-2">
                  {p.items.map((it) => (
                    <div
                      key={it.id}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-ledger-bg border border-ledger-borderLight px-2.5 py-1 text-xs"
                    >
                      <PackagePlus className="w-3.5 h-3.5 text-ledger-green" />
                      <span className="font-semibold text-ledger-ink">
                        {it.productName}
                      </span>
                      <span className="text-ledger-secondary">
                        × {it.quantity} katta @ {formatINR(it.ratePaise)}
                      </span>
                      {(it.damagedQuantity || 0) > 0 && (
                        <span className="rounded-md bg-ledger-terracottaLight px-1.5 py-0.5 text-[10px] font-bold text-ledger-terracotta">
                          {it.damagedQuantity}{" "}
                          {String(it.damagedUnit || "KATTA").toUpperCase() ===
                          "BAG"
                            ? it.damagedQuantity === 1
                              ? "bag"
                              : "bags"
                            : "katta"}{" "}
                          dmg
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {p.notes && (
                <p className="text-xs text-ledger-secondary mt-2 italic">
                  Note: {p.notes}
                </p>
              )}
            </Card>
          ))}
        </div>
      )}

      {/* Purchase Details & Bill Photo Modal */}
      <PurchaseDetailModal
        purchase={previewPurchase}
        onClose={() => setPreviewPurchase(null)}
        onRequestEdit={(p) => {
          setPreviewPurchase(null);
          setPurchaseToEdit(p);
        }}
        onRequestDelete={(p) => {
          setPreviewPurchase(null);
          setPurchaseToDelete(p);
        }}
      />

      <PurchaseEditModal
        purchase={purchaseToEdit}
        onClose={() => setPurchaseToEdit(null)}
        onSaved={loadPurchases}
      />

      <DeletePurchaseConfirmModal
        purchase={purchaseToDelete}
        onClose={() => setPurchaseToDelete(null)}
        onDeleted={loadPurchases}
      />
    </div>
  );
}

