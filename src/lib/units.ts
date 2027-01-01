/**
 * Unit conversion helpers between wholesale Katta, loose Retail Bags,
 * and Damaged Stock.
 *
 * Business rules:
 * - 5kg flour:  1 katta = 6 bags (deduct 1 katta only once 6 bags are sold)
 * - 10kg flour: 1 katta = 3 bags (deduct 1 katta only once 3 bags are sold)
 * - All others: 1 katta = 1 bag
 *
 * Damaged stock rules:
 * - Damaged stock always remains part of `totalStock`.
 * - If a **KATTA** is damaged:
 *   - It cannot be sold as a sealed wholesale katta (`currentStock` decreases).
 *   - For 5kg/10kg packs, its inner bags (`6` or `3`) move to `looseBagsAvailable`
 *     so they CAN be sold as loose retail bags.
 *   - For 1:1 weights (25kg/50kg/etc.), it is completely unsellable.
 * - If a **BAG** is damaged:
 *   - It is completely UNSELLABLE (tracked in `damagedBags`, excluded from
 *     both sellable retail bags and full sealed wholesale kattas).
 */

export function getBagsPerKatta(bagWeightKg: number | null | undefined): number {
  const weight = Math.round(Number(bagWeightKg) || 0);
  if (weight === 5) return 6;
  if (weight === 10) return 3;
  return 1;
}

/**
 * Total sellable individual bags available for Retail billing.
 */
export function getTotalAvailableBags(
  currentStockKatta: number,
  bagWeightKg: number,
  looseBagsSold = 0,
  damagedBags = 0,
  looseBagsAvailable = 0
): number {
  const perKatta = getBagsPerKatta(bagWeightKg);
  const stock = Math.max(0, Math.round(Number(currentStockKatta) || 0));
  const looseSold = Math.max(0, Math.round(Number(looseBagsSold) || 0));
  const looseAvail = Math.max(0, Math.round(Number(looseBagsAvailable) || 0));
  const dmgBags = Math.max(0, Math.round(Number(damagedBags) || 0));
  return Math.max(0, stock * perKatta + looseAvail - looseSold - dmgBags);
}

/**
 * Full sealed kattas available for Wholesale billing (excludes damaged kattas
 * already removed from `currentStock` and excludes kattas partially affected by
 * unsellable `damagedBags`).
 */
export function getSellableKatta(
  currentStockKatta: number,
  bagWeightKg: number,
  damagedBags = 0
): number {
  const perKatta = getBagsPerKatta(bagWeightKg);
  const stock = Math.max(0, Math.round(Number(currentStockKatta) || 0));
  const dmgBags = Math.max(0, Math.round(Number(damagedBags) || 0));
  if (dmgBags <= 0) return stock;
  const affectedKattas = Math.ceil(dmgBags / perKatta);
  return Math.max(0, stock - affectedKattas);
}

/**
 * Calculates updated stock counters after selling `bagsSold` retail bags.
 * Consumes from `looseBagsAvailable` (opened from damaged outer kattas) first,
 * then applies the katta-pack rule to sealed `currentStock` & `looseBagsSold`.
 */
export function applyRetailBagDeduction(params: {
  currentStockKatta: number;
  looseBagsSold: number;
  looseBagsAvailable?: number;
  bagWeightKg: number;
  bagsSold: number;
}): {
  kattaDeducted: number;
  usedFromLoose: number;
  nextStockKatta: number;
  nextLooseBagsSold: number;
  nextLooseBagsAvailable: number;
  bagsPerKatta: number;
} {
  const perKatta = getBagsPerKatta(params.bagWeightKg);
  const currentStock = Math.max(0, Math.round(Number(params.currentStockKatta) || 0));
  const currentLooseSold = Math.max(0, Math.round(Number(params.looseBagsSold) || 0));
  const currentLooseAvail = Math.max(
    0,
    Math.round(Number(params.looseBagsAvailable) || 0)
  );
  const qty = Math.max(0, Math.round(Number(params.bagsSold) || 0));

  const usedFromLoose = Math.min(currentLooseAvail, qty);
  const nextLooseBagsAvailable = currentLooseAvail - usedFromLoose;
  const remainingQty = qty - usedFromLoose;

  if (perKatta === 1) {
    return {
      kattaDeducted: remainingQty,
      usedFromLoose,
      nextStockKatta: Math.max(0, currentStock - remainingQty),
      nextLooseBagsSold: 0,
      nextLooseBagsAvailable,
      bagsPerKatta: 1,
    };
  }

  if (remainingQty === 0) {
    return {
      kattaDeducted: 0,
      usedFromLoose,
      nextStockKatta: currentStock,
      nextLooseBagsSold: currentLooseSold,
      nextLooseBagsAvailable,
      bagsPerKatta: perKatta,
    };
  }

  const totalLoose = currentLooseSold + remainingQty;
  const kattaDeducted = Math.floor(totalLoose / perKatta);
  const nextLooseRaw = totalLoose % perKatta;
  const rawNextStock = currentStock - kattaDeducted;

  if (rawNextStock <= 0) {
    return {
      kattaDeducted: currentStock,
      usedFromLoose,
      nextStockKatta: 0,
      nextLooseBagsSold: 0,
      nextLooseBagsAvailable,
      bagsPerKatta: perKatta,
    };
  }

  return {
    kattaDeducted,
    usedFromLoose,
    nextStockKatta: rawNextStock,
    nextLooseBagsSold: nextLooseRaw,
    nextLooseBagsAvailable,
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

/**
 * Applies damaged stock (either KATTA or BAG) without ever colliding between
 * loose-movable damaged kattas and unsellable damaged bags:
 *
 * - KATTA: decreases `currentStock` (sealed katta), increments `damagedKatta`,
 *   and for 5kg/10kg moves inner bags (`qty * perKatta`) into `looseBagsAvailable`.
 * - BAG: increments `damagedBags` (completely UNSELLABLE — kept in `totalStock`,
 *   subtracted from sellable availability).
 */
export function applyDamagedStock(params: {
  currentStockKatta: number;
  looseBagsAvailable?: number;
  damagedKatta: number;
  damagedBags: number;
  bagWeightKg: number;
  unit: "KATTA" | "BAG";
  quantity: number;
}): {
  nextStockKatta: number;
  nextLooseBagsAvailable: number;
  nextDamagedKatta: number;
  nextDamagedBags: number;
  kattaDeducted: number;
  movedToLooseBags: number;
  bagsPerKatta: number;
} {
  const perKatta = getBagsPerKatta(params.bagWeightKg);
  const curStock = Math.max(0, Math.round(Number(params.currentStockKatta) || 0));
  const curLooseAvail = Math.max(
    0,
    Math.round(Number(params.looseBagsAvailable) || 0)
  );
  const curDmgKatta = Math.max(0, Math.round(Number(params.damagedKatta) || 0));
  const curDmgBags = Math.max(0, Math.round(Number(params.damagedBags) || 0));
  const qty = Math.max(0, Math.round(Number(params.quantity) || 0));

  if (qty <= 0) {
    return {
      nextStockKatta: curStock,
      nextLooseBagsAvailable: curLooseAvail,
      nextDamagedKatta: curDmgKatta,
      nextDamagedBags: curDmgBags,
      kattaDeducted: 0,
      movedToLooseBags: 0,
      bagsPerKatta: perKatta,
    };
  }

  if (params.unit === "KATTA") {
    const movedToLooseBags = perKatta > 1 ? qty * perKatta : 0;
    return {
      nextStockKatta: Math.max(0, curStock - qty),
      nextLooseBagsAvailable: curLooseAvail + movedToLooseBags,
      nextDamagedKatta: curDmgKatta + qty,
      nextDamagedBags: curDmgBags,
      kattaDeducted: qty,
      movedToLooseBags,
      bagsPerKatta: perKatta,
    };
  }

  // BAG damage: stays part of totalStock, completely UNSELLABLE
  return {
    nextStockKatta: curStock,
    nextLooseBagsAvailable: curLooseAvail,
    nextDamagedKatta: curDmgKatta,
    nextDamagedBags: curDmgBags + qty,
    kattaDeducted: 0,
    movedToLooseBags: 0,
    bagsPerKatta: perKatta,
  };
}

/**
 * Exact inverse of `applyDamagedStock` when deleting or editing a purchase entry.
 */
export function reverseDamagedStock(params: {
  currentStockKatta: number;
  looseBagsAvailable?: number;
  damagedKatta: number;
  damagedBags: number;
  bagWeightKg: number;
  unit: "KATTA" | "BAG";
  quantity: number;
}): {
  nextStockKatta: number;
  nextLooseBagsAvailable: number;
  nextDamagedKatta: number;
  nextDamagedBags: number;
  kattaRestored: number;
} {
  const perKatta = getBagsPerKatta(params.bagWeightKg);
  const curStock = Math.max(0, Math.round(Number(params.currentStockKatta) || 0));
  const curLooseAvail = Math.max(
    0,
    Math.round(Number(params.looseBagsAvailable) || 0)
  );
  const curDmgKatta = Math.max(0, Math.round(Number(params.damagedKatta) || 0));
  const curDmgBags = Math.max(0, Math.round(Number(params.damagedBags) || 0));
  const qty = Math.max(0, Math.round(Number(params.quantity) || 0));

  if (qty <= 0) {
    return {
      nextStockKatta: curStock,
      nextLooseBagsAvailable: curLooseAvail,
      nextDamagedKatta: curDmgKatta,
      nextDamagedBags: curDmgBags,
      kattaRestored: 0,
    };
  }

  if (params.unit === "KATTA") {
    const restore = Math.min(curDmgKatta, qty);
    const removeFromLoose = perKatta > 1 ? restore * perKatta : 0;
    return {
      nextStockKatta: curStock + restore,
      nextLooseBagsAvailable: Math.max(0, curLooseAvail - removeFromLoose),
      nextDamagedKatta: Math.max(0, curDmgKatta - qty),
      nextDamagedBags: curDmgBags,
      kattaRestored: restore,
    };
  }

  return {
    nextStockKatta: curStock,
    nextLooseBagsAvailable: curLooseAvail,
    nextDamagedKatta: curDmgKatta,
    nextDamagedBags: Math.max(0, curDmgBags - qty),
    kattaRestored: 0,
  };
}

export function formatDamagedSummary(
  damagedKatta: number | null | undefined,
  damagedBags: number | null | undefined
): string {
  const dk = Math.max(0, Math.round(Number(damagedKatta) || 0));
  const db = Math.max(0, Math.round(Number(damagedBags) || 0));
  const parts: string[] = [];
  if (dk > 0) parts.push(`${dk} katta`);
  if (db > 0) parts.push(`${db} ${db === 1 ? "bag" : "bags"}`);
  return parts.join(", ");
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
