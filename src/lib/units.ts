/**
 * Unit conversion helpers between wholesale Katta and retail Bags.
 *
 * Business rules:
 * - 5kg flour:  1 katta = 6 bags (deduct 1 katta only once 6 bags are sold)
 * - 10kg flour: 1 katta = 3 bags (deduct 1 katta only once 3 bags are sold)
 * - All others: 1 katta = 1 bag
 */

export function getBagsPerKatta(bagWeightKg: number | null | undefined): number {
  const weight = Math.round(Number(bagWeightKg) || 0);
  if (weight === 5) return 6;
  if (weight === 10) return 3;
  return 1;
}

export function getTotalAvailableBags(
  currentStockKatta: number,
  bagWeightKg: number,
  looseBagsSold = 0
): number {
  const perKatta = getBagsPerKatta(bagWeightKg);
  const stock = Math.max(0, Math.round(Number(currentStockKatta) || 0));
  const loose = Math.max(0, Math.round(Number(looseBagsSold) || 0));
  return Math.max(0, stock * perKatta - loose);
}

/**
 * Calculates the new katta stock and pending loose-bags counter after selling
 * `bagsSold` retail bags.
 *
 * For 5kg (6 bags/katta) and 10kg (3 bags/katta), selling fewer than a full
 * katta keeps `currentStock` unchanged and accumulates `looseBagsSold`.
 */
export function applyRetailBagDeduction(params: {
  currentStockKatta: number;
  looseBagsSold: number;
  bagWeightKg: number;
  bagsSold: number;
}): {
  kattaDeducted: number;
  nextStockKatta: number;
  nextLooseBagsSold: number;
  bagsPerKatta: number;
} {
  const perKatta = getBagsPerKatta(params.bagWeightKg);
  const currentStock = Math.max(0, Math.round(Number(params.currentStockKatta) || 0));
  const currentLoose = Math.max(0, Math.round(Number(params.looseBagsSold) || 0));
  const qty = Math.max(0, Math.round(Number(params.bagsSold) || 0));

  if (perKatta === 1) {
    return {
      kattaDeducted: qty,
      nextStockKatta: Math.max(0, currentStock - qty),
      nextLooseBagsSold: 0,
      bagsPerKatta: 1,
    };
  }

  const totalLoose = currentLoose + qty;
  const kattaDeducted = Math.floor(totalLoose / perKatta);
  const nextLooseRaw = totalLoose % perKatta;
  const rawNextStock = currentStock - kattaDeducted;

  if (rawNextStock <= 0) {
    return {
      kattaDeducted: currentStock,
      nextStockKatta: 0,
      nextLooseBagsSold: 0,
      bagsPerKatta: perKatta,
    };
  }

  return {
    kattaDeducted,
    nextStockKatta: rawNextStock,
    nextLooseBagsSold: nextLooseRaw,
    bagsPerKatta: perKatta,
  };
}

/**
 * Exact inverse of `applyRetailBagDeduction` when deleting a retail invoice.
 */
export function reverseRetailBagDeduction(params: {
  currentStockKatta: number;
  looseBagsSold: number;
  bagWeightKg: number;
  bagsToRestore: number;
}): {
  kattaRestored: number;
  nextStockKatta: number;
  nextLooseBagsSold: number;
} {
  const perKatta = getBagsPerKatta(params.bagWeightKg);
  const currentStock = Math.max(0, Math.round(Number(params.currentStockKatta) || 0));
  const currentLoose = Math.max(0, Math.round(Number(params.looseBagsSold) || 0));
  const qty = Math.max(0, Math.round(Number(params.bagsToRestore) || 0));

  if (perKatta === 1) {
    return {
      kattaRestored: qty,
      nextStockKatta: currentStock + qty,
      nextLooseBagsSold: 0,
    };
  }

  const net = currentLoose - qty;
  if (net >= 0) {
    return {
      kattaRestored: 0,
      nextStockKatta: currentStock,
      nextLooseBagsSold: net,
    };
  }

  const kattaRestored = Math.ceil(Math.abs(net) / perKatta);
  const nextLooseBagsSold = net + kattaRestored * perKatta;

  return {
    kattaRestored,
    nextStockKatta: currentStock + kattaRestored,
    nextLooseBagsSold,
  };
}

export function formatStockWithLoose(params: {
  currentStock: number;
  totalStock?: number | null;
  bagWeightKg: number;
  looseBagsSold?: number | null;
}): string {
  const perKatta = getBagsPerKatta(params.bagWeightKg);
  const loose = Math.max(0, Math.round(Number(params.looseBagsSold) || 0));
  const total = Math.max(
    params.currentStock,
    Math.round(Number(params.totalStock ?? params.currentStock) || 0)
  );
  const base =
    params.totalStock !== undefined && params.totalStock !== null
      ? `${params.currentStock}/${total} katta`
      : `${params.currentStock} katta`;
  if (perKatta > 1 && loose > 0) {
    return `${base} (${loose}/${perKatta} loose sold)`;
  }
  return base;
}

export function isRetailInvoice(saleType: string | null | undefined): boolean {
  return String(saleType || "WHOLESALE").toUpperCase() === "RETAIL";
}
