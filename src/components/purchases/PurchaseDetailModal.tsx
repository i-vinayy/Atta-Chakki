"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  Download,
  Edit3,
  ExternalLink,
  PackagePlus,
  Trash2,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/ToastProvider";
import { getSafeImageHref } from "@/lib/data-url";
import { formatDateIN, formatINR } from "@/lib/money";

export interface PurchaseItemRecord {
  id: number;
  productId?: number | null;
  productName: string;
  bagWeightKg: number;
  quantity: number;
  damagedUnit?: string;
  damagedQuantity?: number;
  ratePaise: number;
  totalPaise: number;
}

export interface PurchaseRecord {
  id: number;
  supplierName: string;
  invoiceNumber: string;
  purchaseDate: string;
  entryMode: string;
  invoiceImageUrl: string | null;
  totalAmountPaise: number;
  paidAmountPaise: number;
  paymentStatus: string;
  notes: string;
  items?: PurchaseItemRecord[];
}

function getStatusTone(status: string): "green" | "gold" | "terracotta" {
  if (status === "PAID") return "green";
  if (status === "PARTIAL") return "gold";
  return "terracotta";
}

interface PurchaseDetailModalProps {
  purchase: PurchaseRecord | null;
  onClose: () => void;
  onRequestEdit?: (purchase: PurchaseRecord) => void;
  onRequestDelete?: (purchase: PurchaseRecord) => void;
}

/**
 * Displays complete mill purchase details (bill totals, flour items, notes,
 * attached photo with safe full-image link/download, and edit/delete actions).
 */
export function PurchaseDetailModal({
  purchase,
  onClose,
  onRequestEdit,
  onRequestDelete,
}: PurchaseDetailModalProps) {
  const items = purchase?.items || [];

  return (
    <Modal
      open={Boolean(purchase)}
      onClose={onClose}
      title={purchase?.supplierName || "Mill Purchase Details"}
      subtitle={`Bill #${purchase?.invoiceNumber || "—"} · ${formatDateIN(
        purchase?.purchaseDate
      )}`}
      maxWidthClass="md:max-w-2xl"
    >
      {purchase && (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2.5 rounded-2xl border border-ledger-border bg-ledger-bg/70 p-3">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-ledger-secondary">
                Bill Total
              </p>
              <p className="text-base font-extrabold tabular-nums text-ledger-ink mt-0.5">
                {formatINR(purchase.totalAmountPaise)}
              </p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-ledger-secondary">
                Paid
              </p>
              <p className="text-base font-extrabold tabular-nums text-ledger-green mt-0.5">
                {formatINR(purchase.paidAmountPaise)}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-ledger-secondary mb-1">
                Status
              </p>
              <Badge tone={getStatusTone(purchase.paymentStatus)}>
                {purchase.paymentStatus}
              </Badge>
            </div>
          </div>

          {items.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-ledger-secondary">
                Flour Items ({items.length})
              </p>
              <div className="divide-y divide-ledger-borderLight rounded-2xl border border-ledger-borderLight bg-white overflow-hidden">
                {items.map((it) => (
                  <div
                    key={it.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <PackagePlus className="w-3.5 h-3.5 text-ledger-green shrink-0" />
                      <div className="min-w-0">
                        <p className="font-bold text-ledger-ink truncate">
                          {it.productName}
                        </p>
                        <p className="text-[11px] text-ledger-secondary">
                          {it.bagWeightKg}kg · {it.quantity} katta @{" "}
                          {formatINR(it.ratePaise)}
                          {(it.damagedQuantity || 0) > 0 && (
                            <span className="ml-1.5 font-bold text-ledger-terracotta">
                              · {it.damagedQuantity}{" "}
                              {String(it.damagedUnit || "KATTA").toUpperCase() ===
                              "BAG"
                                ? it.damagedQuantity === 1
                                  ? "bag"
                                  : "bags"
                                : "katta"}{" "}
                              damaged
                            </span>
                          )}
                        </p>
                      </div>
                    </div>
                    <span className="font-extrabold tabular-nums text-ledger-ink shrink-0">
                      {formatINR(it.totalPaise)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {purchase.notes && (
            <div className="rounded-xl bg-ledger-bg px-3 py-2 text-xs text-ledger-secondary">
              <span className="font-semibold text-ledger-ink">Notes: </span>
              {purchase.notes}
            </div>
          )}

          {purchase.invoiceImageUrl && (
            <div className="space-y-2.5">
              <div className="rounded-2xl overflow-hidden border border-ledger-border bg-black/5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={purchase.invoiceImageUrl}
                  alt={`Invoice ${purchase.invoiceNumber}`}
                  className="w-full max-h-[55vh] object-contain mx-auto"
                />
              </div>
              <div className="flex items-center justify-between text-xs text-ledger-secondary">
                <span>Attached Mill Bill Photo</span>
                <div className="flex items-center gap-3">
                  <a
                    href={getSafeImageHref(purchase.id, purchase.invoiceImageUrl, {
                      download: true,
                    })}
                    download={`mill-bill-${purchase.invoiceNumber || purchase.id}`}
                    className="inline-flex items-center gap-1 font-semibold text-ledger-ink hover:underline"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download
                  </a>
                  <a
                    href={getSafeImageHref(purchase.id, purchase.invoiceImageUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-bold text-ledger-teal hover:underline"
                  >
                    Open Full Image
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 pt-2 border-t border-ledger-borderLight">
            <div className="flex items-center gap-2">
              {onRequestEdit && (
                <button
                  type="button"
                  onClick={() => onRequestEdit(purchase)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-ledger-teal/35 bg-ledger-tealLight hover:bg-ledger-teal hover:text-white px-3.5 py-2 text-xs font-bold text-ledger-teal transition-colors"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Edit Entry
                </button>
              )}
              {onRequestDelete && (
                <button
                  type="button"
                  onClick={() => onRequestDelete(purchase)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-ledger-terracotta/35 bg-ledger-terracottaLight/70 hover:bg-ledger-terracotta hover:text-white px-3.5 py-2 text-xs font-bold text-ledger-terracotta transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-ledger-border bg-white hover:bg-ledger-elevated px-4 py-2 text-xs font-bold text-ledger-ink transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}

interface DeletePurchaseConfirmModalProps {
  purchase: PurchaseRecord | null;
  onClose: () => void;
  onDeleted: () => void;
}

/**
 * Confirms deletion of a purchase entry and invokes DELETE /api/purchases/[id],
 * notifying the user and refreshing subscribed pages.
 */
export function DeletePurchaseConfirmModal({
  purchase,
  onClose,
  onDeleted,
}: DeletePurchaseConfirmModalProps) {
  const { showToast } = useToast();
  const [deleting, setDeleting] = useState(false);

  const handleConfirmDelete = async () => {
    if (!purchase) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/purchases/${purchase.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to delete purchase entry");
      }

      showToast({
        title: "Purchase Entry Deleted",
        description: `${purchase.supplierName} · Bill #${
          purchase.invoiceNumber || purchase.id
        } removed and stock/Khata updated.`,
      });
      window.dispatchEvent(new CustomEvent("atta-data-updated"));
      onClose();
      onDeleted();
    } catch (err: any) {
      showToast({
        title: "Delete Failed",
        description: err?.message,
        variant: "error",
      });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Modal
      open={Boolean(purchase)}
      onClose={() => !deleting && onClose()}
      title="Delete Purchase Entry?"
      subtitle={
        purchase
          ? `${purchase.supplierName} · Bill #${purchase.invoiceNumber || "—"}`
          : ""
      }
    >
      {purchase && (
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-2xl border border-ledger-terracotta/35 bg-ledger-terracottaLight p-3.5 text-xs">
            <AlertTriangle className="w-4 h-4 text-ledger-terracotta shrink-0 mt-0.5" />
            <div className="space-y-1 text-ledger-ink/90 leading-relaxed">
              <p className="font-bold text-ledger-terracotta">
                This will remove the purchase bill ({formatINR(purchase.totalAmountPaise)}) and reverse its effect:
              </p>
              <ul className="list-disc pl-4 space-y-0.5">
                <li>Deletes the purchase bill and attached photo</li>
                <li>Deducts its added flour bags back from Inventory</li>
                <li>
                  Updates the mill supplier&apos;s Khata balance &amp; removes any
                  linked upfront bill payment
                </li>
              </ul>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={deleting}
              onClick={onClose}
              className="flex-1 rounded-xl border border-ledger-border bg-white hover:bg-ledger-elevated disabled:opacity-50 py-2.5 text-xs font-bold text-ledger-ink transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={handleConfirmDelete}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-ledger-terracotta hover:opacity-95 disabled:opacity-50 py-2.5 text-xs font-bold text-white shadow-sm transition-opacity"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {deleting ? "Deleting..." : "Confirm Delete"}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}

