"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  Camera,
  Upload,
  Plus,
  Trash2,
  ArrowLeft,
  Check,
  Loader2,
  Image as ImageIcon,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { useToast } from "@/components/ui/ToastProvider";
import { formatINR, paiseToRupees, rupeesToPaise } from "@/lib/money";
import { formatBytes, uploadCompressedImage } from "@/lib/image-compress";
import { isOwnBusinessSupplier } from "@/lib/supplier";
import {
  applyDamagedStock,
  formatDamagedSummary,
  getBagsPerKatta,
} from "@/lib/units";

interface Product {
  id: number;
  name: string;
  brand: string;
  bagWeightKg: number;
  currentStock: number;
  totalStock?: number;
  looseBagsSold?: number;
  damagedKatta?: number;
  damagedBags?: number;
  purchasePricePaise: number;
}

interface Party {
  id: number;
  name: string;
  phone: string;
}

interface LineItemDraft {
  key: string;
  productId: number | "";
  useCustomFlour: boolean;
  customName: string;
  customBrand: string;
  bagWeightKg: string;
  initialStock: string;
  quantity: string;
  rateRupees: string;
  hasDamages: boolean;
  damagedUnit: "KATTA" | "BAG";
  damagedQuantity: string;
}

function NewPurchaseContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawReturnTo = searchParams.get("returnTo") || "";
  const safeReturnTo =
    rawReturnTo.startsWith("/") && !rawReturnTo.startsWith("//")
      ? rawReturnTo
      : "";
  const { showToast } = useToast();

  const [vendors, setVendors] = useState<Party[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [existingSuppliers, setExistingSuppliers] = useState<string[]>([]);
  const [catalogLoaded, setCatalogLoaded] = useState(false);

  // Mill / Supplier: dropdown when saved vendors exist; input field when none exist or "+ Add Other Supplier" clicked
  const [partyId, setPartyId] = useState<string>("");
  const [customSupplierMode, setCustomSupplierMode] = useState(false);
  const [customSupplierName, setCustomSupplierName] = useState("");
  const [customSupplierPhone, setCustomSupplierPhone] = useState("");

  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [paymentStatus, setPaymentStatus] = useState<
    "PAID" | "PARTIAL" | "UNPAID"
  >("UNPAID");
  const [paidAmountRupees, setPaidAmountRupees] = useState("");
  const [manualTotalRupees, setManualTotalRupees] = useState("");
  const [notes, setNotes] = useState("");

  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [items, setItems] = useState<LineItemDraft[]>([
    {
      key: "1",
      productId: "",
      useCustomFlour: false,
      customName: "",
      customBrand: "Mill Fresh",
      bagWeightKg: "50",
      initialStock: "0",
      quantity: "10",
      rateRupees: "",
      hasDamages: false,
      damagedUnit: "KATTA",
      damagedQuantity: "",
    },
  ]);

  useEffect(() => {
    Promise.all([
      fetch("/api/parties?type=VENDOR", { cache: "no-store" }).then((r) =>
        r.json()
      ),
      fetch("/api/products", { cache: "no-store" }).then((r) => r.json()),
      fetch("/api/purchases", { cache: "no-store" }).then((r) => r.json()),
    ])
      .then(([partyRes, prodRes, purRes]) => {
        const vList: Party[] = partyRes.parties || [];
        const pList: Product[] = prodRes.products || [];
        const purList: Array<{ supplierName?: string }> =
          purRes.purchases || [];
        setVendors(vList);
        setProducts(pList);
        setExistingSuppliers(
          Array.from(
            new Set(
              purList
                .map((p) => String(p.supplierName || "").trim().toLowerCase())
                .filter(Boolean)
            )
          )
        );
        if (vList.length === 0) {
          setCustomSupplierMode(true);
        }
        if (pList.length === 0) {
          setItems((prev) =>
            prev.map((row) => ({ ...row, useCustomFlour: true }))
          );
        }
      })
      .catch(() => {})
      .finally(() => setCatalogLoaded(true));
  }, []);

  const handleImageFile = async (file?: File) => {
    if (!file) return;
    setUploading(true);
    try {
      const data = await uploadCompressedImage(file, {
        maxBytes: 85 * 1024,
        maxDimension: 1200,
        minDimension: 680,
      });
      setImageUrl(data.url);
      const savedNote = data.wasCompressed
        ? ` (${formatBytes(data.originalBytes)} → ${formatBytes(data.compressedBytes)}, ${data.savedPercent}% saved)`
        : ` (${formatBytes(data.compressedBytes)})`;
      showToast({
        title: "Invoice Photo Uploaded",
        description:
          data.provider === "vercel-blob"
            ? `Saved to cloud blob${savedNote}`
            : data.provider === "embedded"
              ? `Compressed & ready with bill${savedNote}`
              : `Saved locally${savedNote}`,
      });
    } catch (err: any) {
      showToast({
        title: "Upload Failed",
        description: err?.message,
        variant: "error",
      });
    } finally {
      setUploading(false);
    }
  };

  const addLine = () => {
    setItems((prev) => [
      ...prev,
      {
        key: `${Date.now()}-${Math.random()}`,
        productId: "",
        useCustomFlour: products.length === 0,
        customName: "",
        customBrand: "Mill Fresh",
        bagWeightKg: "50",
        initialStock: "0",
        quantity: "10",
        rateRupees: "",
        hasDamages: false,
        damagedUnit: "KATTA",
        damagedQuantity: "",
      },
    ]);
  };

  const updateLine = (key: string, patch: Partial<LineItemDraft>) => {
    setItems((prev) =>
      prev.map((row) => {
        if (row.key !== key) return row;
        const next = { ...row, ...patch };
        if (patch.productId !== undefined && patch.productId !== "") {
          const prod = products.find((p) => p.id === patch.productId);
          if (prod && !patch.rateRupees) {
            next.rateRupees = String(paiseToRupees(prod.purchasePricePaise));
          }
          if (prod) {
            next.bagWeightKg = String(prod.bagWeightKg);
          }
        }
        return next;
      })
    );
  };

  const removeLine = (key: string) => {
    setItems((prev) => prev.filter((r) => r.key !== key));
  };

  const hasValidRowProduct = (row: LineItemDraft) =>
    row.useCustomFlour
      ? row.customName.trim().length > 0
      : row.productId !== "";

  const lineItemsTotalPaise = items.reduce((sum, row) => {
    if (!hasValidRowProduct(row)) return sum;
    const qty = Math.max(0, Math.round(Number(row.quantity) || 0));
    const rate = rupeesToPaise(row.rateRupees);
    return sum + qty * rate;
  }, 0);

  const effectiveTotalPaise =
    lineItemsTotalPaise > 0
      ? lineItemsTotalPaise
      : rupeesToPaise(manualTotalRupees);

  const selectedVendorObj =
    !customSupplierMode && partyId && partyId !== "__OWN_JAIN__"
      ? vendors.find((v) => String(v.id) === partyId)
      : null;
  const activeSupplierName =
    !customSupplierMode && partyId === "__OWN_JAIN__"
      ? "Jain Enterprises"
      : customSupplierMode
      ? customSupplierName.trim()
      : selectedVendorObj?.name || "";
  const isOwnJainSupplier = isOwnBusinessSupplier(activeSupplierName);
  const willMergeIntoExisting =
    Boolean(activeSupplierName) &&
    existingSuppliers.includes(activeSupplierName.toLowerCase());

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const isOwnPreset = !customSupplierMode && partyId === "__OWN_JAIN__";
    const resolvedVendorName = isOwnPreset
      ? "Jain Enterprises"
      : customSupplierMode
      ? customSupplierName.trim()
      : "";
    if (!customSupplierMode && !partyId) {
      showToast({
        title: "Select a Mill / Supplier or add a new one",
        variant: "error",
      });
      return;
    }
    if (customSupplierMode && !resolvedVendorName) {
      showToast({
        title: "Enter Mill / Supplier name",
        variant: "error",
      });
      return;
    }

    const validItems = items
      .filter((r) => hasValidRowProduct(r) && Number(r.quantity) > 0)
      .map((r) => {
        const dmgQty = r.hasDamages
          ? Math.max(0, Math.round(Number(r.damagedQuantity) || 0))
          : 0;
        return {
          productId: r.useCustomFlour ? null : Number(r.productId),
          productName: r.useCustomFlour ? r.customName.trim() : undefined,
          brand: r.useCustomFlour
            ? r.customBrand.trim() || "Mill Fresh"
            : undefined,
          bagWeightKg: r.useCustomFlour
            ? Math.max(1, Math.round(Number(r.bagWeightKg) || 50))
            : undefined,
          initialStock: r.useCustomFlour
            ? Math.max(0, Math.round(Number(r.initialStock) || 0))
            : undefined,
          quantity: Math.round(Number(r.quantity)),
          damagedUnit: dmgQty > 0 ? r.damagedUnit : "KATTA",
          damagedQuantity: dmgQty,
          ratePaise: rupeesToPaise(r.rateRupees),
        };
      });

    if (!imageUrl && validItems.length === 0) {
      showToast({
        title: "Add at least one flour stock item or upload bill photo",
        variant: "error",
      });
      return;
    }

    setSubmitting(true);
    try {
      const paidPaise =
        paymentStatus === "PAID"
          ? effectiveTotalPaise
          : paymentStatus === "PARTIAL"
            ? rupeesToPaise(paidAmountRupees)
            : 0;

      const res = await fetch("/api/purchases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entryMode:
            imageUrl && validItems.length > 0
              ? "BOTH"
              : imageUrl
                ? "IMAGE"
                : "MANUAL",
          partyId:
            !customSupplierMode && !isOwnPreset && partyId
              ? Number(partyId)
              : null,
          newVendorName:
            isOwnPreset || customSupplierMode ? resolvedVendorName : undefined,
          newVendorPhone:
            customSupplierMode && !isOwnJainSupplier
              ? customSupplierPhone.trim()
              : undefined,
          invoiceNumber,
          purchaseDate,
          invoiceImageUrl: imageUrl,
          items: validItems,
          totalAmountPaise: effectiveTotalPaise,
          paidAmountPaise: paidPaise,
          paymentStatus,
          notes,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save purchase");

      showToast({
        title: data.purchase?.merged
          ? "Stock Added to Existing Mill Entry"
          : "Incoming Stock Saved",
        description: data.purchase?.merged
          ? `Merged into ${activeSupplierName} — stock & ledger updated!`
          : validItems.length > 0
            ? "Godown stock, varieties & mill ledger updated!"
            : "Purchase bill photo logged!",
      });
      window.dispatchEvent(new CustomEvent("atta-data-updated"));
      router.push(safeReturnTo || "/purchases");
    } catch (err: any) {
      showToast({
        title: "Could Not Save",
        description: err?.message,
        variant: "error",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5 max-w-3xl mx-auto">
      <div className="flex items-center gap-3">
        <Link
          href={safeReturnTo || "/purchases"}
          className="rounded-xl border border-ledger-border bg-ledger-surface p-2 text-ledger-ink hover:bg-ledger-elevated"
        >
          <ArrowLeft className="w-4 h-4" />
        </Link>
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-ledger-ink">
            Add Incoming Stock (Mill Bill)
          </h1>
          <p className="text-xs text-ledger-secondary">
            {safeReturnTo === "/invoices/new"
              ? "Save incoming flour stock here to automatically return to your Wholesale Invoice"
              : "Photo + manual item entry — new mills & flour varieties auto-save for next time"}
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* 1. Unified Mill Invoice Photo (Optional alongside Manual Items) */}
        <Card className="p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-ledger-ink flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-ledger-teal" />
              Mill Invoice Photo{" "}
              <span className="text-[11px] font-medium text-ledger-secondary">
                (Optional)
              </span>
            </h2>
            {imageUrl && (
              <button
                type="button"
                onClick={() => setImageUrl(null)}
                className="text-xs font-semibold text-ledger-terracotta hover:underline"
              >
                Remove Photo
              </button>
            )}
          </div>

          {imageUrl ? (
            <div className="rounded-2xl border border-ledger-border overflow-hidden bg-black/5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={imageUrl}
                alt="Uploaded mill bill"
                className="w-full max-h-64 object-contain mx-auto"
              />
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <label className="cursor-pointer flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-ledger-teal/40 bg-ledger-tealLight/60 py-5 px-3 text-center hover:bg-ledger-tealLight transition-colors">
                {uploading ? (
                  <Loader2 className="w-6 h-6 text-ledger-teal animate-spin" />
                ) : (
                  <Camera className="w-6 h-6 text-ledger-teal" />
                )}
                <span className="text-xs font-bold text-ledger-teal">
                  Take Camera Photo
                </span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => handleImageFile(e.target.files?.[0])}
                />
              </label>

              <label className="cursor-pointer flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-ledger-border bg-ledger-bg/60 py-5 px-3 text-center hover:bg-ledger-elevated/60 transition-colors">
                {uploading ? (
                  <Loader2 className="w-6 h-6 text-ledger-secondary animate-spin" />
                ) : (
                  <Upload className="w-6 h-6 text-ledger-secondary" />
                )}
                <span className="text-xs font-bold text-ledger-ink">
                  Upload from Gallery
                </span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleImageFile(e.target.files?.[0])}
                />
              </label>
            </div>
          )}
        </Card>

        {/* 2. Mill Supplier & Bill Info */}
        <Card className="p-4 sm:p-5 space-y-4">
          <h2 className="text-sm font-bold text-ledger-ink">
            Supplier & Bill Details
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold uppercase tracking-wider text-ledger-secondary">
                  Mill / Supplier Name *
                </label>
                {customSupplierMode && vendors.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setCustomSupplierMode(false);
                      setCustomSupplierName("");
                      setCustomSupplierPhone("");
                    }}
                    className="text-[11px] font-bold text-ledger-teal hover:underline"
                  >
                    Select saved
                  </button>
                )}
              </div>

              {catalogLoaded && !customSupplierMode && vendors.length > 0 ? (
                <select
                  value={partyId}
                  onChange={(e) => {
                    if (e.target.value === "__OTHER__") {
                      setPartyId("");
                      setCustomSupplierMode(true);
                    } else {
                      setPartyId(e.target.value);
                    }
                  }}
                  className="w-full rounded-xl border border-ledger-border bg-white px-3.5 py-2.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-ledger-teal"
                  required
                >
                  <option value="">-- Select Mill / Supplier --</option>
                  <option value="__OWN_JAIN__">
                    Jain Enterprises (Own Stock — No Mill Payable)
                  </option>
                  {vendors.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                  <option value="__OTHER__">+ Add Other Mill / Supplier</option>
                </select>
              ) : (
                <div className="space-y-1.5">
                  <input
                    type="text"
                    placeholder="Enter Mill / Supplier Name (or Jain Enterprises) *"
                    value={customSupplierName}
                    onChange={(e) => setCustomSupplierName(e.target.value)}
                    className="w-full rounded-xl border border-ledger-border bg-white px-3.5 py-2.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-ledger-teal"
                    required
                  />
                  {!isOwnJainSupplier && (
                    <button
                      type="button"
                      onClick={() => setCustomSupplierName("Jain Enterprises")}
                      className="text-[11px] font-bold text-ledger-teal hover:underline"
                    >
                      Use Jain Enterprises (Own Stock)
                    </button>
                  )}
                </div>
              )}
              {activeSupplierName && (
                <p
                  className={`mt-1 text-[11px] font-semibold ${
                    isOwnJainSupplier
                      ? "text-ledger-teal"
                      : "text-ledger-secondary"
                  }`}
                >
                  {isOwnJainSupplier
                    ? "Own stock (Jain) — updates flour stock only; NOT added to Flour Mills Payable in Khata."
                    : "External mill — bill balance will be added to Flour Mills (Payables) in Khata Ledger."}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-ledger-secondary mb-1">
                Mill Invoice #
              </label>
              <input
                type="text"
                placeholder="e.g., MILL-2026-412"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                className="w-full rounded-xl border border-ledger-border bg-white px-3.5 py-2.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-ledger-teal"
              />
            </div>
          </div>

          {customSupplierMode && !isOwnJainSupplier && (
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-ledger-secondary mb-1">
                Supplier Phone (Optional)
              </label>
              <input
                type="tel"
                placeholder="10-digit phone for WhatsApp / Khata"
                value={customSupplierPhone}
                onChange={(e) => setCustomSupplierPhone(e.target.value)}
                className="w-full rounded-xl border border-ledger-border bg-white px-3.5 py-2.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-ledger-teal"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-ledger-secondary mb-1">
                Purchase Date
              </label>
              <input
                type="date"
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="w-full rounded-xl border border-ledger-border bg-white px-3.5 py-2.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-ledger-teal"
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
        </Card>

        {/* 3. Manual Flour Item Entry */}
        <Card className="p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-ledger-ink">
                Flour Stock Received (Manual Entry)
              </h2>
              <p className="text-[11px] text-ledger-secondary">
                Select saved flour or add a new one — automatically added to stock & suggested next time
              </p>
            </div>
            <button
              type="button"
              onClick={addLine}
              className="inline-flex items-center gap-1 rounded-xl bg-ledger-tealLight px-3 py-1.5 text-xs font-bold text-ledger-teal hover:bg-ledger-teal hover:text-white transition-colors"
            >
              <Plus className="w-3.5 h-3.5" /> Add Row
            </button>
          </div>

          <div className="space-y-2.5">
            {items.map((row) => {
              const selectedProd = !row.useCustomFlour
                ? products.find((p) => p.id === row.productId) || null
                : null;
              const addQty = Math.max(0, Math.round(Number(row.quantity) || 0));
              const initQty = row.useCustomFlour
                ? Math.max(0, Math.round(Number(row.initialStock) || 0))
                : selectedProd
                  ? selectedProd.currentStock
                  : 0;
              const prevTotal = selectedProd
                ? Math.max(
                    selectedProd.currentStock,
                    selectedProd.totalStock || selectedProd.currentStock
                  )
                : initQty;
              const weightKg = selectedProd
                ? selectedProd.bagWeightKg
                : Math.max(1, Math.round(Number(row.bagWeightKg) || 50));
              const perKatta = getBagsPerKatta(weightKg);
              const dmgQty = row.hasDamages
                ? Math.max(0, Math.round(Number(row.damagedQuantity) || 0))
                : 0;
              const dmgPreview = applyDamagedStock({
                currentStockKatta: initQty + addQty,
                damagedKatta: selectedProd?.damagedKatta || 0,
                damagedBags: selectedProd?.damagedBags || 0,
                bagWeightKg: weightKg,
                unit: row.damagedUnit,
                quantity: dmgQty,
              });
              const existingDmgText = selectedProd
                ? formatDamagedSummary(
                    selectedProd.damagedKatta,
                    selectedProd.damagedBags
                  )
                : "";
              const newCurrentStock = dmgPreview.nextStockKatta;
              const newTotalStock = prevTotal + addQty;
              const rowTotal = hasValidRowProduct(row)
                ? addQty * rupeesToPaise(row.rateRupees)
                : 0;
              return (
                <div
                  key={row.key}
                  className="rounded-2xl border border-ledger-borderLight bg-white/80 p-3 space-y-2.5"
                >
                  <div className="grid grid-cols-12 gap-2 items-end">
                    <div className="col-span-12 sm:col-span-5">
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-[10px] font-semibold uppercase text-ledger-muted">
                          Flour Name / Variety
                        </label>
                        {row.useCustomFlour && products.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              updateLine(row.key, {
                                useCustomFlour: false,
                                customName: "",
                                productId: "",
                              })
                            }
                            className="text-[10px] font-bold text-ledger-teal hover:underline"
                          >
                            Saved list
                          </button>
                        )}
                      </div>

                      {catalogLoaded && !row.useCustomFlour && products.length > 0 ? (
                        <select
                          value={row.productId}
                          onChange={(e) => {
                            if (e.target.value === "__OTHER_ATTA__") {
                              updateLine(row.key, {
                                useCustomFlour: true,
                                productId: "",
                                customName: "",
                              });
                            } else {
                              updateLine(row.key, {
                                productId: e.target.value
                                  ? Number(e.target.value)
                                  : "",
                              });
                            }
                          }}
                          className="w-full rounded-xl border border-ledger-border bg-white px-2.5 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-ledger-teal"
                        >
                          <option value="">Select flour...</option>
                          {products.map((p) => {
                            const pTotal = Math.max(
                              p.currentStock,
                              p.totalStock || p.currentStock
                            );
                            return (
                              <option key={p.id} value={p.id}>
                                {p.name} ({p.currentStock}/{pTotal} katta)
                              </option>
                            );
                          })}
                          <option value="__OTHER_ATTA__">+ Add Other Atta</option>
                        </select>
                      ) : (
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            placeholder="Flour name (e.g. Chakki Atta)"
                            value={row.customName}
                            onChange={(e) =>
                              updateLine(row.key, { customName: e.target.value })
                            }
                            className="flex-1 min-w-0 rounded-xl border border-ledger-border bg-white px-2.5 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-ledger-teal"
                          />
                          <input
                            type="number"
                            inputMode="numeric"
                            min="1"
                            value={row.bagWeightKg}
                            onChange={(e) =>
                              updateLine(row.key, { bagWeightKg: e.target.value })
                            }
                            title="Pack weight (kg): 5kg=6 bags/katta, 10kg=3 bags/katta"
                            placeholder="kg"
                            className="w-16 rounded-xl border border-ledger-border bg-white px-2 py-2 text-xs font-bold tabular-nums text-center focus:outline-none focus:ring-2 focus:ring-ledger-teal"
                          />
                        </div>
                      )}
                    </div>

                    <div className="col-span-4 sm:col-span-2">
                      <label className="block text-[10px] font-semibold uppercase text-ledger-muted mb-1">
                        Add Katta
                      </label>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="1"
                        value={row.quantity}
                        onChange={(e) =>
                          updateLine(row.key, { quantity: e.target.value })
                        }
                        className="w-full rounded-xl border border-ledger-border bg-white px-2.5 py-2 text-xs font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-ledger-teal"
                      />
                    </div>

                    <div className="col-span-5 sm:col-span-3">
                      <label className="block text-[10px] font-semibold uppercase text-ledger-muted mb-1">
                        Rate (₹/katta)
                      </label>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        value={row.rateRupees}
                        onChange={(e) =>
                          updateLine(row.key, { rateRupees: e.target.value })
                        }
                        placeholder="1480"
                        className="w-full rounded-xl border border-ledger-border bg-white px-2.5 py-2 text-xs font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-ledger-teal"
                      />
                    </div>

                    <div className="col-span-3 sm:col-span-2 flex items-center justify-between sm:justify-end gap-1.5 pb-1">
                      <span className="text-xs font-extrabold tabular-nums text-ledger-ink">
                        {formatINR(rowTotal)}
                      </span>
                      {items.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeLine(row.key)}
                          className="text-ledger-muted hover:text-ledger-terracotta p-1"
                          aria-label="Remove row"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Damages Checkbox & Katta/Bag Input */}
                  <div className="space-y-2 pt-2 border-t border-ledger-borderLight/70">
                    <label className="inline-flex items-center gap-2 cursor-pointer select-none">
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
                        className="w-4 h-4 rounded accent-ledger-terracotta"
                      />
                      <span className="text-xs font-bold text-ledger-ink">
                        Damages
                      </span>
                      <span className="text-[11px] text-ledger-secondary">
                        (Mark damaged katta or bags from this stock)
                      </span>
                    </label>

                    {row.hasDamages && (
                      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 rounded-xl border border-ledger-terracotta/30 bg-ledger-terracottaLight/60 p-2.5">
                        <div className="inline-flex rounded-lg border border-ledger-terracotta/30 bg-white p-0.5 shrink-0 self-start">
                          {(["KATTA", "BAG"] as const).map((unit) => (
                            <button
                              key={unit}
                              type="button"
                              onClick={() =>
                                updateLine(row.key, { damagedUnit: unit })
                              }
                              className={`px-3 py-1 rounded-md text-[11px] font-bold transition-colors ${
                                row.damagedUnit === unit
                                  ? "bg-ledger-terracotta text-white"
                                  : "text-ledger-secondary hover:text-ledger-ink"
                              }`}
                            >
                              {unit === "KATTA" ? "Katta" : "Bag"}
                            </button>
                          ))}
                        </div>

                        <div className="flex items-center gap-2">
                          <label className="text-[11px] font-semibold text-ledger-ink shrink-0">
                            Damaged{" "}
                            {row.damagedUnit === "KATTA" ? "Katta" : "Bags"}:
                          </label>
                          <input
                            type="number"
                            inputMode="numeric"
                            min="1"
                            value={row.damagedQuantity}
                            onChange={(e) =>
                              updateLine(row.key, {
                                damagedQuantity: e.target.value,
                              })
                            }
                            placeholder="1"
                            className="w-20 rounded-lg border border-ledger-terracotta/40 bg-white px-2.5 py-1.5 text-xs font-bold tabular-nums text-center focus:outline-none focus:ring-2 focus:ring-ledger-terracotta"
                          />
                        </div>

                        <p className="text-[11px] text-ledger-terracotta font-semibold sm:ml-auto">
                          {dmgQty > 0 ? (
                            row.damagedUnit === "KATTA" ? (
                              perKatta > 1 ? (
                                <>
                                  {dmgQty} katta →{" "}
                                  <strong>
                                    +{dmgPreview.movedToLooseBags} loose bags
                                  </strong>{" "}
                                  (Retail sellable)
                                </>
                              ) : (
                                <>
                                  {dmgQty} katta unsellable (kept in total
                                  stock)
                                </>
                              )
                            ) : (
                              <>
                                {dmgQty} {dmgQty === 1 ? "bag" : "bags"}{" "}
                                unsellable (kept in total stock)
                              </>
                            )
                          ) : (
                            "Enter damaged qty"
                          )}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Individual Current Stock / Total Stock field */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-ledger-borderLight/70 text-[11px]">
                    {row.useCustomFlour ? (
                      <div className="flex items-center gap-2">
                        <label className="text-[10px] font-semibold uppercase tracking-wider text-ledger-secondary shrink-0">
                          Initial / Current Stock:
                        </label>
                        <input
                          type="number"
                          inputMode="numeric"
                          min="0"
                          value={row.initialStock}
                          onChange={(e) =>
                            updateLine(row.key, { initialStock: e.target.value })
                          }
                          placeholder="0"
                          className="w-20 rounded-lg border border-ledger-border bg-white px-2 py-1 text-xs font-bold tabular-nums text-center focus:outline-none focus:ring-2 focus:ring-ledger-teal"
                        />
                        <span className="text-ledger-muted">katta</span>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-ledger-secondary">
                          Current / Total Stock:
                        </span>
                        <span className="font-extrabold tabular-nums text-ledger-ink">
                          {selectedProd
                            ? `${selectedProd.currentStock} / ${prevTotal} katta`
                            : "—"}
                        </span>
                        {existingDmgText && (
                          <span className="rounded-md bg-ledger-terracottaLight px-1.5 py-0.5 text-[10px] font-bold text-ledger-terracotta">
                            Dmg: {existingDmgText}
                          </span>
                        )}
                      </div>
                    )}

                    <div className="flex items-center sm:justify-end gap-1.5">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-ledger-secondary">
                        After Adding:
                      </span>
                      <span className="font-extrabold tabular-nums text-ledger-teal">
                        {hasValidRowProduct(row)
                          ? `${newCurrentStock} / ${newTotalStock} katta`
                          : "—"}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>

        {/* 4. Totals & Payment Summary */}
        <Card className="p-4 sm:p-5 space-y-3">
          {lineItemsTotalPaise === 0 && (
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-ledger-secondary mb-1">
                Total Bill Amount (₹)
              </label>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                placeholder="Enter total invoice amount"
                value={manualTotalRupees}
                onChange={(e) => setManualTotalRupees(e.target.value)}
                className="w-full rounded-xl border border-ledger-border bg-white px-3.5 py-3 text-lg font-extrabold tabular-nums focus:outline-none focus:ring-2 focus:ring-ledger-teal"
              />
            </div>
          )}

          {paymentStatus === "PARTIAL" && (
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-ledger-secondary mb-1">
                Amount Paid Now (₹)
              </label>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                placeholder="0"
                value={paidAmountRupees}
                onChange={(e) => setPaidAmountRupees(e.target.value)}
                className="w-full rounded-xl border border-ledger-border bg-white px-3.5 py-2.5 text-sm font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-ledger-teal"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-ledger-secondary mb-1">
              Notes (Optional)
            </label>
            <input
              type="text"
              placeholder="e.g., Truck #DL-1L-8821, 50kg bags verified"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-xl border border-ledger-border bg-white px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-ledger-teal"
            />
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-ledger-borderLight">
            <div>
              <p className="text-xs text-ledger-secondary">Total Mill Bill</p>
              <p className="text-2xl font-extrabold tabular-nums text-ledger-ink">
                {formatINR(effectiveTotalPaise)}
              </p>
            </div>
            <button
              type="submit"
              disabled={submitting || uploading}
              className="inline-flex items-center gap-2 rounded-2xl bg-ledger-teal hover:bg-ledger-tealDark disabled:opacity-60 px-6 py-3.5 text-sm font-bold text-white shadow-sm transition-colors"
            >
              <Check className="w-4 h-4" />
              {submitting ? "Saving..." : "Save Stock Entry"}
            </button>
          </div>
        </Card>
      </form>
    </div>
  );
}

export default function NewPurchasePage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4 max-w-3xl mx-auto animate-pulse">
          <div className="h-12 rounded-2xl bg-ledger-surface" />
          <div className="h-48 rounded-[20px] bg-ledger-surface" />
          <div className="h-64 rounded-[20px] bg-ledger-surface" />
        </div>
      }
    >
      <NewPurchaseContent />
    </Suspense>
  );
}
