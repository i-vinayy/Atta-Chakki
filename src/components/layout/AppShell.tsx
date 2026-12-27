"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Package,
  Truck,
  FileText,
  BookOpen,
  Wallet,
  Plus,
  ReceiptIndianRupee,
  IndianRupee,
  Wheat,
  Instagram,
  Check,
  Store,
  Trash2,
  AlertTriangle,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { PaymentModal } from "@/components/ledger/PaymentModal";
import { QuickExpenseModal } from "@/components/expenses/QuickExpenseModal";
import { useToast } from "@/components/ui/ToastProvider";

const NAV_ITEMS = [
  { href: "/", label: "Dashboard", shortLabel: "Home", icon: LayoutDashboard },
  { href: "/inventory", label: "Flour Stock", shortLabel: "Stock", icon: Package },
  { href: "/purchases", label: "Mill Purchases", shortLabel: "Stock In", icon: Truck },
  { href: "/invoices", label: "Sales Bills", shortLabel: "Bills", icon: FileText },
  { href: "/ledger", label: "Khata Ledger", shortLabel: "Khata", icon: BookOpen },
  { href: "/expenses", label: "Expenses", shortLabel: "Spend", icon: Wallet },
];

export interface ShopProfileData {
  id?: number;
  name: string;
  address: string;
  phone: string;
}

const DEFAULT_SHOP_PROFILE: ShopProfileData = {
  name: "जैन एंटरप्राइजेज़",
  address: "Plot 14, Anaj Mandi, Wholesale Grain Market",
  phone: "+91 98765 43210",
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { showToast } = useToast();
  const [quickSheetOpen, setQuickSheetOpen] = useState(false);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);

  const [shopProfile, setShopProfile] =
    useState<ShopProfileData>(DEFAULT_SHOP_PROFILE);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [profileForm, setProfileForm] =
    useState<ShopProfileData>(DEFAULT_SHOP_PROFILE);
  const [savingProfile, setSavingProfile] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleteTypedText, setDeleteTypedText] = useState("");
  const [deletingAllData, setDeletingAllData] = useState(false);

  const loadProfile = useCallback(async () => {
    try {
      const res = await fetch("/api/shop-profile", { cache: "no-store" });
      if (res.ok) {
        const d = await res.json();
        if (d.shopProfile) {
          setShopProfile(d.shopProfile);
        }
      }
    } catch {
      // keep default profile on network error
    }
  }, []);

  useEffect(() => {
    loadProfile();
    const handler = (ev: Event) => {
      const custom = ev as CustomEvent<ShopProfileData>;
      if (custom.detail?.name) {
        setShopProfile(custom.detail);
      } else {
        loadProfile();
      }
    };
    window.addEventListener("atta-shop-profile-updated", handler);
    return () =>
      window.removeEventListener("atta-shop-profile-updated", handler);
  }, [loadProfile]);

  const openProfileModal = () => {
    setProfileForm({
      name: shopProfile.name || "जैन एंटरप्राइजेज़",
      address: shopProfile.address || "",
      phone: shopProfile.phone || "",
    });
    setDeleteConfirmOpen(false);
    setDeleteTypedText("");
    setProfileModalOpen(true);
  };

  const handleDeleteAllData = async () => {
    if (deleteTypedText.trim().toUpperCase() !== "DELETE") {
      showToast({
        title: "Type DELETE to confirm",
        variant: "error",
      });
      return;
    }

    setDeletingAllData(true);
    try {
      const res = await fetch("/api/shop-profile/data", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: "DELETE" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to delete data");

      showToast({
        title: "Complete Data Deleted",
        description: "All stock, bills, Khata parties, payments & expenses cleared.",
      });
      setDeleteConfirmOpen(false);
      setDeleteTypedText("");
      setProfileModalOpen(false);
      window.dispatchEvent(new CustomEvent("atta-data-updated"));
      router.push("/");
      router.refresh();
    } catch (err: any) {
      showToast({
        title: "Delete Failed",
        description: err?.message,
        variant: "error",
      });
    } finally {
      setDeletingAllData(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profileForm.name.trim()) {
      showToast({ title: "Enter shop name", variant: "error" });
      return;
    }
    setSavingProfile(true);
    try {
      const res = await fetch("/api/shop-profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: profileForm.name.trim(),
          address: profileForm.address.trim(),
          phone: profileForm.phone.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update shop profile");

      setShopProfile(data.shopProfile);
      window.dispatchEvent(
        new CustomEvent("atta-shop-profile-updated", {
          detail: data.shopProfile,
        })
      );
      showToast({
        title: "Shop Profile Updated",
        description: data.shopProfile.name,
      });
      setProfileModalOpen(false);
      router.refresh();
    } catch (err: any) {
      showToast({
        title: "Update Failed",
        description: err?.message,
        variant: "error",
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  const refreshPage = () => {
    router.refresh();
    window.dispatchEvent(new CustomEvent("atta-data-updated"));
  };

  return (
    <div className="min-h-screen bg-ledger-bg text-ledger-ink flex flex-col md:flex-row">
      {/* Desktop Left Navigation Rail (StoreLedger navRailCapsule pattern) */}
      <aside className="no-print hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-ledger-dock text-white border-r border-white/10 z-30">
        <div className="flex items-center gap-3 px-5 py-5 border-b border-white/10">
          <button
            type="button"
            onClick={openProfileModal}
            aria-label="Edit Shop Profile"
            title="Click to edit shop profile"
            className="w-10 h-10 rounded-2xl bg-ledger-teal hover:bg-ledger-tealDark flex items-center justify-center shadow-sm border border-white/20 ring-offset-2 ring-offset-ledger-dock hover:ring-2 hover:ring-[#60A5FA] transition-all shrink-0 cursor-pointer"
          >
            <Wheat className="w-5 h-5 text-white" />
          </button>
          <div className="min-w-0">
            <p className="text-base font-bold tracking-tight text-white truncate">
              {shopProfile.name || "जैन एंटरप्राइजेज़"}
            </p>
            <button
              type="button"
              onClick={openProfileModal}
              className="text-[11px] font-medium text-[#93C5FD] hover:text-white truncate block text-left"
            >
              Wholesale · Edit Profile
            </button>
          </div>
        </div>

        <div className="px-4 pt-4">
          <button
            type="button"
            onClick={() => setQuickSheetOpen(true)}
            className="w-full flex items-center justify-center gap-2 rounded-2xl bg-ledger-teal hover:bg-ledger-tealDark text-white font-bold py-3 text-sm shadow-lg transition-colors"
          >
            <Plus className="w-4 h-4" />
            Quick Action
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${active
                  ? "bg-[#1D4ED8]/35 text-white border border-[#60A5FA]/50 font-semibold shadow-sm"
                  : "text-white/75 hover:text-white hover:bg-white/10"
                  }`}
              >
                <Icon
                  className={`w-4.5 h-4.5 ${active ? "text-[#60A5FA]" : "text-white/65"
                    }`}
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 text-[11px] text-white/50 space-y-1.5">
          <p className="font-semibold text-white/75">All Rights reserved and made by Vinay</p>
          <a
            href="https://instagram.com/thecoperativeguy"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-white/75 hover:text-white transition-colors font-medium"
          >
            <Instagram className="w-3.5 h-3.5 text-[#E1306C]" />
            <span>@thecoperativeguy</span>
          </a>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 md:pl-64 flex flex-col min-h-screen">
        {/* Top Mobile Compact Bar for secondary routes */}
        <header className="no-print md:hidden sticky top-0 z-20 bg-ledger-teal text-white px-4 py-3 flex items-center justify-between border-b border-ledger-tealDark shadow-sm">
          <div className="flex items-center gap-2.5 min-w-0 pr-2">
            <button
              type="button"
              onClick={openProfileModal}
              aria-label="Edit Shop Profile"
              title="Click to edit shop profile"
              className="w-9 h-9 rounded-xl bg-white/20 hover:bg-white/30 flex items-center justify-center border border-white/25 shrink-0 active:scale-95 transition-all"
            >
              <Wheat className="w-4.5 h-4.5 text-white" />
            </button>
            <div className="min-w-0">
              <Link href="/" className="block min-w-0">
                <h1 className="text-sm font-bold leading-tight tracking-tight truncate">
                  {shopProfile.name || "जैन एंटरप्राइजेज़"}
                </h1>
              </Link>
              <a
                href="https://instagram.com/thecorporativeguy"
                target="_blank"
                rel="noopener noreferrer"
                className="flex flex-wrap items-center gap-x-1 gap-y-0.5 text-[10px] leading-tight text-white/90 hover:text-white mt-0.5"
              >
                <span>developed and maintained by</span>
                <span className="inline-flex items-center gap-0.5 font-semibold text-white whitespace-nowrap">
                  <Instagram className="w-3 h-3 shrink-0" />
                  <span>@thecorporativeguy</span>
                </span>
              </a>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <Link
              href="/purchases"
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors ${pathname.startsWith("/purchases")
                ? "bg-white text-ledger-teal"
                : "bg-white/15 text-white"
                }`}
            >
              Mill In
            </Link>
            <Link
              href="/expenses"
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors ${pathname.startsWith("/expenses")
                ? "bg-white text-ledger-teal"
                : "bg-white/15 text-white"
                }`}
            >
              Expenses
            </Link>
          </div>
        </header>

        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-4 pb-28 md:py-7">
          {children}
        </main>
      </div>

      {/* Mobile Floating Capsule Bottom Tab Bar (StoreLedger ModernDockTabBar pattern) */}
      <nav className="no-print md:hidden fixed bottom-3 inset-x-3 z-40 pointer-events-none">
        <div className="pointer-events-auto mx-auto max-w-md rounded-[26px] bg-ledger-dock border border-white/15 shadow-dock px-2 py-1.5 flex items-center justify-around">
          {[
            { href: "/", label: "Home", icon: LayoutDashboard },
            { href: "/inventory", label: "Stock", icon: Package },
          ].map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className="flex flex-col items-center justify-center py-1 px-2.5 min-w-[56px]"
              >
                <Icon
                  className={`w-5 h-5 ${active ? "text-[#60A5FA]" : "text-[#A39F93]"
                    }`}
                />
                <span
                  className={`text-[10px] mt-0.5 ${active
                    ? "text-[#60A5FA] font-bold"
                    : "text-[#A39F93] font-medium"
                    }`}
                >
                  {item.label}
                </span>
              </Link>
            );
          })}

          {/* Elevated Center "+" Quick Action Button */}
          <button
            type="button"
            onClick={() => setQuickSheetOpen(true)}
            aria-label="Quick Action"
            className="-mt-6 flex items-center justify-center w-14 h-14 rounded-full bg-ledger-teal hover:bg-ledger-tealDark border-[3px] border-ledger-surface text-white shadow-lg active:scale-95 transition-all"
          >
            <Plus className="w-7 h-7 stroke-[2.5]" />
          </button>

          {[
            { href: "/invoices", label: "Bills", icon: FileText },
            { href: "/ledger", label: "Khata", icon: BookOpen },
          ].map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className="flex flex-col items-center justify-center py-1 px-2.5 min-w-[56px]"
              >
                <Icon
                  className={`w-5 h-5 ${active ? "text-[#60A5FA]" : "text-[#A39F93]"
                    }`}
                />
                <span
                  className={`text-[10px] mt-0.5 ${active
                    ? "text-[#60A5FA] font-bold"
                    : "text-[#A39F93] font-medium"
                    }`}
                >
                  {item.label}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Quick Action Launcher Modal */}
      <Modal
        open={quickSheetOpen}
        onClose={() => setQuickSheetOpen(false)}
        title="Quick Action"
        subtitle="Fast one-tap wholesale entry"
      >
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => {
              setQuickSheetOpen(false);
              router.push("/invoices/new");
            }}
            className="flex flex-col items-start gap-2 rounded-2xl border border-ledger-teal/25 bg-ledger-tealLight/60 p-4 text-left hover:bg-ledger-tealLight transition-colors"
          >
            <div className="w-10 h-10 rounded-xl bg-ledger-teal text-white flex items-center justify-center">
              <ReceiptIndianRupee className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-ledger-ink">Create Invoice</p>
              <p className="text-[11px] text-ledger-secondary">
                Bill a small shop & share on WhatsApp
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setQuickSheetOpen(false);
              router.push("/purchases/new");
            }}
            className="flex flex-col items-start gap-2 rounded-2xl border border-ledger-teal/25 bg-ledger-tealLight/70 p-4 text-left hover:bg-ledger-tealLight transition-colors"
          >
            <div className="w-10 h-10 rounded-xl bg-ledger-teal text-white flex items-center justify-center">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-ledger-ink">Add Stock</p>
              <p className="text-[11px] text-ledger-secondary">
                Mill purchase photo or manual entry
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setQuickSheetOpen(false);
              setPaymentModalOpen(true);
            }}
            className="flex flex-col items-start gap-2 rounded-2xl border border-ledger-border bg-ledger-elevated/60 p-4 text-left hover:bg-ledger-elevated transition-colors"
          >
            <div className="w-10 h-10 rounded-xl bg-ledger-ink text-white flex items-center justify-center">
              <IndianRupee className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-ledger-ink">Record Payment</p>
              <p className="text-[11px] text-ledger-secondary">
                Collect Udhaar or pay a supplier
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setQuickSheetOpen(false);
              setExpenseModalOpen(true);
            }}
            className="flex flex-col items-start gap-2 rounded-2xl border border-ledger-terracotta/25 bg-ledger-terracottaLight/70 p-4 text-left hover:bg-ledger-terracottaLight transition-colors"
          >
            <div className="w-10 h-10 rounded-xl bg-ledger-terracotta text-white flex items-center justify-center">
              <Wallet className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-ledger-ink">Add Expense</p>
              <p className="text-[11px] text-ledger-secondary">
                Transport, labor, rent, electricity
              </p>
            </div>
          </button>
        </div>
      </Modal>

      <PaymentModal
        open={paymentModalOpen}
        onClose={() => setPaymentModalOpen(false)}
        onSuccess={refreshPage}
      />

      <QuickExpenseModal
        open={expenseModalOpen}
        onClose={() => setExpenseModalOpen(false)}
        onSuccess={refreshPage}
      />

      {/* Shop Profile Editor Modal (opened from Grain Icon) */}
      <Modal
        open={profileModalOpen}
        onClose={() => setProfileModalOpen(false)}
        title="Shop Profile"
        subtitle="Update business name, address & contact phone shown on bills"
      >
        <form onSubmit={handleSaveProfile} className="space-y-4">
          <div className="flex items-center gap-3 rounded-2xl bg-ledger-tealLight border border-ledger-teal/20 p-3">
            <div className="w-10 h-10 rounded-xl bg-ledger-teal text-white flex items-center justify-center shrink-0">
              <Store className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-ledger-teal truncate">
                {profileForm.name || "जैन एंटरप्राइजेज़"}
              </p>
              <p className="text-[11px] text-ledger-secondary truncate">
                Displayed in header, printable invoices & WhatsApp bills
              </p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-ledger-secondary mb-1">
              Shop / Chakki Name *
            </label>
            <input
              type="text"
              value={profileForm.name}
              onChange={(e) =>
                setProfileForm({ ...profileForm, name: e.target.value })
              }
              placeholder="जैन एंटरप्राइजेज़"
              className="w-full rounded-xl border border-ledger-border bg-white px-3.5 py-2.5 text-sm font-semibold text-ledger-ink focus:outline-none focus:ring-2 focus:ring-ledger-teal"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-ledger-secondary mb-1">
              Phone Number
            </label>
            <input
              type="tel"
              value={profileForm.phone}
              onChange={(e) =>
                setProfileForm({ ...profileForm, phone: e.target.value })
              }
              placeholder="+91 98765 43210"
              className="w-full rounded-xl border border-ledger-border bg-white px-3.5 py-2.5 text-sm font-medium text-ledger-ink focus:outline-none focus:ring-2 focus:ring-ledger-teal"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-ledger-secondary mb-1">
              Shop Address
            </label>
            <textarea
              rows={2}
              value={profileForm.address}
              onChange={(e) =>
                setProfileForm({ ...profileForm, address: e.target.value })
              }
              placeholder="Plot 14, Anaj Mandi, Wholesale Grain Market"
              className="w-full rounded-xl border border-ledger-border bg-white px-3.5 py-2.5 text-sm font-medium text-ledger-ink focus:outline-none focus:ring-2 focus:ring-ledger-teal"
            />
          </div>

          <button
            type="submit"
            disabled={savingProfile || deletingAllData}
            className="w-full flex items-center justify-center gap-2 rounded-2xl bg-ledger-teal hover:bg-ledger-tealDark disabled:opacity-60 text-white font-bold py-3.5 text-sm shadow-sm transition-colors"
          >
            <Check className="w-4 h-4" />
            {savingProfile ? "Saving Profile..." : "Save Shop Profile"}
          </button>
        </form>

        {/* Danger Zone: Delete Complete Business Data */}
        <div className="mt-5 pt-4 border-t border-ledger-border space-y-3">
          {!deleteConfirmOpen ? (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-ledger-terracotta/25 bg-ledger-terracottaLight/50 p-3">
              <div className="min-w-0">
                <p className="text-xs font-bold text-ledger-ink">
                  Reset / Delete Complete Data
                </p>
                <p className="text-[11px] text-ledger-secondary">
                  Clears all stock, bills, parties, payments & expenses
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDeleteConfirmOpen(true)}
                className="shrink-0 inline-flex items-center gap-1.5 rounded-xl border border-ledger-terracotta/40 bg-white hover:bg-ledger-terracotta hover:text-white px-3 py-2 text-xs font-bold text-ledger-terracotta transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Data
              </button>
            </div>
          ) : (
            <div className="rounded-2xl border border-ledger-terracotta/40 bg-ledger-terracottaLight p-3.5 space-y-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-ledger-terracotta shrink-0 mt-0.5" />
                <div className="text-xs">
                  <p className="font-bold text-ledger-terracotta">
                    Delete all business data permanently?
                  </p>
                  <p className="text-ledger-ink/80 mt-0.5 leading-relaxed">
                    This permanently removes all flour items, mill purchases, sales
                    invoices, Khata parties, payments, and expenses. Your Shop Profile
                    is kept.
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-ledger-ink mb-1">
                  Type <code>DELETE</code> to confirm
                </label>
                <input
                  type="text"
                  value={deleteTypedText}
                  onChange={(e) => setDeleteTypedText(e.target.value)}
                  placeholder="Type DELETE"
                  className="w-full rounded-xl border border-ledger-terracotta/35 bg-white px-3 py-2 text-sm font-bold text-ledger-ink focus:outline-none focus:ring-2 focus:ring-ledger-terracotta"
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setDeleteConfirmOpen(false);
                    setDeleteTypedText("");
                  }}
                  disabled={deletingAllData}
                  className="flex-1 rounded-xl border border-ledger-border bg-white hover:bg-ledger-elevated py-2.5 text-xs font-bold text-ledger-ink transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleDeleteAllData}
                  disabled={
                    deletingAllData ||
                    deleteTypedText.trim().toUpperCase() !== "DELETE"
                  }
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-ledger-terracotta hover:opacity-95 disabled:opacity-50 py-2.5 text-xs font-bold text-white shadow-sm transition-opacity"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {deletingAllData ? "Deleting..." : "Confirm Delete"}
                </button>
              </div>
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}

