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
  Truck,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/ToastProvider";
import { formatINR, paiseToRupees, rupeesToPaise } from "@/lib/money";

interface Product {
  id: number;
  name: string;
  brand: string;
  bagWeightKg: number;
  currentStock: number;
  sellingPricePaise: number;
}

interface Party {
  id: number;
  name: string;
  phone: string;
  address: string;
  currentBalancePaise: number;
}

interface InvoiceLineDraft {
  key: string;
  productId: number | "";
  quantity: string;
  rateRupees: string;
}

export default function NewInvoicePage() {
  const router = useRouter();
  const { showToast } = useToast();

  const [customers, setCustomers] = useState<Party[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [productsLoaded, setProductsLoaded] = useState(false);

  const [customerMode, setCustomerMode] = useState<"EXISTING" | "NEW">(
    "EXISTING"
  );
  const [partyId, setPartyId] = useState<string>("");
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newAddress, setNewAddress] = useState("");

  const [invoiceDate, setInvoiceDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [discountRupees, setDiscountRupees] = useState("");
  const [includePreviousBalance, setIncludePreviousBalance] = useState(true);
  const [paymentModeChoice, setPaymentModeChoice] = useState<
    "PAID" | "PARTIAL" | "UNPAID"
  >("UNPAID");
  const [paidAmountRupees, setPaidAmountRupees] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("CASH");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [items, setItems] = useState<InvoiceLineDraft[]>([
    { key: "1", productId: "", quantity: "5", rateRupees: "" },
  ]);

  useEffect(() => {
    try {
      const savedDraft = sessionStorage.getItem("atta-invoice-draft-v1");
      if (savedDraft) {
        const d = JSON.parse(savedDraft);
        if (d.customerMode === "NEW" || d.customerMode === "EXISTING") {
          setCustomerMode(d.customerMode);
        }
        if (typeof d.partyId === "string") setPartyId(d.partyId);
        if (typeof d.newName === "string") setNewName(d.newName);
        if (typeof d.newPhone === "string") setNewPhone(d.newPhone);
        if (typeof d.newAddress === "string") setNewAddress(d.newAddress);
        if (typeof d.invoiceDate === "string") setInvoiceDate(d.invoiceDate);
        if (typeof d.notes === "string") setNotes(d.notes);
      }
    } catch {
      // ignore storage errors
    }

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
          setPartyId((prev) => (prev ? prev : String(custList[0].id)));
        } else {
          setCustomerMode("NEW");
        }
        const prodList: Product[] = prodRes.products || [];
        setProducts(prodList);
        if (prodList.length > 0) {
          setItems((prev) => {
            if (prev.length === 1 && prev[0].productId === "") {
              return [
                {
                  key: prev[0].key,
                  productId: prodList[0].id,
                  quantity: prev[0].quantity || "5",
                  rateRupees: String(
                    paiseToRupees(prodList[0].sellingPricePaise)
                  ),
                },
              ];
            }
            return prev;
          });
        }
      })
      .catch(() => {})
      .finally(() => setProductsLoaded(true));
  }, []);

  const goToAddStock = () => {
    try {
      sessionStorage.setItem(
        "atta-invoice-draft-v1",
        JSON.stringify({
          customerMode,
          partyId,
          newName,
          newPhone,
          newAddress,
          invoiceDate,
          notes,
        })
      );
    } catch {
      // ignore storage errors
    }
    router.push("/purchases/new?returnTo=/invoices/new");
  };

  const selectedCustomer =
    customerMode === "EXISTING"
      ? customers.find((c) => String(c.id) === partyId) || null
      : null;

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

  const updateLine = (key: string, patch: Partial<InvoiceLineDraft>) => {
    setItems((prev) =>
      prev.map((row) => {
        if (row.key !== key) return row;
        const next = { ...row, ...patch };
        if (patch.productId !== undefined && patch.productId !== "") {
          const prod = products.find((p) => p.id === patch.productId);
          if (prod) {
            next.rateRupees = String(paiseToRupees(prod.sellingPricePaise));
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
  const previousBalancePaise =
    selectedCustomer && includePreviousBalance
      ? selectedCustomer.currentBalancePaise
      : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validItems = items
      .filter((r) => r.productId !== "" && Number(r.quantity) > 0)
      .map((r) => ({
        productId: Number(r.productId),
        quantity: Math.round(Number(r.quantity)),
        ratePaise: rupeesToPaise(r.rateRupees),
      }));

    if (validItems.length === 0) {
      showToast({ title: "Add at least one flour item", variant: "error" });
      return;
    }

    if (customerMode === "EXISTING" && !partyId) {
      showToast({ title: "Select a shop/customer", variant: "error" });
      return;
    }
    if (customerMode === "NEW" && !newName.trim()) {
      showToast({ title: "Enter the new shop name", variant: "error" });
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

      const res = await fetch("/api/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          partyId: customerMode === "EXISTING" ? Number(partyId) : null,
          customerName: customerMode === "NEW" ? newName.trim() : undefined,
          customerPhone: customerMode === "NEW" ? newPhone.trim() : undefined,
          customerAddress:
            customerMode === "NEW" ? newAddress.trim() : undefined,
          invoiceDate,
          items: validItems,
          discountPaise,
          includePreviousBalance,
          paidAmountPaise: paidPaise,
          paymentStatus: paymentModeChoice,
          paymentMode: paymentMethod,
          notes,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to generate bill");

      try {
        sessionStorage.removeItem("atta-invoice-draft-v1");
      } catch {
        // ignore storage errors
      }
      showToast({
        title: `Invoice ${data.invoice.invoiceNumber} Created`,
        description: "Stock updated & ready to share on WhatsApp!",
      });
      window.dispatchEvent(new CustomEvent("atta-data-updated"));
      router.push(`/invoices/${data.invoice.id}`);
    } catch (err: any) {
      showToast({
        title: "Invoice Error",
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
          href="/invoices"
          className="rounded-xl border border-ledger-border bg-ledger-surface p-2 text-ledger-ink hover:bg-ledger-elevated"
        >
          <ArrowLeft className="w-4 h-4" />
        </Link>
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-ledger-ink">
            Create Wholesale Invoice
          </h1>
          <p className="text-xs text-ledger-secondary">
            Stock auto-deducts & customer Khata balance updates immediately
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* 1. Customer Selection */}
        <Card className="p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-ledger-ink">
              1. Small Shop / Customer
            </h2>
            <div className="inline-flex rounded-xl border border-ledger-border bg-ledger-bg p-0.5">
              <button
                type="button"
                onClick={() => setCustomerMode("EXISTING")}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold ${
                  customerMode === "EXISTING"
                    ? "bg-ledger-teal text-white"
                    : "text-ledger-secondary"
                }`}
              >
                <Store className="w-3.5 h-3.5" /> Existing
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
                <UserPlus className="w-3.5 h-3.5" /> New Shop
              </button>
            </div>
          </div>

          {customerMode === "EXISTING" ? (
            <div className="space-y-2.5">
              <select
                value={partyId}
                onChange={(e) => setPartyId(e.target.value)}
                className="w-full rounded-xl border border-ledger-border bg-white px-3.5 py-3 text-sm font-semibold text-ledger-ink"
                required
              >
                <option value="">-- Choose Small Shop --</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.phone ? `(${c.phone})` : ""}
                  </option>
                ))}
              </select>

              {selectedCustomer && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-ledger-elevated/50 border border-ledger-borderLight px-3.5 py-2.5 text-xs">
                  <div>
                    <span className="text-ledger-secondary">
                      Previous Udhaar Balance:{" "}
                    </span>
                    <span
                      className={`font-extrabold tabular-nums ${
                        selectedCustomer.currentBalancePaise > 0
                          ? "text-ledger-terracotta"
                          : "text-ledger-green"
                      }`}
                    >
                      {formatINR(selectedCustomer.currentBalancePaise)}
                    </span>
                  </div>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-ledger-ink">
                    <input
                      type="checkbox"
                      checked={includePreviousBalance}
                      onChange={(e) =>
                        setIncludePreviousBalance(e.target.checked)
                      }
                      className="rounded accent-ledger-teal"
                    />
                    Show previous balance on bill
                  </label>
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                placeholder="Shop Name *"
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
                placeholder="Market / Address"
                value={newAddress}
                onChange={(e) => setNewAddress(e.target.value)}
                className="rounded-xl border border-ledger-border bg-white px-3.5 py-2.5 text-sm font-medium"
              />
            </div>
          )}
        </Card>

        {/* 2. Flour Line Items */}
        <Card className="p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-ledger-ink">
              2. Flour Items & Katta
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
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-ledger-teal/30 bg-ledger-tealLight p-3.5">
              <div>
                <p className="text-xs font-bold text-ledger-ink">
                  No flour varieties available in stock yet
                </p>
                <p className="text-[11px] text-ledger-secondary mt-0.5">
                  Add incoming flour stock first — you will return straight back to this invoice automatically.
                </p>
              </div>
              <button
                type="button"
                onClick={goToAddStock}
                className="shrink-0 inline-flex items-center justify-center gap-1.5 rounded-xl bg-ledger-teal hover:bg-ledger-tealDark px-3.5 py-2.5 text-xs font-bold text-white shadow-sm transition-colors"
              >
                <Truck className="w-4 h-4" />
                Add Stock
              </button>
            </div>
          )}

          <div className="space-y-2.5">
            {items.map((row) => {
              const prod = products.find((p) => p.id === row.productId);
              const lineTotal =
                (Number(row.quantity) || 0) * rupeesToPaise(row.rateRupees);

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
                        onChange={(e) => {
                          if (e.target.value === "__ADD_STOCK__") {
                            goToAddStock();
                            return;
                          }
                          updateLine(row.key, {
                            productId: e.target.value
                              ? Number(e.target.value)
                              : "",
                          });
                        }}
                        className="w-full rounded-xl border border-ledger-border bg-white px-2.5 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-ledger-teal"
                        required
                      >
                        <option value="">
                          {productsLoaded && products.length === 0
                            ? "No flour in stock..."
                            : "Select flour..."}
                        </option>
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.currentStock} katta in stock)
                          </option>
                        ))}
                        <option value="__ADD_STOCK__">
                          + Add Stock / Flour Variety →
                        </option>
                      </select>
                    </div>

                    <div className="col-span-4 sm:col-span-2">
                      <label className="block text-[10px] font-semibold uppercase text-ledger-muted mb-1">
                        Katta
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

                  {prod && (
                    <div className="flex items-center justify-between text-[11px] text-ledger-secondary">
                      <span>
                        {prod.brand} · {prod.bagWeightKg}kg/pack
                      </span>
                      <Badge
                        tone={
                          prod.currentStock < Number(row.quantity)
                            ? "terracotta"
                            : "green"
                        }
                      >
                        Stock: {prod.currentStock} katta
                      </Badge>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </Card>

        {/* 3. Billing, Payment & Summary */}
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
              Delivery / Bill Note
            </label>
            <input
              type="text"
              placeholder="e.g., Delivered by Tempo / Paid via GPay"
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
              <span>Current Bill Total</span>
              <span className="tabular-nums">{formatINR(totalAmountPaise)}</span>
            </div>
            {previousBalancePaise !== 0 && (
              <div className="flex justify-between text-xs text-ledger-terracotta font-semibold">
                <span>+ Previous Shop Balance</span>
                <span className="tabular-nums">
                  {formatINR(previousBalancePaise)}
                </span>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full flex items-center justify-center gap-2 rounded-2xl bg-ledger-teal hover:bg-ledger-tealDark disabled:opacity-60 text-white font-bold py-4 text-sm shadow-md transition-colors"
          >
            <Check className="w-4 h-4" />
            {submitting
              ? "Generating Bill..."
              : "Generate Invoice & Share on WhatsApp"}
          </button>
        </Card>
      </form>
    </div>
  );
}

