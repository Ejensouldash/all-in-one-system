import "server-only"

import { createHash } from "crypto"
import { prisma } from "@/lib/prisma"
import type { PoDocType } from "./ops-shared"

export type PoDuplicateReason = "EXACT_FILE" | "EXACT_PO_NUMBER" | "AI_SIMILAR"

export type PoDuplicateMatch = {
  id: string
  reason: PoDuplicateReason
  severity: "high" | "medium"
  message: string
  fileName: string
  poNumber: string | null
  customerName: string | null
  poDate: string | null
  totalAmount: number | null
  mirroredPath: string
  submittedByName: string
  createdAt: string
}

export function computeFileSha256(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex")
}

export function normalizePoNumberKey(poNumber?: string | null): string {
  return (poNumber ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "")
}

const COMPANY_STOPWORDS = new Set([
  "SDN",
  "BHD",
  "BERHAD",
  "PLT",
  "ENTERPRISE",
  "TRADING",
  "MARKETING",
  "HOLDINGS",
  "GROUP",
  "MALAYSIA",
  "M",
  "CO",
  "LTD",
  "THE",
  "AND",
])

function companyTokens(name?: string | null): Set<string> {
  const raw = (name ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !COMPANY_STOPWORDS.has(w))
  return new Set(raw)
}

function companiesLookSame(a?: string | null, b?: string | null): boolean {
  const na = (a ?? "").trim().toUpperCase()
  const nb = (b ?? "").trim().toUpperCase()
  if (!na || !nb) return false
  if (na === nb) return true
  if (na.length >= 6 && nb.length >= 6 && (na.includes(nb) || nb.includes(na))) return true
  const ta = companyTokens(na)
  const tb = companyTokens(nb)
  if (ta.size === 0 || tb.size === 0) return false
  let overlap = 0
  for (const w of ta) if (tb.has(w)) overlap++
  const union = ta.size + tb.size - overlap
  return union > 0 && overlap / union >= 0.65
}

function datesWithinDays(a?: string | null, b?: string | null, maxDiffDays = 1): boolean {
  if (!a || !b) return false
  const ta = Date.parse(`${a}T00:00:00Z`)
  const tb = Date.parse(`${b}T00:00:00Z`)
  if (!Number.isFinite(ta) || !Number.isFinite(tb)) return false
  return Math.abs(ta - tb) <= maxDiffDays * 86_400_000
}

function amountsClose(a?: number | null, b?: number | null): boolean {
  if (!a || !b || a <= 0 || b <= 0) return false
  const diff = Math.abs(a - b)
  return diff <= Math.max(1, Math.min(a, b) * 0.01)
}

const MATCH_SELECT = {
  id: true,
  fileName: true,
  poNumber: true,
  customerName: true,
  poDate: true,
  totalAmount: true,
  mirroredPath: true,
  submittedByName: true,
  createdAt: true,
} as const

/**
 * Multi-layer duplicate detection for PO / SO submissions:
 *   1. EXACT_FILE      — identical SHA-256 file hash already filed
 *   2. EXACT_PO_NUMBER — normalized PO / SO number already filed
 *   3. AI_SIMILAR      — same customer + matching PO date and/or total amount
 */
export async function detectPoDuplicates(params: {
  docType: PoDocType
  fileHash?: string | null
  poNumber?: string | null
  customerName?: string | null
  poDate?: string | null
  totalAmount?: number | null
  excludeId?: string
}): Promise<PoDuplicateMatch[]> {
  const matches = new Map<string, PoDuplicateMatch>()
  const add = (m: PoDuplicateMatch) => {
    const existing = matches.get(m.id)
    const rank = { EXACT_FILE: 3, EXACT_PO_NUMBER: 2, AI_SIMILAR: 1 } as const
    if (!existing || rank[m.reason] > rank[existing.reason]) {
      matches.set(m.id, m)
    }
  }

  const excludeWhere = params.excludeId ? { id: { not: params.excludeId } } : {}

  // Layer 1: Exact file hash
  if (params.fileHash) {
    const exactFiles = await prisma.bdPoSubmission.findMany({
      where: { ...excludeWhere, fileHash: params.fileHash },
      orderBy: { createdAt: "desc" },
      take: 5,
      select: MATCH_SELECT,
    })
    for (const row of exactFiles) {
      add({
        ...row,
        createdAt: row.createdAt.toISOString(),
        reason: "EXACT_FILE",
        severity: "high",
        message: "Exact same file (identical content) was already uploaded.",
      })
    }
  }

  // Layer 2: Exact / normalized PO Number
  const normPo = normalizePoNumberKey(params.poNumber)
  if (normPo.length >= 3) {
    // Query exact or case-insensitive candidates + recent submissions for punctuation-stripped match
    const recentForPo = await prisma.bdPoSubmission.findMany({
      where: {
        ...excludeWhere,
        docType: params.docType,
        poNumber: { not: null },
      },
      orderBy: { createdAt: "desc" },
      take: 500,
      select: MATCH_SELECT,
    })
    for (const row of recentForPo) {
      if (normalizePoNumberKey(row.poNumber) === normPo) {
        add({
          ...row,
          createdAt: row.createdAt.toISOString(),
          reason: "EXACT_PO_NUMBER",
          severity: "high",
          message: `${params.docType} Number "${row.poNumber}" is already filed in the system.`,
        })
      }
    }
  }

  // Layer 3: AI content similarity (same customer + matching date and/or amount)
  if (params.customerName && params.customerName.trim().length >= 3) {
    const since = new Date(Date.now() - 45 * 86_400_000)
    const candidates = await prisma.bdPoSubmission.findMany({
      where: {
        ...excludeWhere,
        docType: params.docType,
        customerName: { not: null },
        OR: [
          { createdAt: { gte: since } },
          ...(params.poDate ? [{ poDate: params.poDate }] : []),
        ],
      },
      orderBy: { createdAt: "desc" },
      take: 250,
      select: MATCH_SELECT,
    })
    for (const row of candidates) {
      if (matches.has(row.id)) continue
      if (!companiesLookSame(params.customerName, row.customerName)) continue
      const dateMatch = datesWithinDays(params.poDate, row.poDate, 1)
      const amtMatch = amountsClose(params.totalAmount, row.totalAmount)
      if (dateMatch && amtMatch) {
        add({
          ...row,
          createdAt: row.createdAt.toISOString(),
          reason: "AI_SIMILAR",
          severity: "high",
          message: `Possible duplicate PO: same customer (${row.customerName}), same PO date (${row.poDate}), and matching amount (RM ${row.totalAmount?.toLocaleString("en-MY", { minimumFractionDigits: 2 })}).`,
        })
      } else if (dateMatch && (!params.poNumber || !row.poNumber)) {
        add({
          ...row,
          createdAt: row.createdAt.toISOString(),
          reason: "AI_SIMILAR",
          severity: "medium",
          message: `Possible duplicate PO: same customer (${row.customerName}) on the same PO date (${row.poDate}).`,
        })
      } else if (amtMatch && params.totalAmount && params.totalAmount >= 50) {
        add({
          ...row,
          createdAt: row.createdAt.toISOString(),
          reason: "AI_SIMILAR",
          severity: "medium",
          message: `Possible duplicate PO: same customer (${row.customerName}) with identical total amount (RM ${row.totalAmount?.toLocaleString("en-MY", { minimumFractionDigits: 2 })}).`,
        })
      }
    }
  }

  return Array.from(matches.values()).sort((a, b) => (a.severity === b.severity ? 0 : a.severity === "high" ? -1 : 1))
}
