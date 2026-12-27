/**
 * Identifies self-supplied stock entries for our own business ("Jain",
 * "Jain Enterprises", "जैन एंटरप्राइजेज़", or any Jain variant) so they
 * update inventory without creating a Flour Mills Payable in Khata Ledger.
 */
export function isOwnBusinessSupplier(name: string | null | undefined): boolean {
  const cleaned = String(name || "").trim().toLowerCase();
  if (!cleaned) return false;
  return cleaned.includes("jain") || cleaned.includes("जैन");
}

