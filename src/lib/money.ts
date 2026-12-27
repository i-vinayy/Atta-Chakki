import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Safely parse a rupee string or number into exact integer paise (₹1 = 100 paise).
 */
export function rupeesToPaise(input: string | number): number {
  if (typeof input === "number") {
    if (!Number.isFinite(input)) return 0;
    return Math.round(input * 100);
  }
  const cleaned = input.trim().replace(/,/g, "");
  if (!cleaned) return 0;

  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) return 0;
  return Math.round(parsed * 100);
}

/**
 * Convert integer paise to rupees.
 */
export function paiseToRupees(paise: number): number {
  return Math.round(paise) / 100;
}

/**
 * Format integer paise as Indian Rupee currency (e.g., ₹1,24,500).
 */
export function formatINR(
  paise: number,
  options: { showDecimals?: boolean; showSign?: boolean } = {}
): string {
  const { showDecimals = false, showSign = false } = options;
  const rupees = paiseToRupees(paise);
  const absRupees = Math.abs(rupees);
  const hasDecimals = showDecimals || Math.round(Math.abs(paise)) % 100 !== 0;

  const formatted = new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: hasDecimals ? 2 : 0,
  }).format(absRupees);

  const sign = paise < 0 ? "-" : showSign && paise > 0 ? "+" : "";
  return `${sign}₹${formatted}`;
}

export function formatRelativeDate(dateInput?: string | Date | null): string {
  if (!dateInput) return "No activity";
  const d = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (isNaN(d.getTime())) return String(dateInput);

  const diffMs = Date.now() - d.getTime();
  if (diffMs < 60_000) return "Just now";
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 48) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export function formatDateIN(dateInput?: string | Date | null): string {
  if (!dateInput) return "";
  const d = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  if (isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

