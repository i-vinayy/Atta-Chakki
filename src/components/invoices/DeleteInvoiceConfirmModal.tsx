"use client";

import React, { useState } from "react";
import { AlertTriangle, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import { formatINR } from "@/lib/money";

export interface InvoiceDeleteTarget {
  id: number;
  invoiceNumber: string;
  customerName: string;
  totalAmountPaise: number;
}

interface DeleteInvoiceConfirmModalProps {
  invoice: InvoiceDeleteTarget | null;
  onClose: () => void;
  onDeleted: () => void;
}

/**
 * Confirms deletion of a sales invoice and invokes DELETE /api/invoices/[id],
 * notifying the user and refreshing subscribed screens.
 */
export function DeleteInvoiceConfirmModal({
  invoice,
  onClose,
  onDeleted,
}: DeleteInvoiceConfirmModalProps) {
  const { showToast } = useToast();
  const [deleting, setDeleting] = useState(false);

  const handleConfirmDelete = async () => {
    if (!invoice) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/invoices/${invoice.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to delete invoice");
      }

      showToast({
        title: "Invoice Deleted",
        description: `${invoice.invoiceNumber} (${invoice.customerName}) removed and stock/Khata updated.`,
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
      open={Boolean(invoice)}
      onClose={() => !deleting && onClose()}
      title="Delete Sales Invoice?"
      subtitle={
        invoice ? `${invoice.invoiceNumber} · ${invoice.customerName}` : ""
      }
    >
      {invoice && (
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-2xl border border-ledger-terracotta/35 bg-ledger-terracottaLight p-3.5 text-xs">
            <AlertTriangle className="w-4 h-4 text-ledger-terracotta shrink-0 mt-0.5" />
            <div className="space-y-1 text-ledger-ink/90 leading-relaxed">
              <p className="font-bold text-ledger-terracotta">
                This will remove invoice {invoice.invoiceNumber} (
                {formatINR(invoice.totalAmountPaise)}) and reverse its effect:
              </p>
              <ul className="list-disc pl-4 space-y-0.5">
                <li>Deletes the sales invoice and updates Total Earnings</li>
                <li>Restores the billed flour bags back into Inventory</li>
                <li>
                  Updates the shop&apos;s Khata balance &amp; removes any linked
                  upfront bill payment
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

