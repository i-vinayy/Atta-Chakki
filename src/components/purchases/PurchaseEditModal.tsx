"use client";

import React, { useEffect, useState } from "react";
import { Check, Plus, Trash2 } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import { formatINR, paiseToRupees, rupeesToPaise } from "@/lib/money";
import type { PurchaseRecord } from "./PurchaseDetailModal";

interface ProductOption {
  id: number;
  name: string;
  brand: string;
  bagWeightKg: number;
  purchasePricePaise: number;
}

interface EditItemDraft {
  key: string;
  productId: number | "";
  useCustomFlour: boolean;
  customName: string;
  bagWeightKg: string;
  quantity: string;
  rateRupees: string;
  hasDamages: boolean;
  damagedUnit: "KATTA" | "BAG";
  damagedQuantity: string;
}

interface PurchaseEditModalProps {
  purchase: PurchaseRecord | null;
  onClose: () => void;
  onSaved: () => void;
}

export function PurchaseEditModal({
  purchase,
  onClose,
  onSaved,
}: PurchaseEditModalProps) {
  const { showToast } = useToast();
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [supplierName, setSupplierName] = useState("");
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [purchaseDate, setPurchaseDate] = useState("");
  const [paymentStatus, setPaymentStatus] = useState<
    "PAID" | "PARTIAL" | "UNPAID"
  >("UNPAID");
  const [paidAmountRupees, setPaidAmountRupees] = useState("");
  const [manualTotalRupees, setManualTotalRupees] = useState("");
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState<EditItemDraft[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!purchase) return;
    setSupplierName(purchase.supplierName || "");
    setInvoiceNumber(purchase.invoiceNumber || "");
    setPurchaseDate(
      purchase.purchaseDate
        ? new Date(purchase.purchaseDate).toISOString().slice(0, 10)
        : new Date().toISOString().slice(0, 10)
    );
    const st = String(purchase.paymentStatus || "UNPAID").toUpperCase();
    setPaymentStatus(
      st === "PAID" || st === "PARTIAL" || st === "UNPAID" ? st : "UNPAID"
    );
    setPaidAmountRupees(String(paiseToRupees(purchase.paidAmountPaise || 0)));
    setManualTotalRupees(
      String(paiseToRupees(purchase.totalAmountPaise || 0))
    );
    setNotes(purchase.notes || "");

    const initialItems: EditItemDraft[] = (purchase.items || []).map(
      (it, idx) => ({
        key: `${it.id}-${idx}`,
        productId: it.productId ? Number(it.productId) : "",
        useCustomFlour: !it.productId,
        customName: it.productName || "",
        bagWeightKg: String(it.bagWeightKg || 50),
        quantity: String(it.quantity || 1),
        rateRupees: String(paiseToRupees(it.ratePaise || 0)),
        hasDamages: (it.damagedQuantity || 0) > 0,
        damagedUnit:
          String(it.damagedUnit || "KATTA").toUpperCase() === "BAG"
            ? "BAG"
            : "KATTA",
        damagedQuantity:
          (it.damagedQuantity || 0) > 0 ? String(it.damagedQuantity) : "",
      })
    );
    setItems(initialItems);

    fetch("/api/products", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setProducts(d.products || []))
      .catch(() => {});
  }, [purchase]);

  const addLine = () => {
    setItems((prev) => [
      ...prev,
      {
        key: `${Date.now()}-${Math.random()}`,
        productId: "",
        useCustomFlour: products.length === 0,
        customName: "",
        bagWeightKg: "50",
        quantity: "1",
        rateRupees: "",
        hasDamages: false,
        damagedUnit: "KATTA",
        damagedQuantity: "",
      },
    ]);
  };

  const updateLine = (key: string, patch: Partial<EditItemDraft>) => {
    setItems((prev) =>
      prev.map((row) => {
        if (row.key !== key) return row;
        const next = { ...row, ...patch };
        if (patch.productId !== undefined && patch.productId !== "") {
          const prod = products.find((p) => p.id === patch.productId);
          if (prod) {
            next.customName = prod.name;
            next.bagWeightKg = String(prod.bagWeightKg);
            if (!patch.rateRupees) {
              next.rateRupees = String(paiseToRupees(prod.purchasePricePaise));
            }
          }
        }
        return next;
      })
    );
  };

  const removeLine = (key: string) => {
    setItems((prev) => prev.filter((r) => r.key !== key));
  };

  const itemsTotalPaise = items.reduce((sum, row) => {
    const qty = Math.max(0, Math.round(Number(row.quantity) || 0));
    const rate = rupeesToPaise(row.rateRupees);
    return sum + qty * rate;
  }, 0);

  const effectiveTotalPaise =
    items.length > 0 && itemsTotalPaise > 0
      ? itemsTotalPaise
      : rupeesToPaise(manualTotalRupees);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!purchase) return;
    if (!supplierName.trim()) {
      showToast({ title: "Enter Mill / Supplier name", variant: "error" });
      return;
    }

    const validItems = items
      .filter((r) => {
        const qty = Math.round(Number(r.quantity) || 0);
        const hasProd = r.useCustomFlour
          ? r.customName.trim().length > 0
          : r.productId !== "";
        return qty > 0 && hasProd;
      })
      .map((r) => {
        const dmgQty = r.hasDamages
          ? Math.max(0, Math.round(Number(r.damagedQuantity) || 0))
          : 0;
        return {
          productId: r.useCustomFlour ? null : Number(r.productId),
          productName: r.useCustomFlour ? r.customName.trim() : undefined,
          bagWeightKg: r.useCustomFlour
            ? Math.max(1, Math.round(Number(r.bagWeightKg) || 50))
            : undefined,
          quantity: Math.round(Number(r.quantity)),
          damagedUnit: dmgQty > 0 ? r.damagedUnit : "KATTA",
          damagedQuantity: dmgQty,
          ratePaise: rupeesToPaise(r.rateRupees),
        };
      });

    if (!purchase.invoiceImageUrl && validItems.length === 0) {
      showToast({
        title: "Keep at least one flour item",
        variant: "error",
      });
      return;
    }

    setSaving(true);
    try {
      const paidPaise =
        paymentStatus === "PAID"
          ? effectiveTotalPaise
          : paymentStatus === "PARTIAL"
            ? rupeesToPaise(paidAmountRupees)
            : 0;

      const res = await fetch(`/api/purchases/${purchase.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          supplierName: supplierName.trim(),
          invoiceNumber: invoiceNumber.trim(),
          purchaseDate,
          paymentStatus,
          paidAmountPaise: paidPaise,
          totalAmountPaise: effectiveTotalPaise,
          notes: notes.trim(),
          items: validItems,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to update purchase entry");
      }

      showToast({
        title: "Purchase Entry Updated",
        description: `${supplierName.trim()} updated — stock & Khata synced.`,
      });
      window.dispatchEvent(new CustomEvent("atta-data-updated"));
      onClose();
      onSaved();
    } catch (err: any) {
      showToast({
        title: "Update Failed",
        description: err?.message,
        variant: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={Boolean(purchase)}
      onClose={() => !saving && onClose()}
      title="Edit Stock Purchase Entry"
      subtitle="Changes automatically recalculate flour stock & mill Khata balance"
      maxWidthClass="md:max-w-2xl"
    >
      {purchase && (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-ledger-secondary mb-1">
                Mill / Supplier Name *
              </label>
              <input
                type="text"
                value={supplierName}
                onChange={(e) => setSupplierName(e.target.value)}
                className="w-full rounded-xl border border-ledger-border bg-white px-3.5 py-2.5 text-sm font-medium"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-ledger-secondary mb-1">
                Mill Invoice #
              </label>
              <input
                type="text"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                className="w-full rounded-xl border border-ledger-border bg-white px-3.5 py-2.5 text-sm font-medium"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-ledger-secondary mb-1">
                Purchase Date
              </label>
              <input
                type="date"
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="w-full rounded-xl border border-ledger-border bg-white px-3.5 py-2.5 text-sm font-medium"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-ledger-secondary mb-1">
                Payment Status
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {(["PAID", "PARTIAL", "UNPAID"] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setPaymentStatus(st)}
                    className={`rounded-xl border py-2.5 text-xs font-bold transition-colors ${
                      paymentStatus === st
                        ? "bg-ledger-teal text-white border-ledger-teal"
                        : "bg-white text-ledger-secondary border-ledger-border"
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {paymentStatus === "PARTIAL" && (
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-ledger-secondary mb-1">
                Total Amount Paid (₹)
              </label>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                value={paidAmountRupees}
                onChange={(e) => setPaidAmountRupees(e.target.value)}
                className="w-full rounded-xl border border-ledger-border bg-white px-3.5 py-2.5 text-sm font-bold tabular-nums"
              />
            </div>
          )}

          {/* Items */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold uppercase tracking-wider text-ledger-secondary">
                Flour Items (Katta)
              </label>
              <button
                type="button"
                onClick={addLine}
                className="inline-flex items-center gap-1 rounded-lg bg-ledger-tealLight px-2.5 py-1 text-xs font-bold text-ledger-teal hover:bg-ledger-teal hover:text-white transition-colors"
              >
                <Plus className="w-3.5 h-3.5" /> Add Row
              </button>
            </div>

            <div className="space-y-2">
              {items.map((row) => {
                const rowTotal =
                  (Number(row.quantity) || 0) * rupeesToPaise(row.rateRupees);
                return (
                  <div
                    key={row.key}
                    className="rounded-xl border border-ledger-borderLight bg-ledger-bg/50 p-2.5 space-y-2"
                  >
                    <div className="grid grid-cols-12 gap-2 items-end">
                      <div className="col-span-12 sm:col-span-5">
                        <label className="block text-[10px] font-semibold uppercase text-ledger-muted mb-1">
                          Flour Variety
                        </label>
                        {!row.useCustomFlour && products.length > 0 ? (
                          <select
                            value={row.productId}
                            onChange={(e) => {
                              if (e.target.value === "__CUSTOM__") {
                                updateLine(row.key, {
                                  useCustomFlour: true,
                                  productId: "",
                                });
                              } else {
                                updateLine(row.key, {
                                  productId: e.target.value
                                    ? Number(e.target.value)
                                    : "",
                                });
                              }
                            }}
                            className="w-full rounded-lg border border-ledger-border bg-white px-2 py-2 text-xs font-semibold"
                          >
                            <option value="">Select flour...</option>
                            {products.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name} ({p.bagWeightKg}kg)
                              </option>
                            ))}
                            <option value="__CUSTOM__">+ Custom Flour</option>
                          </select>
                        ) : (
                          <div className="flex gap-1.5">
                            <input
                              type="text"
                              placeholder="Flour name"
                              value={row.customName}
                              onChange={(e) =>
                                updateLine(row.key, {
                                  customName: e.target.value,
                                })
                              }
                              className="flex-1 min-w-0 rounded-lg border border-ledger-border bg-white px-2 py-2 text-xs font-semibold"
                            />
                            <input
                              type="number"
                              min="1"
                              value={row.bagWeightKg}
                              onChange={(e) =>
                                updateLine(row.key, {
                                  bagWeightKg: e.target.value,
                                })
                              }
                              className="w-14 rounded-lg border border-ledger-border bg-white px-1.5 py-2 text-xs font-bold text-center"
                              title="Weight (kg)"
                            />
                          </div>
                        )}
                      </div>

                      <div className="col-span-4 sm:col-span-2">
                        <label className="block text-[10px] font-semibold uppercase text-ledger-muted mb-1">
                          Katta
                        </label>
                        <input
                          type="number"
                          min="1"
                          value={row.quantity}
                          onChange={(e) =>
                            updateLine(row.key, { quantity: e.target.value })
                          }
                          className="w-full rounded-lg border border-ledger-border bg-white px-2 py-2 text-xs font-bold tabular-nums"
                        />
                      </div>

                      <div className="col-span-5 sm:col-span-3">
                        <label className="block text-[10px] font-semibold uppercase text-ledger-muted mb-1">
                          Rate (₹/katta)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          value={row.rateRupees}
                          onChange={(e) =>
                            updateLine(row.key, { rateRupees: e.target.value })
                          }
                          className="w-full rounded-lg border border-ledger-border bg-white px-2 py-2 text-xs font-bold tabular-nums"
                        />
                      </div>

                      <div className="col-span-3 sm:col-span-2 flex items-center justify-end gap-1 pb-1">
                        <span className="text-[11px] font-extrabold tabular-nums text-ledger-ink">
                          {formatINR(rowTotal)}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeLine(row.key)}
                          className="text-ledger-muted hover:text-ledger-terracotta p-1"
                          aria-label="Remove item"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-ledger-borderLight/60">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={row.hasDamages}
                          onChange={(e) =>
                            updateLine(row.key, {
                              hasDamages: e.target.checked,
                              damagedQuantity: e.target.checked
                                ? row.damagedQuantity || "1"
                                : "",
                            })
                          }
                          className="w-3.5 h-3.5 rounded accent-ledger-terracotta"
                        />
                        <span className="text-[11px] font-bold text-ledger-ink">
                          Damages
                        </span>
                      </label>

                      {row.hasDamages && (
                        <>
                          <div className="inline-flex rounded-md border border-ledger-terracotta/30 bg-white p-0.5">
                            {(["KATTA", "BAG"] as const).map((unit) => (
                              <button
                                key={unit}
                                type="button"
                                onClick={() =>
                                  updateLine(row.key, { damagedUnit: unit })
                                }
                                className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                  row.damagedUnit === unit
                                    ? "bg-ledger-terracotta text-white"
                                    : "text-ledger-secondary"
                                }`}
                              >
                                {unit === "KATTA" ? "Katta" : "Bag"}
                              </button>
                            ))}
                          </div>
                          <input
                            type="number"
                            min="1"
                            value={row.damagedQuantity}
                            onChange={(e) =>
                              updateLine(row.key, {
                                damagedQuantity: e.target.value,
                              })
                            }
                            className="w-16 rounded-md border border-ledger-terracotta/40 bg-white px-2 py-1 text-xs font-bold tabular-nums text-center"
                            placeholder="Qty"
                          />
                          <span className="text-[10px] text-ledger-terracotta font-semibold">
                            {row.damagedUnit === "KATTA"
                              ? "katta → loose (5/10kg) or unsellable"
                              : "bags unsellable"}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {items.length === 0 && (
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-ledger-secondary mb-1">
                Total Bill Amount (₹)
              </label>
              <input
                type="number"
                step="0.01"
                value={manualTotalRupees}
                onChange={(e) => setManualTotalRupees(e.target.value)}
                className="w-full rounded-xl border border-ledger-border bg-white px-3.5 py-2.5 text-sm font-bold tabular-nums"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-ledger-secondary mb-1">
              Notes
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-xl border border-ledger-border bg-white px-3.5 py-2 text-sm"
            />
          </div>

          <div className="flex items-center justify-between gap-3 pt-3 border-t border-ledger-borderLight">
            <div>
              <p className="text-[11px] text-ledger-secondary">Updated Total</p>
              <p className="text-xl font-extrabold tabular-nums text-ledger-ink">
                {formatINR(effectiveTotalPaise)}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={saving}
                className="rounded-xl border border-ledger-border bg-white px-4 py-2.5 text-xs font-bold text-ledger-ink hover:bg-ledger-elevated"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-ledger-teal hover:bg-ledger-tealDark disabled:opacity-60 px-5 py-2.5 text-xs font-bold text-white shadow-sm"
              >
                <Check className="w-4 h-4" />
                {saving ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </div>
        </form>
      )}
    </Modal>
  );
}
