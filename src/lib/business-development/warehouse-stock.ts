import { shiftDayKey } from "@/lib/dateTime"

/** Cartons of one bottle size that count as a full warehouse. Percentages and alerts come from this number. */
export const FULL_STOCK_CARTONS = 100_000
/** A size below this share of a full warehouse is shown as low stock. */
export const LOW_STOCK_PERCENT = 20
/** How far back the dashboards can look, today included. */
export const STOCK_HISTORY_DAYS = 31

export const BOTTLE_SIZES = ["425ml", "800ml"] as const
export type BottleSize = (typeof BOTTLE_SIZES)[number]

/** Warehouse quantities are cartons. The SKU says what is inside: "p425_24" is 24 bottles of 425ml. */
export function parseSku(sku: string): { size: BottleSize | null; bottlesPerCarton: number } {
  const match = /^p(425|800)_(\d+)$/i.exec(sku)
  return match
    ? { size: `${match[1]}ml` as BottleSize, bottlesPerCarton: Number(match[2]) }
    : { size: null, bottlesPerCarton: 1 }
}

export type Quantity = { cartons: number; bottles: number }

/** Cartons by SKU */
export type CartonsBySku = Record<string, number>

export function totalStock(cartons: CartonsBySku, size?: BottleSize): Quantity {
  const total = { cartons: 0, bottles: 0 }
  for (const [sku, qty] of Object.entries(cartons)) {
    const pack = parseSku(sku)
    if (size && pack.size !== size) continue
    total.cartons += qty
    total.bottles += qty * pack.bottlesPerCarton
  }
  return total
}

export function stockPercent(cartons: number): number {
  return Math.min(100, Math.round((cartons / FULL_STOCK_CARTONS) * 100))
}

export function isLowStock(cartons: number): boolean {
  return (cartons / FULL_STOCK_CARTONS) * 100 < LOW_STOCK_PERCENT
}

/** One SKU going in (production, returns, opening stock) or out (delivery order) on one day. */
export type StockMovement = { day: string; sku: string; cartons: number; direction: "IN" | "OUT" }

export type StockDay = {
  /** yyyy-mm-dd, Malaysia */
  date: string
  /** Left over once that day's deliveries were taken out. */
  afterDelivery: CartonsBySku
  delivered: CartonsBySku
}

/**
 * Stock for each of the last `days` days, oldest first, worked back from the live balance.
 *
 * The system takes stock out as soon as a delivery order is made, so the live balance already is what is
 * left after today's deliveries. Going back a day undoes that day's movements.
 */
export function buildStockDays(
  today: string,
  liveStock: CartonsBySku,
  movements: StockMovement[],
  days = STOCK_HISTORY_DAYS,
): StockDay[] {
  const running: CartonsBySku = { ...liveStock }
  const result: StockDay[] = []

  for (let i = 0; i < days; i++) {
    const date = shiftDayKey(today, -i)
    const delivered: CartonsBySku = {}
    const undo: CartonsBySku = {}
    for (const m of movements) {
      // A delivery dated ahead is already out of the live balance but was still on the floor yesterday.
      const isToday = i === 0 && m.day > today
      if (m.day !== date && !isToday) continue
      if (m.direction === "OUT" && m.day === date) delivered[m.sku] = (delivered[m.sku] ?? 0) + m.cartons
      undo[m.sku] = (undo[m.sku] ?? 0) + (m.direction === "OUT" ? m.cartons : -m.cartons)
    }

    // A hand-corrected batch can push an old day below zero. Nobody ever had minus stock, so show none.
    result.push({
      date,
      delivered,
      afterDelivery: Object.fromEntries(Object.entries(running).map(([sku, qty]) => [sku, Math.max(0, qty)])),
    })
    for (const [sku, qty] of Object.entries(undo)) running[sku] = (running[sku] ?? 0) + qty
  }
  return result.reverse()
}

/** What was on the floor before that day's deliveries left. */
export function stockBeforeDelivery(day: StockDay): CartonsBySku {
  const before = { ...day.afterDelivery }
  for (const [sku, qty] of Object.entries(day.delivered)) before[sku] = (before[sku] ?? 0) + qty
  return before
}

/** How many times the average stock was sold over the given days. Null when there was no stock. */
export function stockTurnover(days: StockDay[]): number | null {
  const delivered = days.reduce((sum, d) => sum + totalStock(d.delivered).cartons, 0)
  const average = days.reduce((sum, d) => sum + totalStock(d.afterDelivery).cartons, 0) / (days.length || 1)
  return average > 0 ? delivered / average : null
}
