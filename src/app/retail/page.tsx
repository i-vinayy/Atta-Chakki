"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  Plus,
  Trash2,
  Check,
  Store,
  UserPlus,
  ShoppingBag,
  Info,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/ToastProvider";
import { formatINR, paiseToRupees, rupeesToPaise } from "@/lib/money";
import {
  applyRetailBagDeduction,
  getBagsPerKatta,
  getTotalAvailableBags,
} from "@/lib/units";

interface Product {
  id: number;
  name: string;
  brand: string;
  bagWeightKg: number;
  currentStock: number;
  totalStock?: number;
  looseBagsSold?: number;
  looseBagsAvailable?: number;
  damagedKatta?: number;
  damagedBags?: number;
  sellingPricePaise: number;
}

interface Party {
  id: number;
  name: string;
  phone: string;
  address: string;
  currentBalancePaise: number;
}

interface RetailLineDraft {
  key: string;
  productId: number | "";
  quantity: string;
  rateRupees: string;
}

export default function RetailSalePage() {
  const router = useRouter();
  const { showToast } = useToast();

  const [customers, setCustomers] = useState<Party[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [productsLoaded, setProductsLoaded] = useState(false);

  const [customerMode, setCustomerMode] = useState<
    "WALK_IN" | "EXISTING" | "NEW"
  >("WALK_IN");
  const [walkInName, setWalkInName] = useState("");
  const [walkInPhone, setWalkInPhone] = useState("");
  const [partyId, setPartyId] = useState<string>("");
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newAddress, setNewAddress] = useState("");

  const [invoiceDate, setInvoiceDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [discountRupees, setDiscountRupees] = useState("");
  const [paymentModeChoice, setPaymentModeChoice] = useState<
    "PAID" | "PARTIAL" | "UNPAID"
  >("PAID");
  const [paidAmountRupees, setPaidAmountRupees] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("CASH");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [items, setItems] = useState<RetailLineDraft[]>([
    { key: "1", productId: "", quantity: "1", rateRupees: "" },
  ]);

  useEffect(() => {
    Promise.all([
      fetch("/api/parties?type=CUSTOMER", { cache: "no-store" }).then((r) =>
        r.json()
      ),
      fetch("/api/products", { cache: "no-store" }).then((r) => r.json()),
    ])
      .then(([partyRes, prodRes]) => {
        const custList: Party[] = partyRes.parties || [];
        setCustomers(custList);
        if (custList.length > 0) {
          setPartyId(String(custList[0].id));
        }

        const prodList: Product[] = prodRes.products || [];
        setProducts(prodList);
        if (prodList.length > 0) {
          // Prefer a 5kg or 10kg product first for retail convenience if available
          const preferred =
            prodList.find(
              (p) => p.bagWeightKg === 5 || p.bagWeightKg === 10
            ) || prodList[0];
          const perKatta = getBagsPerKatta(preferred.bagWeightKg);
          const suggestedPerBagPaise =
            perKatta > 1
              ? Math.round(preferred.sellingPricePaise / perKatta)
              : preferred.sellingPricePaise;
          setItems([
            {
              key: "1",
              productId: preferred.id,
              quantity: "1",
              rateRupees: String(paiseToRupees(suggestedPerBagPaise)),
            },
          ]);
        }
      })
      .catch(() => {})
      .finally(() => setProductsLoaded(true));
  }, []);

  const addLine = () => {
    setItems((prev) => [
      ...prev,
      {
        key: `${Date.now()}-${Math.random()}`,
        productId: "",
        quantity: "1",
        rateRupees: "",
      },
    ]);
  };

  const updateLine = (key: string, patch: Partial<RetailLineDraft>) => {
    setItems((prev) =>
      prev.map((row) => {
        if (row.key !== key) return row;
        const next = { ...row, ...patch };
        if (patch.productId !== undefined && patch.productId !== "") {
          const prod = products.find((p) => p.id === patch.productId);
          if (prod) {
            const perKatta = getBagsPerKatta(prod.bagWeightKg);
            const suggestedPerBagPaise =
              perKatta > 1
                ? Math.round(prod.sellingPricePaise / perKatta)
                : prod.sellingPricePaise;
            next.rateRupees = String(paiseToRupees(suggestedPerBagPaise));
          }
        }
        return next;
      })
    );
  };

  const removeLine = (key: string) => {
    setItems((prev) => prev.filter((r) => r.key !== key));
  };

  const subtotalPaise = items.reduce((sum, row) => {
    if (!row.productId) return sum;
    const qty = Math.max(0, Math.round(Number(row.quantity) || 0));
    const rate = rupeesToPaise(row.rateRupees);
    return sum + qty * rate;
  }, 0);

  const discountPaise = rupeesToPaise(discountRupees);
  const totalAmountPaise = Math.max(0, subtotalPaise - discountPaise);

  // Cumulative bag preview per product across rows in this bill
  const qtyByProductSoFar = new Map<number, number>();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validItems = items
      .filter((r) => r.productId !== "" && Number(r.quantity) > 0)
      .map((r) => ({
        productId: Number(r.productId),
        unitType: "BAG" as const,
        quantity: Math.round(Number(r.quantity)),
        ratePaise: rupeesToPaise(r.rateRupees),
      }));

    if (validItems.length === 0) {
      showToast({ title: "Add at least one flour item", variant: "error" });
      return;
    }

    if (customerMode === "EXISTING" && !partyId) {
      showToast({ title: "Select a customer", variant: "error" });
      return;
    }
    if (customerMode === "NEW" && !newName.trim()) {
      showToast({ title: "Enter customer name", variant: "error" });
      return;
    }
    if (
      customerMode === "WALK_IN" &&
      paymentModeChoice !== "PAID" &&
      !walkInName.trim()
    ) {
      showToast({
        title: "Enter customer name for partial / Udhaar bill",
        description: "Or switch to Paid for anonymous walk-in sales.",
        variant: "error",
      });
      return;
    }

    setSubmitting(true);
    try {
      const paidPaise =
        paymentModeChoice === "PAID"
          ? totalAmountPaise
          : paymentModeChoice === "PARTIAL"
            ? rupeesToPaise(paidAmountRupees)
            : 0;

      const isWalkIn =
        customerMode === "WALK_IN" && paymentModeChoice === "PAID";

      const res = await fetch("/api/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          saleType: "RETAIL",
          isWalkIn,
          partyId: customerMode === "EXISTING" ? Number(partyId) : null,
          customerName:
            customerMode === "WALK_IN"
              ? walkInName.trim() || "Walk-in Customer"
              : customerMode === "NEW"
                ? newName.trim()
                : undefined,
          customerPhone:
            customerMode === "WALK_IN"
              ? walkInPhone.trim()
              : customerMode === "NEW"
                ? newPhone.trim()
                : undefined,
          customerAddress:
            customerMode === "NEW" ? newAddress.trim() : undefined,
          invoiceDate,
          items: validItems,
          discountPaise,
          includePreviousBalance: false,
          paidAmountPaise: paidPaise,
          paymentStatus: paymentModeChoice,
          paymentMode: paymentMethod,
          notes,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save retail bill");

      showToast({
        title: `Retail Bill ${data.invoice.invoiceNumber} Saved`,
        description: "Synced with Total Earnings & bag/katta stock rules!",
      });
      window.dispatchEvent(new CustomEvent("atta-data-updated"));
      router.push(`/invoices/${data.invoice.id}`);
    } catch (err: any) {
      showToast({
        title: "Retail Bill Error",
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
          href="/"
          className="rounded-xl border border-ledger-border bg-ledger-surface p-2 text-ledger-ink hover:bg-ledger-elevated"
        >
          <ArrowLeft className="w-4 h-4" />
        </Link>
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-ledger-ink">
            Retail Sale (Bag Billing)
          </h1>
          <p className="text-xs text-ledger-secondary">
            Sell individual bags — synced directly with Total Earnings
          </p>
        </div>
      </div>

      {/* Katta-to-Bag Rule Banner */}
      <div className="flex items-start gap-2.5 rounded-2xl border border-ledger-teal/25 bg-ledger-tealLight/70 px-4 py-3 text-xs text-ledger-ink">
        <Info className="w-4 h-4 text-ledger-teal shrink-0 mt-0.5" />
        <div className="space-y-0.5">
          <p className="font-bold text-ledger-teal">
            Automatic Katta Deduction Rules
          </p>
          <p className="text-[11px] text-ledger-secondary leading-relaxed">
            <strong>5kg:</strong> 1 katta = 6 bags (deducts 1 katta only when 6
            bags are sold) · <strong>10kg:</strong> 1 katta = 3 bags (deducts 1
            katta only when 3 bags are sold) · <strong>Others:</strong> 1 katta
            = 1 bag. Loose sales under 6 (5kg) or 3 (10kg) keep the katta stock
            unchanged.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* 1. Customer Selection */}
        <Card className="p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-ledger-ink">1. Customer</h2>
            <div className="inline-flex rounded-xl border border-ledger-border bg-ledger-bg p-0.5">
              <button
                type="button"
                onClick={() => setCustomerMode("WALK_IN")}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold ${
                  customerMode === "WALK_IN"
                    ? "bg-ledger-teal text-white"
                    : "text-ledger-secondary"
                }`}
              >
                <ShoppingBag className="w-3.5 h-3.5" /> Walk-in
              </button>
              <button
                type="button"
                onClick={() => setCustomerMode("EXISTING")}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold ${
                  customerMode === "EXISTING"
                    ? "bg-ledger-teal text-white"
                    : "text-ledger-secondary"
                }`}
              >
                <Store className="w-3.5 h-3.5" /> Saved
              </button>
              <button
                type="button"
                onClick={() => setCustomerMode("NEW")}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold ${
                  customerMode === "NEW"
                    ? "bg-ledger-teal text-white"
                    : "text-ledger-secondary"
                }`}
              >
                <UserPlus className="w-3.5 h-3.5" /> New
              </button>
            </div>
          </div>

          {customerMode === "WALK_IN" ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                placeholder="Customer Name (Optional — defaults to Walk-in)"
                value={walkInName}
                onChange={(e) => setWalkInName(e.target.value)}
                className="rounded-xl border border-ledger-border bg-white px-3.5 py-2.5 text-sm font-medium"
              />
              <input
                type="tel"
                placeholder="WhatsApp Phone (Optional)"
                value={walkInPhone}
                onChange={(e) => setWalkInPhone(e.target.value)}
                className="rounded-xl border border-ledger-border bg-white px-3.5 py-2.5 text-sm font-medium"
              />
            </div>
          ) : customerMode === "EXISTING" ? (
            <select
              value={partyId}
              onChange={(e) => setPartyId(e.target.value)}
              className="w-full rounded-xl border border-ledger-border bg-white px-3.5 py-3 text-sm font-semibold text-ledger-ink"
              required
            >
              <option value="">-- Choose Saved Customer --</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.phone ? `(${c.phone})` : ""}
                </option>
              ))}
            </select>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                placeholder="Customer Name *"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="rounded-xl border border-ledger-border bg-white px-3.5 py-2.5 text-sm font-medium"
                required
              />
              <input
                type="tel"
                placeholder="WhatsApp Phone (10 digits)"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                className="rounded-xl border border-ledger-border bg-white px-3.5 py-2.5 text-sm font-medium"
              />
              <input
                type="text"
                placeholder="Address (Optional)"
                value={newAddress}
                onChange={(e) => setNewAddress(e.target.value)}
                className="rounded-xl border border-ledger-border bg-white px-3.5 py-2.5 text-sm font-medium"
              />
            </div>
          )}
        </Card>

        {/* 2. Flour Bags */}
        <Card className="p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-ledger-ink">
              2. Flour Items & Bags
            </h2>
            <button
              type="button"
              onClick={addLine}
              className="inline-flex items-center gap-1 rounded-xl bg-ledger-tealLight px-3 py-1.5 text-xs font-bold text-ledger-teal hover:bg-ledger-teal hover:text-white transition-colors"
            >
              <Plus className="w-3.5 h-3.5" /> Add Item
            </button>
          </div>

          {productsLoaded && products.length === 0 && (
            <div className="rounded-2xl border border-ledger-teal/30 bg-ledger-tealLight p-3.5 flex items-center justify-between gap-3">
              <p className="text-xs font-bold text-ledger-ink">
                No flour stock added yet. Add stock first from Factory / Add Stock.
              </p>
              <Link
                href="/purchases/new"
                className="shrink-0 rounded-xl bg-ledger-teal px-3 py-2 text-xs font-bold text-white"
              >
                Add Stock
              </Link>
            </div>
          )}

          <div className="space-y-2.5">
            {items.map((row) => {
              const prod = products.find((p) => p.id === row.productId);
              const qty = Math.max(0, Math.round(Number(row.quantity) || 0));
              const lineTotal = qty * rupeesToPaise(row.rateRupees);

              let preview = null;
              if (prod) {
                const prevLoose =
                  (prod.looseBagsSold || 0) +
                  (qtyByProductSoFar.get(prod.id) || 0);
                qtyByProductSoFar.set(
                  prod.id,
                  (qtyByProductSoFar.get(prod.id) || 0) + qty
                );
                const perKatta = getBagsPerKatta(prod.bagWeightKg);
                const totalBagsAvail = getTotalAvailableBags(
                  prod.currentStock,
                  prod.bagWeightKg,
                  prod.looseBagsSold || 0,
                  prod.damagedBags || 0,
                  prod.looseBagsAvailable || 0
                );
                const deduction = applyRetailBagDeduction({
                  currentStockKatta: prod.currentStock,
                  looseBagsSold: prevLoose,
                  looseBagsAvailable: prod.looseBagsAvailable || 0,
                  bagWeightKg: prod.bagWeightKg,
                  bagsSold: qty,
                });
                preview = { perKatta, totalBagsAvail, deduction };
              }

              return (
                <div
                  key={row.key}
                  className="rounded-2xl border border-ledger-borderLight bg-white/85 p-3 space-y-2"
                >
                  <div className="grid grid-cols-12 gap-2 items-end">
                    <div className="col-span-12 sm:col-span-5">
                      <label className="block text-[10px] font-semibold uppercase text-ledger-muted mb-1">
                        Flour Variety
                      </label>
                      <select
                        value={row.productId}
                        onChange={(e) =>
                          updateLine(row.key, {
                            productId: e.target.value
                              ? Number(e.target.value)
                              : "",
                          })
                        }
                        className="w-full rounded-xl border border-ledger-border bg-white px-2.5 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-ledger-teal"
                        required
                      >
                        <option value="">Select flour...</option>
                        {products.map((p) => {
                          const pk = getBagsPerKatta(p.bagWeightKg);
                          const bagsTotal = getTotalAvailableBags(
                            p.currentStock,
                            p.bagWeightKg,
                            p.looseBagsSold || 0,
                            p.damagedBags || 0,
                            p.looseBagsAvailable || 0
                          );
                          return (
                            <option key={p.id} value={p.id}>
                              {p.name} ({p.currentStock} katta
                              {pk > 1 || (p.looseBagsAvailable || 0) > 0
                                ? ` · ${bagsTotal} sellable bags`
                                : ""}
                              )
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    <div className="col-span-4 sm:col-span-2">
                      <label className="block text-[10px] font-semibold uppercase text-ledger-muted mb-1">
                        Bags
                      </label>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="1"
                        value={row.quantity}
                        onChange={(e) =>
                          updateLine(row.key, { quantity: e.target.value })
                        }
                        className="w-full rounded-xl border border-ledger-border bg-white px-2.5 py-2 text-xs font-bold tabular-nums"
                        required
                      />
                    </div>

                    <div className="col-span-5 sm:col-span-3">
                      <label className="block text-[10px] font-semibold uppercase text-ledger-muted mb-1">
                        Rate (₹/bag)
                      </label>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        value={row.rateRupees}
                        onChange={(e) =>
                          updateLine(row.key, { rateRupees: e.target.value })
                        }
                        className="w-full rounded-xl border border-ledger-border bg-white px-2.5 py-2 text-xs font-bold tabular-nums"
                        required
                      />
                    </div>

                    <div className="col-span-3 sm:col-span-2 flex items-center justify-end gap-1.5 pb-1">
                      <span className="text-xs font-extrabold tabular-nums text-ledger-ink">
                        {formatINR(lineTotal)}
                      </span>
                      {items.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeLine(row.key)}
                          className="text-ledger-muted hover:text-ledger-terracotta p-1"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {prod && preview && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-1 border-t border-ledger-borderLight/60">
                      <span className="text-ledger-secondary">
                        {prod.bagWeightKg}kg ·{" "}
                        {preview.perKatta > 1 ? (
                          <>
                            <strong>1 katta = {preview.perKatta} bags</strong>
                            {preview.deduction.usedFromLoose > 0 && (
                              <span className="text-ledger-teal font-semibold">
                                {" "}
                                · Uses {preview.deduction.usedFromLoose} loose
                                bag(s) first
                              </span>
                            )}{" "}
                            ·{" "}
                            {preview.deduction.kattaDeducted > 0 ? (
                              <span className="text-ledger-terracotta font-semibold">
                                Deducts {preview.deduction.kattaDeducted} katta →{" "}
                                {preview.deduction.nextStockKatta} katta left
                                {preview.deduction.nextLooseBagsSold > 0
                                  ? ` (${preview.deduction.nextLooseBagsSold}/${preview.perKatta} loose)`
                                  : ""}
                              </span>
                            ) : (
                              <span className="text-ledger-teal font-semibold">
                                Katta stays {prod.currentStock}
                                {preview.deduction.nextLooseBagsSold > 0
                                  ? ` (${preview.deduction.nextLooseBagsSold}/${preview.perKatta} loose sold)`
                                  : ""}
                              </span>
                            )}
                          </>
                        ) : (
                          <span>1 katta = 1 bag (deducts {qty} katta)</span>
                        )}
                      </span>
                      <Badge
                        tone={
                          preview.totalBagsAvail < qty ? "terracotta" : "green"
                        }
                      >
                        Avail: {prod.currentStock} katta
                        {preview.perKatta > 1
                          ? ` (${preview.totalBagsAvail} bags)`
                          : ""}
                      </Badge>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </Card>

        {/* 3. Billing & Payment */}
        <Card className="p-4 sm:p-5 space-y-4">
          <h2 className="text-sm font-bold text-ledger-ink">
            3. Billing & Payment
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-ledger-secondary mb-1">
                Bill Date
              </label>
              <input
                type="date"
                value={invoiceDate}
                onChange={(e) => setInvoiceDate(e.target.value)}
                className="w-full rounded-xl border border-ledger-border bg-white px-3 py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-ledger-secondary mb-1">
                Discount (₹)
              </label>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                placeholder="0"
                value={discountRupees}
                onChange={(e) => setDiscountRupees(e.target.value)}
                className="w-full rounded-xl border border-ledger-border bg-white px-3 py-2.5 text-sm font-bold tabular-nums"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-ledger-secondary mb-1">
                Payment Status
              </label>
              <div className="grid grid-cols-3 gap-1">
                {(["PAID", "PARTIAL", "UNPAID"] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setPaymentModeChoice(st)}
                    className={`rounded-xl border py-2.5 text-[11px] font-bold ${
                      paymentModeChoice === st
                        ? "bg-ledger-teal text-white border-ledger-teal"
                        : "bg-white text-ledger-secondary border-ledger-border"
                    }`}
                  >
                    {st === "UNPAID" ? "Udhaar" : st}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {paymentModeChoice !== "UNPAID" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-2xl bg-ledger-greenLight/50 border border-ledger-green/25 p-3">
              {paymentModeChoice === "PARTIAL" && (
                <div>
                  <label className="block text-[11px] font-bold text-ledger-green mb-1">
                    Amount Paid Now (₹)
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    placeholder="0"
                    value={paidAmountRupees}
                    onChange={(e) => setPaidAmountRupees(e.target.value)}
                    className="w-full rounded-xl border border-ledger-border bg-white px-3 py-2 text-sm font-bold tabular-nums"
                    required
                  />
                </div>
              )}
              <div>
                <label className="block text-[11px] font-bold text-ledger-green mb-1">
                  Received Via
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="w-full rounded-xl border border-ledger-border bg-white px-3 py-2 text-sm font-semibold"
                >
                  <option value="CASH">Cash</option>
                  <option value="UPI">UPI / GPay / PhonePe</option>
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                </select>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-ledger-secondary mb-1">
              Note (Optional)
            </label>
            <input
              type="text"
              placeholder="e.g., Retail counter sale"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-xl border border-ledger-border bg-white px-3.5 py-2.5 text-sm"
            />
          </div>

          <div className="rounded-2xl bg-ledger-elevated/60 border border-ledger-border p-4 space-y-1.5">
            <div className="flex justify-between text-xs text-ledger-secondary">
              <span>Subtotal</span>
              <span className="font-bold tabular-nums">
                {formatINR(subtotalPaise)}
              </span>
            </div>
            {discountPaise > 0 && (
              <div className="flex justify-between text-xs text-ledger-green">
                <span>Discount</span>
                <span className="font-bold tabular-nums">
                  -{formatINR(discountPaise)}
                </span>
              </div>
            )}
            <div className="flex justify-between text-base font-extrabold text-ledger-ink pt-1 border-t border-ledger-border">
              <span>Retail Bill Total</span>
              <span className="tabular-nums">{formatINR(totalAmountPaise)}</span>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full flex items-center justify-center gap-2 rounded-2xl bg-ledger-teal hover:bg-ledger-tealDark disabled:opacity-60 text-white font-bold py-4 text-sm shadow-md transition-colors"
          >
            <Check className="w-4 h-4" />
            {submitting
              ? "Saving Retail Bill..."
              : "Save Retail Sale & Sync Earnings"}
          </button>
        </Card>
      </form>
    </div>
  );
}
