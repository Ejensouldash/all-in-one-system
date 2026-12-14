import type { BdStage } from "@/lib/business-development/constants"

/**
 * Petty cash: Finance puts money in one BD cash box, staff are paid back from it.
 * Submit → HOD approves → Finance pays. Only a payment in cash takes money out of the box; a bank
 * transfer is recorded in the same ledger but leaves the balance alone.
 */
export const PETTY_CASH_CATEGORIES = [
  { id: "MEALS", label: "Meals / Meeting Refreshment" },
  { id: "PARKING_TOLL", label: "Parking / Toll" },
  { id: "TRANSPORT", label: "Petrol / Taxi / Grab" },
  { id: "OFFICE_SUPPLIES", label: "Office Supplies" },
  { id: "PRINTING", label: "Printing / Stationery" },
  { id: "POSTAGE", label: "Postage / Courier" },
  { id: "OTHERS", label: "Others" },
] as const

export function pettyCashCategoryLabel(id: string): string {
  return PETTY_CASH_CATEGORIES.find((c) => c.id === id)?.label ?? id
}

export const PETTY_CASH_METHODS = [
  { id: "PETTY_CASH", label: "Petty Cash" },
  { id: "BANK_TRANSFER", label: "Bank Transfer (Reimbursement)" },
] as const

export type PettyCashMethod = (typeof PETTY_CASH_METHODS)[number]["id"]

export const PETTY_CASH_STAGES: BdStage[] = [
  { status: "PENDING_HOD", label: "HOD" },
  { status: "PENDING_FINANCE", label: "Finance" },
]

/** Rounds to whole sen, so adding many amounts never drifts. */
export function roundSen(value: number): number {
  return Math.round(value * 100) / 100
}

/** Reads a typed amount. Null when it is not a positive amount of money. */
export function parsePettyCashAmount(value: unknown): number | null {
  const text = String(value ?? "").trim().replace(/,/g, "")
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null
  const amount = Number(text)
  return amount > 0 && amount < 1_000_000 ? amount : null
}

export type LedgerTotal = { type: "TOP_UP" | "PAYMENT" | "ADJUSTMENT"; method: PettyCashMethod; amount: number }

/** What happened to the box this month, worked back from today's balance. */
export function summarisePettyCashMonth(balance: number, monthTotals: LedgerTotal[]) {
  const sum = (match: (t: LedgerTotal) => boolean) =>
    roundSen(monthTotals.filter(match).reduce((total, t) => total + t.amount, 0))

  const topUps = sum((t) => t.type === "TOP_UP")
  const paidCash = -sum((t) => t.type === "PAYMENT" && t.method === "PETTY_CASH")
  const paidByBank = -sum((t) => t.type === "PAYMENT" && t.method === "BANK_TRANSFER")
  const corrections = sum((t) => t.type === "ADJUSTMENT")
  return {
    openingBalance: roundSen(balance - topUps + paidCash - corrections),
    topUps,
    paidCash: paidCash || 0,
    paidByBank: paidByBank || 0,
    corrections,
    balance,
    totalReimbursed: roundSen(paidCash + paidByBank),
  }
}

/** PCR-20261211-001. `latest` is the highest number already used with the same prefix and day. */
export function nextPettyCashNumber(prefix: "PCR" | "PCT", dayKey: string, latest?: string | null): string {
  const base = `${prefix}-${dayKey.replace(/-/g, "")}-`
  const last = latest?.startsWith(base) ? Number(latest.slice(base.length)) || 0 : 0
  return `${base}${String(last + 1).padStart(3, "0")}`
}
