"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Package,
  Search,
  Edit3,
  AlertTriangle,
  Truck,
  Check,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/ToastProvider";
import { formatINR, paiseToRupees, rupeesToPaise } from "@/lib/money";

import { getBagsPerKatta } from "@/lib/units";

interface Product {
  id: number;
  name: string;
  brand: string;
  bagWeightKg: number;
  unitLabel: string;
  currentStock: number;
  totalStock?: number;
  looseBagsSold?: number;
  looseBagsAvailable?: number;
  damagedKatta?: number;
  damagedBags?: number;
  purchasePricePaise: number;
  sellingPricePaise: number;
  lowStockThreshold: number;
}

type StockFilter = "ALL" | "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK";

export default function InventoryPage() {
  const { showToast } = useToast();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<StockFilter>("ALL");

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [form, setForm] = useState({
    name: "",
    brand: "",
    bagWeightKg: "50",
    unitLabel: "50kg Katta",
    currentStock: "0",
    totalStock: "0",
    purchasePrice: "",
    sellingPrice: "",
    lowStockThreshold: "15",
  });

  const loadProducts = useCallback(async () => {
    try {
      const res = await fetch("/api/products", { cache: "no-store" });
      if (res.ok) {
        const d = await res.json();
        setProducts(d.products || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProducts();
    const handler = () => loadProducts();
    window.addEventListener("atta-data-updated", handler);
    return () => window.removeEventListener("atta-data-updated", handler);
  }, [loadProducts]);

  const openEditModal = (p: Product) => {
    setEditing(p);
    const total = Math.max(p.currentStock, p.totalStock || p.currentStock);
    setForm({
      name: p.name,
      brand: p.brand,
      bagWeightKg: String(p.bagWeightKg),
      unitLabel: p.unitLabel,
      currentStock: String(p.currentStock),
      totalStock: String(total),
      purchasePrice: String(paiseToRupees(p.purchasePricePaise)),
      sellingPrice: String(paiseToRupees(p.sellingPricePaise)),
      lowStockThreshold: String(p.lowStockThreshold),
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setSubmitting(true);
    try {
      const curStock = Math.max(0, Math.round(Number(form.currentStock) || 0));
      const totStock = Math.max(
        curStock,
        Math.round(Number(form.totalStock) || curStock)
      );
      const payload = {
        name: form.name.trim(),
        brand: form.brand.trim() || "Mill Fresh",
        bagWeightKg: Number(form.bagWeightKg) || 50,
        unitLabel:
          form.unitLabel.trim() || `${Number(form.bagWeightKg) || 50}kg Katta`,
        currentStock: curStock,
        totalStock: totStock,
        purchasePricePaise: rupeesToPaise(form.purchasePrice),
        sellingPricePaise: rupeesToPaise(form.sellingPrice),
        lowStockThreshold: Number(form.lowStockThreshold) || 10,
      };

      const url = editing ? `/api/products/${editing.id}` : "/api/products";
      const method = editing ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save flour item");

      showToast({
        title: editing ? "Flour Variety Updated" : "Flour Variety Added",
        description: `${payload.name} (${payload.currentStock}/${payload.totalStock} katta)`,
      });
      setModalOpen(false);
      loadProducts();
    } catch (err: any) {
      showToast({
        title: "Save Failed",
        description: err?.message,
        variant: "error",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const stats = useMemo(() => {
    const totalBags = products.reduce((s, p) => s + p.currentStock, 0);
    const totalWeightKg = products.reduce(
      (s, p) => s + p.currentStock * p.bagWeightKg,
      0
    );
    const lowCount = products.filter(
      (p) => p.currentStock > 0 && p.currentStock <= p.lowStockThreshold
    ).length;
    const outCount = products.filter((p) => p.currentStock <= 0).length;
    const stockValuePaise = products.reduce(
      (s, p) => s + p.currentStock * p.purchasePricePaise,
      0
    );
    return { totalBags, totalWeightKg, lowCount, outCount, stockValuePaise };
  }, [products]);

  const filtered = useMemo(() => {
    return products.filter((p) => {
      const q = search.trim().toLowerCase();
      const matchesSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q);
      if (!matchesSearch) return false;

      if (filter === "OUT_OF_STOCK") return p.currentStock <= 0;
      if (filter === "LOW_STOCK")
        return p.currentStock > 0 && p.currentStock <= p.lowStockThreshold;
      if (filter === "IN_STOCK")
        return p.currentStock > p.lowStockThreshold;
      return true;
    });
  }, [products, search, filter]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-ledger-ink tracking-tight">
            Flour Stock & Varieties
          </h1>
          <p className="text-xs text-ledger-secondary mt-0.5">
            Stock auto-increments on Mill Purchases & decrements on Sales Bills
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/purchases/new"
            className="inline-flex items-center gap-1.5 rounded-xl bg-ledger-teal hover:bg-ledger-tealDark px-4 py-2.5 text-xs font-bold text-white shadow-sm transition-colors"
          >
            <Truck className="w-4 h-4" />
            Stock In (Mill)
          </Link>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card className="p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ledger-secondary">
            Total Godown Stock
          </p>
          <p className="text-xl font-extrabold tabular-nums text-ledger-ink mt-1">
            {stats.totalBags} <span className="text-xs font-semibold">katta</span>
          </p>
          <p className="text-[11px] text-ledger-secondary mt-0.5">
            {(stats.totalWeightKg / 100).toFixed(1)} Quintals total
          </p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ledger-secondary">
            Stock Value (Cost)
          </p>
          <p className="text-xl font-extrabold tabular-nums text-ledger-teal mt-1">
            {formatINR(stats.stockValuePaise)}
          </p>
          <p className="text-[11px] text-ledger-secondary mt-0.5">
            {products.length} active varieties
          </p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ledger-secondary">
            Low Stock Alerts
          </p>
          <p className="text-xl font-extrabold tabular-nums text-ledger-gold mt-1">
            {stats.lowCount}
          </p>
          <p className="text-[11px] text-ledger-secondary mt-0.5">
            Needs mill reorder soon
          </p>
        </Card>
        <Card className="p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-ledger-secondary">
            Out of Stock
          </p>
          <p className="text-xl font-extrabold tabular-nums text-ledger-terracotta mt-1">
            {stats.outCount}
          </p>
          <p className="text-[11px] text-ledger-secondary mt-0.5">
            0 katta remaining
          </p>
        </Card>
      </div>

      {/* Search + Filter Chips */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-ledger-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search atta, maida, suji, brand..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-2xl border border-ledger-border bg-ledger-surface pl-10 pr-4 py-2.5 text-sm text-ledger-ink focus:outline-none focus:ring-2 focus:ring-ledger-teal"
          />
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          {[
            { id: "ALL", label: "All" },
            { id: "IN_STOCK", label: "In Stock" },
            { id: "LOW_STOCK", label: "Low Stock" },
            { id: "OUT_OF_STOCK", label: "Out" },
          ].map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => setFilter(chip.id as StockFilter)}
              className={`shrink-0 rounded-full px-3.5 py-2 text-xs font-bold border transition-colors ${
                filter === chip.id
                  ? "bg-ledger-teal text-white border-ledger-teal"
                  : "bg-ledger-surface text-ledger-secondary border-ledger-border hover:bg-ledger-elevated"
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>
      </div>

      {/* Flour Stock List */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 animate-pulse">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-32 rounded-[20px] bg-ledger-surface" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <Card className="p-8 text-center">
          <Package className="w-10 h-10 text-ledger-muted mx-auto mb-2" />
          <p className="text-sm font-bold text-ledger-ink">
            No flour varieties found
          </p>
          <p className="text-xs text-ledger-secondary mt-1">
            Add flour items from Mill Stock Purchases (Stock In) to track inventory.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filtered.map((p) => {
            const isOut = p.currentStock <= 0;
            const isLow = p.currentStock <= p.lowStockThreshold;
            const margin = p.sellingPricePaise - p.purchasePricePaise;
            const totalStock = Math.max(
              p.currentStock,
              p.totalStock || p.currentStock
            );
            const perKatta = getBagsPerKatta(p.bagWeightKg);
            const looseSold = p.looseBagsSold || 0;
            return (
              <Card key={p.id} className="p-4 flex flex-col justify-between">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base font-bold text-ledger-ink">
                        {p.name}
                      </h3>
                      <Badge
                        tone={isOut ? "terracotta" : isLow ? "gold" : "green"}
                      >
                        {isOut ? (
                          "Out of Stock"
                        ) : isLow ? (
                          <>
                            <AlertTriangle className="w-3 h-3" /> Low Stock
                          </>
                        ) : (
                          "In Stock"
                        )}
                      </Badge>
                    </div>
                    <p className="text-xs text-ledger-secondary mt-0.5">
                      {p.brand} · {p.unitLabel} ({p.bagWeightKg} kg
                      {perKatta > 1 ? ` · ${perKatta} bags/katta` : ""})
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => openEditModal(p)}
                    className="rounded-xl border border-ledger-border bg-ledger-bg p-2 text-ledger-secondary hover:text-ledger-ink hover:bg-ledger-elevated"
                    aria-label={`Edit ${p.name}`}
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2 mt-4 pt-3 border-t border-ledger-borderLight">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-ledger-muted">
                      Current / Total
                    </p>
                    <p
                      className={`text-lg font-extrabold tabular-nums ${
                        isOut
                          ? "text-ledger-terracotta"
                          : isLow
                          ? "text-ledger-gold"
                          : "text-ledger-ink"
                      }`}
                    >
                      {p.currentStock}
                      <span className="text-xs font-semibold text-ledger-secondary">
                        /{totalStock}
                      </span>{" "}
                      <span className="text-[11px] font-medium text-ledger-secondary">
                        katta
                      </span>
                    </p>
                    {(p.looseBagsAvailable || 0) > 0 && (
                      <p className="text-[10px] font-semibold text-ledger-teal">
                        Loose ready: {p.looseBagsAvailable} bags
                      </p>
                    )}
                    {perKatta > 1 && looseSold > 0 && (
                      <p className="text-[10px] font-semibold text-ledger-gold">
                        Loose sold: {looseSold}/{perKatta} bags
                      </p>
                    )}
                    {(p.damagedKatta || 0) > 0 && (
                      <p className="text-[10px] font-bold text-ledger-terracotta">
                        {perKatta > 1
                          ? `Dmg Katta → Loose: ${p.damagedKatta}`
                          : `Unsellable: ${p.damagedKatta} katta`}
                      </p>
                    )}
                    {(p.damagedBags || 0) > 0 && (
                      <p className="text-[10px] font-bold text-ledger-terracotta">
                        Unsellable: {p.damagedBags}{" "}
                        {p.damagedBags === 1 ? "bag" : "bags"}
                      </p>
                    )}
                  </div>
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-ledger-muted">
                      Buy / Sell
                    </p>
                    <p className="text-xs font-bold tabular-nums text-ledger-ink mt-1">
                      {formatINR(p.purchasePricePaise)} /{" "}
                      <span className="text-ledger-teal">
                        {formatINR(p.sellingPricePaise)}
                      </span>
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-ledger-muted">
                      Margin/Katta
                    </p>
                    <p className="text-xs font-bold tabular-nums text-ledger-green mt-1">
                      +{formatINR(margin)}
                    </p>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Add / Edit Flour Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit ${editing.name}` : "Add New Flour Variety"}
        subtitle="Set pack weight, purchase cost, wholesale rate & low-stock alert"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-ledger-secondary mb-1">
                Flour Name *
              </label>
              <input
                type="text"
                placeholder="e.g., Chakki Atta 50kg"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full rounded-xl border border-ledger-border bg-white px-3.5 py-2.5 text-sm font-medium"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-ledger-secondary mb-1">
                Brand / Mill
              </label>
              <input
                type="text"
                placeholder="e.g., Annapurna Gold"
                value={form.brand}
                onChange={(e) => setForm({ ...form, brand: e.target.value })}
                className="w-full rounded-xl border border-ledger-border bg-white px-3.5 py-2.5 text-sm font-medium"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-ledger-secondary mb-1">
                Bag Weight (kg)
              </label>
              <select
                value={form.bagWeightKg}
                onChange={(e) =>
                  setForm({
                    ...form,
                    bagWeightKg: e.target.value,
                    unitLabel:
                      e.target.value === "100"
                        ? "1 Quintal"
                        : `${e.target.value}kg Katta`,
                  })
                }
                className="w-full rounded-xl border border-ledger-border bg-white px-3.5 py-2.5 text-sm font-medium"
              >
                <option value="5">5 kg (6 bags / katta)</option>
                <option value="10">10 kg (3 bags / katta)</option>
                <option value="25">25 kg Katta</option>
                <option value="35">35 kg Sack</option>
                <option value="50">50 kg Katta</option>
                <option value="100">100 kg (1 Quintal)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-ledger-secondary mb-1">
                Unit Label
              </label>
              <input
                type="text"
                value={form.unitLabel}
                onChange={(e) =>
                  setForm({ ...form, unitLabel: e.target.value })
                }
                className="w-full rounded-xl border border-ledger-border bg-white px-3.5 py-2.5 text-sm font-medium"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-ledger-secondary mb-1">
                Purchase Rate (₹/katta)
              </label>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                placeholder="1480"
                value={form.purchasePrice}
                onChange={(e) =>
                  setForm({ ...form, purchasePrice: e.target.value })
                }
                className="w-full rounded-xl border border-ledger-border bg-white px-3.5 py-2.5 text-sm font-bold tabular-nums"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-ledger-secondary mb-1">
                Wholesale Rate (₹/katta)
              </label>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                placeholder="1620"
                value={form.sellingPrice}
                onChange={(e) =>
                  setForm({ ...form, sellingPrice: e.target.value })
                }
                className="w-full rounded-xl border border-ledger-border bg-white px-3.5 py-2.5 text-sm font-bold tabular-nums"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-ledger-secondary mb-1">
                Current (Katta)
              </label>
              <input
                type="number"
                inputMode="numeric"
                value={form.currentStock}
                onChange={(e) =>
                  setForm({ ...form, currentStock: e.target.value })
                }
                className="w-full rounded-xl border border-ledger-border bg-white px-3 py-2.5 text-sm font-bold tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-ledger-secondary mb-1">
                Total (Katta)
              </label>
              <input
                type="number"
                inputMode="numeric"
                value={form.totalStock}
                onChange={(e) =>
                  setForm({ ...form, totalStock: e.target.value })
                }
                className="w-full rounded-xl border border-ledger-border bg-white px-3 py-2.5 text-sm font-bold tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-ledger-secondary mb-1">
                Low Alert At
              </label>
              <input
                type="number"
                inputMode="numeric"
                value={form.lowStockThreshold}
                onChange={(e) =>
                  setForm({ ...form, lowStockThreshold: e.target.value })
                }
                className="w-full rounded-xl border border-ledger-border bg-white px-3 py-2.5 text-sm font-bold tabular-nums"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full flex items-center justify-center gap-2 rounded-2xl bg-ledger-teal hover:bg-ledger-tealDark text-white font-bold py-3.5 text-sm transition-colors"
          >
            <Check className="w-4 h-4" />
            {submitting
              ? "Saving..."
              : editing
              ? "Update Flour Variety"
              : "Add to Godown Stock"}
          </button>
        </form>
      </Modal>
    </div>
  );
}

