import { getISOWeek, getISOWeekYear, format } from "date-fns"
import { prisma } from "@/lib/prisma"
import { getISOWeekDateRange } from "./isoWeek"
import { systemTransferSource } from "@/lib/warehouse/systemDo"

export type TransferInDateMode = "ISO_WEEK" | "CUSTOM"
export type TransferInCategoryGroup = "BOTTLE" | "BOX" | "CAP" | "LABEL" | "OTHERS"
export type TransferInCategoryFilter = "ALL" | TransferInCategoryGroup
export type TransferInSourceType = "MANUAL" | "DRM" | "WITHDRAWAL"
export type TransferInSourceFilter = "ALL" | TransferInSourceType
export type TransferInShiftFilter = "ALL" | "AM" | "PM"

export interface TransferInLogParams {
  dateMode: TransferInDateMode
  year?: number
  week?: number
  from?: string // YYYY-MM-DD
  to?: string // YYYY-MM-DD
  category?: TransferInCategoryFilter
  source?: TransferInSourceFilter
  shift?: TransferInShiftFilter
  search?: string
}

export interface TransferInDetailedRow {
  id: string
  transferInId: string
  isoWeek: string
  receiveDate: string // YYYY-MM-DD
  receiveDateFormatted: string // DD/MM/YYYY
  receiveTime: string
  shift: string
  doNumber: string
  sourceType: TransferInSourceType
  sourceLabel: string
  systemRef: string
  receiverName: string
  categoryGroup: TransferInCategoryGroup
  rawCategory: string
  skuLabel: string
  batchNo: string
  qty: number
  inputUnit: string
  mult: number
  totalQty: number
  totalUnit: string
  remarks: string
  createdAtFormatted: string
}

export interface TransferInDoSummaryRow {
  id: string
  isoWeek: string
  receiveDate: string // YYYY-MM-DD
  receiveDateFormatted: string // DD/MM/YYYY
  receiveTime: string
  shift: string
  doNumber: string
  sourceType: TransferInSourceType
  sourceLabel: string
  systemRef: string
  receiverName: string
  itemCount: number
  categoriesSummary: string
  totalInputQty: number
  totalPcsExclLabel: number
  totalLabelRolls: number
  remarks: string
  createdAtFormatted: string
}

export interface TransferInSkuSummaryRow {
  categoryGroup: TransferInCategoryGroup
  skuLabel: string
  doCount: number
  lineCount: number
  uniqueBatches: number
  totalInputQty: number
  inputUnit: string
  totalQty: number
  totalUnit: string
  shareOfLinesPct: number
}

export interface TransferInSourceSummaryRow {
  sourceType: TransferInSourceType
  sourceLabel: string
  doCount: number
  lineCount: number
  shareOfDosPct: number
}

export interface TransferInDailySummaryRow {
  date: string // YYYY-MM-DD
  dateFormatted: string // DD/MM/YYYY
  isoWeek: string
  amDos: number
  pmDos: number
  totalDos: number
  lineCount: number
  bottlePcs: number
  boxPcs: number
  capPcs: number
  labelRolls: number
  othersUnits: number
}

export interface TransferInReceiverSummaryRow {
  receiverName: string
  doCount: number
  lineCount: number
  manualDos: number
  systemDos: number
  shareOfDosPct: number
}

export interface TransferInLogReport {
  dateMode: TransferInDateMode
  year?: number
  week?: number
  periodLabel: string
  dateRange: {
    startDate: string // YYYY-MM-DD
    endDate: string // YYYY-MM-DD
    startFormatted: string // DD/MM/YYYY
    endFormatted: string // DD/MM/YYYY
    shortRange: string
  }
  filters: {
    category: TransferInCategoryFilter
    source: TransferInSourceFilter
    shift: TransferInShiftFilter
    search: string
  }
  kpis: {
    totalDOs: number
    totalLineItems: number
    uniqueBatches: number
    uniqueReceivers: number
    totalBottlePcs: number
    totalBottleBags: number
    totalBottle800Pcs: number
    totalBottle425Pcs: number
    totalBoxPcs: number
    totalCapPcs: number
    totalCapBoxes: number
    totalLabelRolls: number
    totalOthersUnits: number
  }
  bySku: TransferInSkuSummaryRow[]
  bySource: TransferInSourceSummaryRow[]
  byDate: TransferInDailySummaryRow[]
  byReceiver: TransferInReceiverSummaryRow[]
  doSummaries: TransferInDoSummaryRow[]
  detailedRows: TransferInDetailedRow[]
  byCategoryGroup: Record<TransferInCategoryGroup, TransferInDetailedRow[]>
}

const VALID_CATEGORIES = new Set<TransferInCategoryFilter>([
  "ALL",
  "BOTTLE",
  "BOX",
  "CAP",
  "LABEL",
  "OTHERS",
])

const VALID_SOURCES = new Set<TransferInSourceFilter>([
  "ALL",
  "MANUAL",
  "DRM",
  "WITHDRAWAL",
])

const VALID_SHIFTS = new Set<TransferInShiftFilter>(["ALL", "AM", "PM"])

export const CATEGORY_GROUP_ORDER: TransferInCategoryGroup[] = [
  "BOTTLE",
  "BOX",
  "CAP",
  "LABEL",
  "OTHERS",
]

export const CATEGORY_GROUP_LABELS: Record<TransferInCategoryGroup, string> = {
  BOTTLE: "Bottle",
  BOX: "Box",
  CAP: "Cap",
  LABEL: "Label",
  OTHERS: "Others & Consumables",
}

export const SOURCE_TYPE_LABELS: Record<TransferInSourceType, string> = {
  MANUAL: "Manual Entry",
  DRM: "Warehouse DRM",
  WITHDRAWAL: "Ambil Bahan",
}

export function normalizeCategoryFilter(val: unknown): TransferInCategoryFilter {
  const upper = String(val || "ALL").trim().toUpperCase() as TransferInCategoryFilter
  return VALID_CATEGORIES.has(upper) ? upper : "ALL"
}

export function normalizeSourceFilter(val: unknown): TransferInSourceFilter {
  const upper = String(val || "ALL").trim().toUpperCase() as TransferInSourceFilter
  return VALID_SOURCES.has(upper) ? upper : "ALL"
}

export function normalizeShiftFilter(val: unknown): TransferInShiftFilter {
  const upper = String(val || "ALL").trim().toUpperCase() as TransferInShiftFilter
  return VALID_SHIFTS.has(upper) ? upper : "ALL"
}

export function classifyTransferCategory(category: string | null | undefined): TransferInCategoryGroup {
  const c = (category || "").trim().toUpperCase()
  if (c.includes("BOTTLE")) return "BOTTLE"
  if (c.includes("CARTON")) return "OTHERS"
  if (c.includes("BOX")) return "BOX"
  if (c.includes("CAP")) return "CAP"
  if (c.includes("LABEL")) return "LABEL"
  return "OTHERS"
}

export function formatTransferSkuLabel(
  category: string | null | undefined,
  mult: number,
  group: TransferInCategoryGroup
): string {
  const raw = (category || "").trim()
  if (!raw) return "UNKNOWN"
  const upper = raw.toUpperCase()

  if (group === "BOTTLE") {
    const size = upper.includes("800")
      ? "800ml"
      : upper.includes("425")
      ? "425ml"
      : mult === 225
      ? "800ml"
      : "425ml"
    return mult > 0 ? `BOTTLE ${size} (x${mult})` : `BOTTLE ${size}`
  }

  if (group === "BOX") {
    return raw.replace(/^BOX\s*/i, "BOX ").replace(/\s+/g, " ").trim().toUpperCase()
  }

  if (group === "CAP") return "CAP"
  if (group === "LABEL") return "LABEL"

  return upper
}

export function unitsForCategoryGroup(
  group: TransferInCategoryGroup,
  mult: number
): { inputUnit: string; totalUnit: string } {
  switch (group) {
    case "BOTTLE":
      return { inputUnit: "Bags", totalUnit: "Pcs" }
    case "BOX":
      return { inputUnit: "Boxes", totalUnit: "Pcs" }
    case "CAP":
      return { inputUnit: "Boxes", totalUnit: "Pcs" }
    case "LABEL":
      return { inputUnit: "Rolls", totalUnit: "Rolls" }
    case "OTHERS":
      return {
        inputUnit: mult > 1 ? "Packs" : "Units",
        totalUnit: mult > 1 ? "Pcs" : "Units",
      }
  }
}

function normKey(value: string | null | undefined): string {
  return String(value || "").trim().toUpperCase()
}

function formatYmdToDmy(ymd: string): string {
  const [y, m, d] = ymd.split("-")
  return `${d}/${m}/${y}`
}

function formatYmdToShort(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number)
  return format(new Date(y, m - 1, d), "dd MMM yyyy")
}

function isoWeekForYmd(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number)
  const dt = new Date(y, m - 1, d)
  const isoYear = getISOWeekYear(dt)
  const isoWeek = getISOWeek(dt)
  return `${isoYear}-W${String(isoWeek).padStart(2, "0")}`
}

const MYT_TIMESTAMP_FMT = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZone: "Asia/Kuala_Lumpur",
})

function formatMytTimestamp(date: Date): string {
  return MYT_TIMESTAMP_FMT.format(date).replace(",", "")
}

export async function getTransferInLogReport(
  params: TransferInLogParams
): Promise<TransferInLogReport> {
  const dateMode: TransferInDateMode = params.dateMode === "CUSTOM" ? "CUSTOM" : "ISO_WEEK"
  const categoryFilter = normalizeCategoryFilter(params.category)
  const sourceFilter = normalizeSourceFilter(params.source)
  const shiftFilter = normalizeShiftFilter(params.shift)
  const searchRaw = (params.search || "").trim()
  const searchLower = searchRaw.toLowerCase()

  let startDate: string
  let endDate: string
  let startFormatted: string
  let endFormatted: string
  let shortRange: string
  let periodLabel: string
  let resolvedYear: number | undefined
  let resolvedWeek: number | undefined

  if (dateMode === "ISO_WEEK") {
    const now = new Date()
    resolvedYear = Number(params.year) || now.getFullYear()
    resolvedWeek = Number(params.week) || getISOWeek(now)
    const range = getISOWeekDateRange(resolvedYear, resolvedWeek)
    startDate = range.startDate
    endDate = range.endDate
    startFormatted = range.startFormatted
    endFormatted = range.endFormatted
    shortRange = range.shortRange
    periodLabel = `${resolvedYear}-W${String(resolvedWeek).padStart(2, "0")} (${range.shortRange})`
  } else {
    let from = params.from || ""
    let to = params.to || ""
    if (from > to) [from, to] = [to, from]
    startDate = from
    endDate = to
    startFormatted = formatYmdToDmy(startDate)
    endFormatted = formatYmdToDmy(endDate)
    shortRange = `${formatYmdToShort(startDate)} - ${formatYmdToShort(endDate)}`
    periodLabel = `${startFormatted} to ${endFormatted}`
  }

  // receiveDate is a PostgreSQL @db.Date stored at UTC midnight for that calendar day.
  const startDt = new Date(`${startDate}T00:00:00.000Z`)
  const endDt = new Date(`${endDate}T23:59:59.999Z`)

  const rawTransfers = await prisma.transferIn.findMany({
    where: {
      receiveDate: {
        gte: startDt,
        lte: endDt,
      },
    },
    include: {
      items: true,
    },
    orderBy: [{ receiveDate: "asc" }, { receiveTime: "asc" }, { doNumber: "asc" }],
  })

  // Pre-classify source & collect DO numbers for batch enrichment (zero N+1 queries)
  const classifiedTransfers = rawTransfers.map(t => {
    const src = systemTransferSource({ doNumber: t.doNumber, receiverName: t.receiverName })
    const sourceType: TransferInSourceType =
      src === "DRM" ? "DRM" : src === "WITHDRAWAL" ? "WITHDRAWAL" : "MANUAL"
    const shift = (t.shift || "AM").trim().toUpperCase()
    return { transfer: t, sourceType, shift }
  })

  // Apply Shift & Source filters early before enrichment lookups
  const preFiltered = classifiedTransfers.filter(entry => {
    if (shiftFilter !== "ALL" && entry.shift !== shiftFilter) return false
    if (sourceFilter !== "ALL" && entry.sourceType !== sourceFilter) return false
    return true
  })

  const drmDoNumbers = Array.from(
    new Set(
      preFiltered
        .filter(e => e.sourceType === "DRM")
        .map(e => e.transfer.doNumber)
        .filter(Boolean)
    )
  )
  const wdDoNumbers = Array.from(
    new Set(
      preFiltered
        .filter(e => e.sourceType === "WITHDRAWAL")
        .map(e => e.transfer.doNumber)
        .filter(Boolean)
    )
  )

  const [drmRecords, wdRecords] = await Promise.all([
    drmDoNumbers.length > 0
      ? prisma.warehouseRawMaterialReport.findMany({
          where: { linkedDoNumber: { in: drmDoNumbers } },
          select: {
            linkedDoNumber: true,
            referenceDoNumber: true,
            remarks: true,
            preparedBy: true,
            status: true,
          },
        })
      : Promise.resolve([]),
    wdDoNumbers.length > 0
      ? prisma.rawMaterialWithdrawal.findMany({
          where: { linkedDoNumber: { in: wdDoNumbers } },
          select: {
            linkedDoNumber: true,
            withdrawalNo: true,
            takenBy: true,
            purpose: true,
            remarks: true,
            backdateReason: true,
            status: true,
          },
        })
      : Promise.resolve([]),
  ])

  const drmMap = new Map<string, (typeof drmRecords)[number]>()
  for (const r of drmRecords) {
    if (r.linkedDoNumber) {
      drmMap.set(normKey(r.linkedDoNumber), r)
    }
  }

  const wdMap = new Map<string, (typeof wdRecords)[number]>()
  for (const w of wdRecords) {
    if (w.linkedDoNumber) {
      wdMap.set(normKey(w.linkedDoNumber), w)
    }
  }

  const detailedRows: TransferInDetailedRow[] = []
  const doSummaries: TransferInDoSummaryRow[] = []
  const byCategoryGroup: Record<TransferInCategoryGroup, TransferInDetailedRow[]> = {
    BOTTLE: [],
    BOX: [],
    CAP: [],
    LABEL: [],
    OTHERS: [],
  }

  const uniqueBatchSet = new Set<string>()
  const uniqueReceiverSet = new Set<string>()

  let totalBottlePcs = 0
  let totalBottleBags = 0
  let totalBottle800Pcs = 0
  let totalBottle425Pcs = 0
  let totalBoxPcs = 0
  let totalCapPcs = 0
  let totalCapBoxes = 0
  let totalLabelRolls = 0
  let totalOthersUnits = 0

  for (const { transfer: t, sourceType, shift } of preFiltered) {
    const receiveDateYmd = t.receiveDate.toISOString().split("T")[0]
    const receiveDateFormatted = formatYmdToDmy(receiveDateYmd)
    const isoWeek = isoWeekForYmd(receiveDateYmd)
    const createdAtFormatted = formatMytTimestamp(t.createdAt)
    const doNumberClean = (t.doNumber || "").trim()
    const receiverClean = (t.receiverName || "").trim()
    const sourceLabel = SOURCE_TYPE_LABELS[sourceType]

    // Resolve enriched System Ref & Remarks
    let systemRef = "-"
    let remarks = ""
    if (sourceType === "DRM") {
      const drm = drmMap.get(normKey(doNumberClean))
      if (drm) {
        systemRef = drm.referenceDoNumber
          ? `QC Ref: ${drm.referenceDoNumber.trim()}`
          : `DRM (${drm.preparedBy})`
        const parts: string[] = []
        if (drm.status === "VOID") parts.push("[VOID]")
        if (drm.remarks?.trim()) parts.push(drm.remarks.trim())
        remarks = parts.join(" ")
      }
    } else if (sourceType === "WITHDRAWAL") {
      const wd = wdMap.get(normKey(doNumberClean))
      if (wd) {
        systemRef = wd.withdrawalNo
        const parts: string[] = []
        if (wd.status === "VOID") parts.push("[VOID]")
        if (wd.takenBy?.trim()) parts.push(`Taken by: ${wd.takenBy.trim()}`)
        if (wd.remarks?.trim()) parts.push(wd.remarks.trim())
        if (wd.backdateReason?.trim()) parts.push(`Backdated: ${wd.backdateReason.trim()}`)
        remarks = parts.join(" | ")
      }
    }

    const headerMatchesSearch =
      !searchLower ||
      doNumberClean.toLowerCase().includes(searchLower) ||
      receiverClean.toLowerCase().includes(searchLower) ||
      systemRef.toLowerCase().includes(searchLower) ||
      remarks.toLowerCase().includes(searchLower)

    const matchedItems: TransferInDetailedRow[] = []

    const sortedItems = [...t.items].sort((a, b) => {
      const gA = CATEGORY_GROUP_ORDER.indexOf(classifyTransferCategory(a.category))
      const gB = CATEGORY_GROUP_ORDER.indexOf(classifyTransferCategory(b.category))
      if (gA !== gB) return gA - gB
      const catCmp = (a.category || "").localeCompare(b.category || "")
      if (catCmp !== 0) return catCmp
      return (a.batchNo || "").localeCompare(b.batchNo || "")
    })

    for (const item of sortedItems) {
      const group = classifyTransferCategory(item.category)
      if (categoryFilter !== "ALL" && group !== categoryFilter) continue

      const batchNoClean = (item.batchNo || "").trim()
      const rawCatClean = (item.category || "").trim()
      const mult = Number(item.mult) || 1
      const qty = Number(item.bags) || 0
      const skuLabel = formatTransferSkuLabel(rawCatClean, mult, group)

      if (!headerMatchesSearch) {
        const itemMatches =
          batchNoClean.toLowerCase().includes(searchLower) ||
          rawCatClean.toLowerCase().includes(searchLower) ||
          skuLabel.toLowerCase().includes(searchLower)
        if (!itemMatches) continue
      }

      const { inputUnit, totalUnit } = unitsForCategoryGroup(group, mult)
      const totalQty = group === "LABEL" ? qty : qty * mult

      const row: TransferInDetailedRow = {
        id: item.id,
        transferInId: t.id,
        isoWeek,
        receiveDate: receiveDateYmd,
        receiveDateFormatted,
        receiveTime: (t.receiveTime || "").trim() || "-",
        shift,
        doNumber: doNumberClean,
        sourceType,
        sourceLabel,
        systemRef,
        receiverName: receiverClean || "-",
        categoryGroup: group,
        rawCategory: rawCatClean,
        skuLabel,
        batchNo: batchNoClean || "-",
        qty,
        inputUnit,
        mult,
        totalQty,
        totalUnit,
        remarks,
        createdAtFormatted,
      }

      matchedItems.push(row)
    }

    if (matchedItems.length === 0) continue

    // Accumulate KPIs and collections
    if (receiverClean) uniqueReceiverSet.add(receiverClean.toUpperCase())

    const categorySet = new Set<string>()
    let doTotalInputQty = 0
    let doTotalPcsExclLabel = 0
    let doTotalLabelRolls = 0

    for (const row of matchedItems) {
      detailedRows.push(row)
      byCategoryGroup[row.categoryGroup].push(row)

      if (row.batchNo && row.batchNo !== "-") {
        uniqueBatchSet.add(`${row.categoryGroup}|${row.batchNo.toUpperCase()}`)
      }
      categorySet.add(row.skuLabel)
      doTotalInputQty += row.qty

      if (row.categoryGroup === "LABEL") {
        totalLabelRolls += row.totalQty
        doTotalLabelRolls += row.totalQty
      } else {
        doTotalPcsExclLabel += row.totalQty
        if (row.categoryGroup === "BOTTLE") {
          totalBottlePcs += row.totalQty
          totalBottleBags += row.qty
          if (row.skuLabel.includes("800")) totalBottle800Pcs += row.totalQty
          else totalBottle425Pcs += row.totalQty
        } else if (row.categoryGroup === "BOX") {
          totalBoxPcs += row.totalQty
        } else if (row.categoryGroup === "CAP") {
          totalCapPcs += row.totalQty
          totalCapBoxes += row.qty
        } else {
          totalOthersUnits += row.totalQty
        }
      }
    }

    doSummaries.push({
      id: t.id,
      isoWeek,
      receiveDate: receiveDateYmd,
      receiveDateFormatted,
      receiveTime: (t.receiveTime || "").trim() || "-",
      shift,
      doNumber: doNumberClean,
      sourceType,
      sourceLabel,
      systemRef,
      receiverName: receiverClean || "-",
      itemCount: matchedItems.length,
      categoriesSummary: Array.from(categorySet).join(", "),
      totalInputQty: doTotalInputQty,
      totalPcsExclLabel: doTotalPcsExclLabel,
      totalLabelRolls: doTotalLabelRolls,
      remarks,
      createdAtFormatted,
    })
  }

  // -------------------------------------------------------------------------
  // Aggregate 1: By SKU / Category
  // -------------------------------------------------------------------------
  const skuMap = new Map<
    string,
    {
      categoryGroup: TransferInCategoryGroup
      skuLabel: string
      doIds: Set<string>
      batches: Set<string>
      lineCount: number
      totalInputQty: number
      inputUnit: string
      totalQty: number
      totalUnit: string
    }
  >()

  for (const r of detailedRows) {
    const key = `${r.categoryGroup}::${r.skuLabel}`
    let acc = skuMap.get(key)
    if (!acc) {
      acc = {
        categoryGroup: r.categoryGroup,
        skuLabel: r.skuLabel,
        doIds: new Set(),
        batches: new Set(),
        lineCount: 0,
        totalInputQty: 0,
        inputUnit: r.inputUnit,
        totalQty: 0,
        totalUnit: r.totalUnit,
      }
      skuMap.set(key, acc)
    }
    acc.doIds.add(r.transferInId)
    if (r.batchNo && r.batchNo !== "-") acc.batches.add(r.batchNo.toUpperCase())
    acc.lineCount += 1
    acc.totalInputQty += r.qty
    acc.totalQty += r.totalQty
  }

  const totalLineItems = detailedRows.length
  const bySku: TransferInSkuSummaryRow[] = Array.from(skuMap.values())
    .map(a => ({
      categoryGroup: a.categoryGroup,
      skuLabel: a.skuLabel,
      doCount: a.doIds.size,
      lineCount: a.lineCount,
      uniqueBatches: a.batches.size,
      totalInputQty: a.totalInputQty,
      inputUnit: a.inputUnit,
      totalQty: a.totalQty,
      totalUnit: a.totalUnit,
      shareOfLinesPct: totalLineItems > 0 ? (a.lineCount / totalLineItems) * 100 : 0,
    }))
    .sort((a, b) => {
      const gCmp =
        CATEGORY_GROUP_ORDER.indexOf(a.categoryGroup) -
        CATEGORY_GROUP_ORDER.indexOf(b.categoryGroup)
      if (gCmp !== 0) return gCmp
      return a.skuLabel.localeCompare(b.skuLabel)
    })

  // -------------------------------------------------------------------------
  // Aggregate 2: By Source
  // -------------------------------------------------------------------------
  const totalDOs = doSummaries.length
  const sourceTypes: TransferInSourceType[] = ["MANUAL", "DRM", "WITHDRAWAL"]
  const bySource: TransferInSourceSummaryRow[] = sourceTypes.map(st => {
    const doCount = doSummaries.filter(d => d.sourceType === st).length
    const lineCount = detailedRows.filter(r => r.sourceType === st).length
    return {
      sourceType: st,
      sourceLabel: SOURCE_TYPE_LABELS[st],
      doCount,
      lineCount,
      shareOfDosPct: totalDOs > 0 ? (doCount / totalDOs) * 100 : 0,
    }
  })

  // -------------------------------------------------------------------------
  // Aggregate 3: Daily & Shift Breakdown
  // -------------------------------------------------------------------------
  const dateMap = new Map<string, TransferInDailySummaryRow>()
  for (const d of doSummaries) {
    let acc = dateMap.get(d.receiveDate)
    if (!acc) {
      acc = {
        date: d.receiveDate,
        dateFormatted: d.receiveDateFormatted,
        isoWeek: d.isoWeek,
        amDos: 0,
        pmDos: 0,
        totalDos: 0,
        lineCount: 0,
        bottlePcs: 0,
        boxPcs: 0,
        capPcs: 0,
        labelRolls: 0,
        othersUnits: 0,
      }
      dateMap.set(d.receiveDate, acc)
    }
    if (d.shift === "PM") acc.pmDos += 1
    else acc.amDos += 1
    acc.totalDos += 1
    acc.lineCount += d.itemCount
  }

  for (const r of detailedRows) {
    const acc = dateMap.get(r.receiveDate)
    if (!acc) continue
    if (r.categoryGroup === "BOTTLE") acc.bottlePcs += r.totalQty
    else if (r.categoryGroup === "BOX") acc.boxPcs += r.totalQty
    else if (r.categoryGroup === "CAP") acc.capPcs += r.totalQty
    else if (r.categoryGroup === "LABEL") acc.labelRolls += r.totalQty
    else acc.othersUnits += r.totalQty
  }

  const byDate = Array.from(dateMap.values()).sort((a, b) => a.date.localeCompare(b.date))

  // -------------------------------------------------------------------------
  // Aggregate 4: By Receiver
  // -------------------------------------------------------------------------
  const receiverMap = new Map<
    string,
    {
      receiverName: string
      doCount: number
      lineCount: number
      manualDos: number
      systemDos: number
    }
  >()

  for (const d of doSummaries) {
    const key = d.receiverName.toUpperCase()
    let acc = receiverMap.get(key)
    if (!acc) {
      acc = {
        receiverName: d.receiverName,
        doCount: 0,
        lineCount: 0,
        manualDos: 0,
        systemDos: 0,
      }
      receiverMap.set(key, acc)
    }
    acc.doCount += 1
    acc.lineCount += d.itemCount
    if (d.sourceType === "MANUAL") acc.manualDos += 1
    else acc.systemDos += 1
  }

  const byReceiver: TransferInReceiverSummaryRow[] = Array.from(receiverMap.values())
    .map(r => ({
      ...r,
      shareOfDosPct: totalDOs > 0 ? (r.doCount / totalDOs) * 100 : 0,
    }))
    .sort((a, b) => b.doCount - a.doCount || a.receiverName.localeCompare(b.receiverName))

  return {
    dateMode,
    year: resolvedYear,
    week: resolvedWeek,
    periodLabel,
    dateRange: {
      startDate,
      endDate,
      startFormatted,
      endFormatted,
      shortRange,
    },
    filters: {
      category: categoryFilter,
      source: sourceFilter,
      shift: shiftFilter,
      search: searchRaw,
    },
    kpis: {
      totalDOs,
      totalLineItems,
      uniqueBatches: uniqueBatchSet.size,
      uniqueReceivers: uniqueReceiverSet.size,
      totalBottlePcs,
      totalBottleBags,
      totalBottle800Pcs,
      totalBottle425Pcs,
      totalBoxPcs,
      totalCapPcs,
      totalCapBoxes,
      totalLabelRolls,
      totalOthersUnits,
    },
    bySku,
    bySource,
    byDate,
    byReceiver,
    doSummaries,
    detailedRows,
    byCategoryGroup,
  }
}
