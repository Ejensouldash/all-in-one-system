import { prisma } from "@/lib/prisma"
import { getISOWeekDateRange } from "./isoWeek"

export type TraceReportCategory = "BOTTLE" | "CAP" | "LABEL" | "CARTON" | "OUTPUT"

export interface BottleBoxTraceItem {
  id: string
  reportId: string
  materialItemId?: string
  materialSectionKey?: string
  materialTypeLabel?: string // Label Type (e.g. Standard Front) or Carton SKU Label (e.g. 800 ML x 20)
  grossWeightKg?: number     // Cap Gross Weight (kg)
  isoWeek: string
  date: string // YYYY-MM-DD
  dateFormatted: string // DD/MM/YYYY
  shift: string
  line: string
  sku: string
  skuLabel: string
  bottleBatchNo: string
  bottleBags: number
  bottleMult: number
  bottlePcs: number
  boxBatchNo: string
  boxQty: number
  boxType: string
  reportStatus: string
  preparedBy: string
}

export interface LinkedBoxDetail {
  batchNo: string
  date: string
  qty: number
}

export interface BottleBatchSummaryItem {
  bottleBatchNo: string
  machine: string // "BM1", "BM2", "BM1, BM2", or "-"
  materialTypeLabel?: string // Label Type or Carton Size / SKU
  totalGrossWeightKg?: number // Cap Gross Weight (kg)
  sku?: string
  skuLabel?: string
  skus: string
  lines: string
  totalBags: number
  totalPcs: number
  linkedBoxBatches: string
  linkedBoxes?: LinkedBoxDetail[]
  totalBoxesProduced: number
  shiftCount: number
  dates: string
}

export interface OutputTraceItem {
  id: string
  reportId: string
  isoWeek: string
  date: string
  dateFormatted: string
  shift: string
  line: string
  sku: string
  skuLabel: string
  fgBatchNo: string
  boxQty: number
  boxType: string
  bottleBatch: string
  capBatch: string
  labelBatch: string
  cartonBatch: string
  reportStatus: string
  preparedBy: string
}

export interface OutputBatchSummaryItem {
  fgBatchNo: string
  sku: string
  skuLabel: string
  firstDate: string
  dates: string
  lines: string
  totalBoxesProduced: number
  bottleBatches: string
  capBatches: string
  labelBatches: string
  cartonBatches: string
  totalDistributed: number
}

export interface DistributionLineItem {
  distributionDate: string // e.g. "1-Oct" or "DD/MM/YYYY" or ""
  destination: string      // e.g. "P(LOTUS)" or ""
  quantity: number | null  // e.g. 469 or null (blank)
  remarks?: string
}

export interface ProductionBatchDistributionGroup {
  productionDate: string          // YYYY-MM-DD
  productionDateFormatted: string // e.g. 10/1/2026 or 01/10/2026
  batchNumber: string             // e.g. "034025-01"
  totalProduction: number         // e.g. 1252 boxes
  distributions: DistributionLineItem[]
  remarks?: string
}

export interface SkuDistributionGroup {
  sku: string
  skuLabel: string // e.g. "425mlx24"
  batches: ProductionBatchDistributionGroup[]
}

export type BatchCategory = "ALL" | "OUTPUT" | "BOTTLE" | "CAP" | "CARTON" | "LABEL"

export interface BatchFilterCriteria {
  id?: string
  category: BatchCategory
  batchNo: string
}

export interface MultiBatchMatrixItem {
  id: string
  searchedCategory: BatchCategory
  searchedBatch: string
  reportId: string
  reportDate: string
  reportDateFormatted: string
  shift: string
  line: string
  reportStatus: string
  preparedBy: string
  fgSku: string
  fgSkuLabel: string
  fgBatchNo: string
  fgBoxesProduced: number
  bottleBatch: string
  bottlePcs: number
  capBatch: string
  labelBatch: string
  cartonBatch: string
  distributions: DistributionLineItem[]
}

export interface BatchTraceabilityReport {
  dateMode: "ISO_WEEK" | "CUSTOM" | "BATCH_LIST"
  category: TraceReportCategory
  year?: number
  week?: number
  isoWeekString: string // e.g. "2026-W40" or "01/09/2026 to 15/09/2026"
  dateRange: {
    startDate: string
    endDate: string
    shortRange: string
  }
  filterLine: string
  filterBatchNo: string | null
  batchFilters?: BatchFilterCriteria[]
  detailedRows: BottleBoxTraceItem[]
  summaries: BottleBatchSummaryItem[]
  outputRows?: OutputTraceItem[]         // For Sheet 1 when category === "OUTPUT"
  outputSummaries?: OutputBatchSummaryItem[] // For Sheet 2 when category === "OUTPUT"
  distributionGroups: SkuDistributionGroup[] // For Sheet 3 (Production & Distribution)
  matrixRows?: MultiBatchMatrixItem[] // For Sheet 4 (Multi-Batch Trace Matrix)
  totals: {
    totalRecords: number
    totalBottlePcs: number
    totalMaterialBags?: number
    totalBoxesProduced: number
    uniqueBottleBatches: number
    uniqueBoxBatches: number
    totalDistributedBoxes?: number
    uniqueSkus?: number
  }
}

export interface BatchTraceabilityParams {
  dateMode?: "ISO_WEEK" | "CUSTOM" | "BATCH_LIST"
  category?: TraceReportCategory
  year?: number
  week?: number
  from?: string // YYYY-MM-DD
  to?: string   // YYYY-MM-DD
  line?: string
  batchNo?: string
  batchFilters?: BatchFilterCriteria[]
  allTime?: boolean
}

const VALID_TRACE_CATEGORIES: ReadonlySet<TraceReportCategory> = new Set([
  "BOTTLE",
  "CAP",
  "LABEL",
  "CARTON",
  "OUTPUT",
])

export function normalizeTraceCategory(val: unknown): TraceReportCategory {
  const upper = String(val || "").trim().toUpperCase() as TraceReportCategory
  return VALID_TRACE_CATEGORIES.has(upper) ? upper : "BOTTLE"
}

const CAP_PCS_PER_BOX = 4000
const CAP_BOX_WEIGHT_KG = 0.88
const CAP_KG_PER_PC = 0.002125

function parseCapMeta(labelType?: string | null): { weight: number; boxes: number } | null {
  if (!labelType || !labelType.trim().startsWith("{")) return null
  try {
    const p = JSON.parse(labelType)
    return {
      weight: Number(p.weight) || 0,
      boxes: Number(p.boxes ?? p.originalBags) || 0,
    }
  } catch {
    return null
  }
}

function capPcsFromInput(weight: number, boxes: number): number {
  if (weight > 0 && boxes > 0) {
    const net = weight - boxes * CAP_BOX_WEIGHT_KG
    return net > 0 ? Math.round(net / CAP_KG_PER_PC) : 0
  }
  if (weight > 0) return Math.round(weight / CAP_KG_PER_PC)
  if (boxes > 0) return boxes * CAP_PCS_PER_BOX
  return 0
}

function matchesMaterialSection(sectionKey: string, category: TraceReportCategory): boolean {
  const sk = (sectionKey || "").toUpperCase()
  switch (category) {
    case "BOTTLE":
      return sk.includes("BOTTLE")
    case "CAP":
      return sk.includes("CAP") && !sk.includes("CARTON")
    case "LABEL":
      return sk.includes("LABEL")
    case "CARTON":
      return sk.includes("CARTON") || sk.includes("BOX")
    default:
      return false
  }
}

function extractCartonSku(sectionKey: string): string {
  const clean = (sectionKey || "").trim()
  if (/^BOX_/i.test(clean)) return clean.replace(/^BOX_/i, "")
  return clean
}

function formatCartonSkuLabel(sectionKey: string): string {
  const sku = extractCartonSku(sectionKey)
  return SKU_LABELS[sku] || sectionKey || "-"
}

const SKU_LABELS: Record<string, string> = {
  p800_20: "800 ML x 20",
  p800_12: "800 ML x 12",
  p425_24: "425 ML x 24",
  p425_6: "425 ML x 6",
}

const SKU_BOTTLE_PER_BOX: Record<string, number> = {
  p800_20: 20,
  p800_12: 12,
  p425_24: 24,
  p425_6: 6,
}

function getBottlesPerBox(sku: string, skuLabel?: string): number {
  if (SKU_BOTTLE_PER_BOX[sku]) return SKU_BOTTLE_PER_BOX[sku]
  const str = `${sku} ${skuLabel || ""}`
  const match = str.match(/x\s*(\d+)/i)
  if (match) return parseInt(match[1], 10)
  return 1
}

function formatDateDMY(isoDate: string): string {
  if (!isoDate) return "-"
  const parts = isoDate.split("T")[0].split("-")
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`
  return isoDate
}

function formatDistributionDate(d: Date): string {
  // Format as e.g. "1-Oct" to match standard Gambar 2 layout
  const day = d.getDate()
  const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
  return `${day}-${monthNames[d.getMonth()]}`
}

function toDateStr(d: Date): string {
  // Respect +8h Malaysia Timezone standard in system
  return new Date(new Date(d).getTime() + 8 * 60 * 60 * 1000).toISOString().split("T")[0]
}

export async function getBottleToBoxTraceReport(
  params: BatchTraceabilityParams
): Promise<BatchTraceabilityReport> {
  const {
    dateMode = params.from && params.to ? "CUSTOM" : "ISO_WEEK",
    category: rawCategory,
    year = new Date().getFullYear(),
    week = 1,
    from,
    to,
    line = "ALL",
    batchNo = "",
    batchFilters = [],
    allTime = false,
  } = params

  const isBatchMode = dateMode === "BATCH_LIST"
  const activeCategory: TraceReportCategory = isBatchMode
    ? "BOTTLE"
    : normalizeTraceCategory(rawCategory)

  const cleanBatchFilters: BatchFilterCriteria[] = (batchFilters || [])
    .map(f => ({
      id: f.id || `${f.category}-${f.batchNo}`,
      category: f.category || "ALL",
      batchNo: (f.batchNo || "").trim(),
    }))
    .filter(f => f.batchNo.length > 0)

  let startDate: string
  let endDate: string
  let shortRange: string
  let isoWeekString: string

  if (isBatchMode) {
    if (from && to) {
      let cleanFrom = from.trim()
      let cleanTo = to.trim()
      if (cleanFrom > cleanTo) {
        const temp = cleanFrom
        cleanFrom = cleanTo
        cleanTo = temp
      }
      startDate = cleanFrom
      endDate = cleanTo
      shortRange = `${formatDateDMY(startDate)} - ${formatDateDMY(endDate)}`
      isoWeekString = shortRange
    } else {
      startDate = "2020-01-01"
      endDate = new Date().toISOString().split("T")[0]
      shortRange = "All Time"
      isoWeekString = "All Time"
    }
  } else if (dateMode === "CUSTOM" && from && to) {
    let cleanFrom = from.trim()
    let cleanTo = to.trim()
    if (cleanFrom > cleanTo) {
      const temp = cleanFrom
      cleanFrom = cleanTo
      cleanTo = temp
    }
    startDate = cleanFrom
    endDate = cleanTo
    shortRange = `${formatDateDMY(startDate)} - ${formatDateDMY(endDate)}`
    isoWeekString = shortRange
  } else {
    const range = getISOWeekDateRange(year, week)
    startDate = range.startDate
    endDate = range.endDate
    shortRange = range.shortRange
    isoWeekString = `${year}-W${String(week).padStart(2, "0")}`
  }

  const start = new Date(`${startDate}T00:00:00.000Z`)
  const end = new Date(`${endDate}T23:59:59.999Z`)

  const whereClause: any = {
    status: { in: ["APPROVED", "PENDING"] },
    noProduction: false,
  }

  if (!isBatchMode || (from && to)) {
    whereClause.date = { gte: start, lte: end }
  }

  if (line && line !== "ALL") {
    whereClause.line = { contains: line, mode: "insensitive" }
  }

  // If in BATCH_LIST mode with batch filters, construct the Prisma OR condition
  if (isBatchMode && cleanBatchFilters.length > 0) {
    const filterConditions = cleanBatchFilters.map(f => {
      const term = f.batchNo
      switch (f.category) {
        case "OUTPUT":
          return {
            productions: {
              some: {
                batches: {
                  some: { batchNo: { contains: term, mode: "insensitive" } },
                },
              },
            },
          }
        case "BOTTLE":
          return {
            inventory: {
              some: {
                type: "Usage",
                sectionKey: { contains: "BOTTLE", mode: "insensitive" },
                batchNo: { contains: term, mode: "insensitive" },
              },
            },
          }
        case "CAP":
          return {
            inventory: {
              some: {
                type: "Usage",
                sectionKey: { contains: "CAP", mode: "insensitive" },
                NOT: { sectionKey: { contains: "CARTON", mode: "insensitive" } },
                batchNo: { contains: term, mode: "insensitive" },
              },
            },
          }
        case "CARTON":
          return {
            inventory: {
              some: {
                type: "Usage",
                OR: [
                  { sectionKey: { contains: "CARTON", mode: "insensitive" } },
                  { sectionKey: { contains: "BOX", mode: "insensitive" } },
                ],
                batchNo: { contains: term, mode: "insensitive" },
              },
            },
          }
        case "LABEL":
          return {
            inventory: {
              some: {
                type: "Usage",
                sectionKey: { contains: "LABEL", mode: "insensitive" },
                batchNo: { contains: term, mode: "insensitive" },
              },
            },
          }
        case "ALL":
        default:
          return {
            OR: [
              {
                productions: {
                  some: {
                    batches: {
                      some: { batchNo: { contains: term, mode: "insensitive" } },
                    },
                  },
                },
              },
              {
                inventory: {
                  some: {
                    type: "Usage",
                    batchNo: { contains: term, mode: "insensitive" },
                  },
                },
              },
            ],
          }
      }
    })
    whereClause.OR = filterConditions
  }

  const reports = await prisma.dailyReport.findMany({
    where: whereClause,
    include: {
      productions: {
        include: { batches: true },
      },
      inventory: {
        where: {
          type: "Usage",
        },
      },
    },
    orderBy: [{ date: "asc" }, { shift: "asc" }, { line: "asc" }],
  })

  const rawRows: BottleBoxTraceItem[] = []
  const rawOutputRows: OutputTraceItem[] = []
  const boxBatchesSet = new Set<string>()

  // Map to store produced box batch info for Sheet 3
  // Key: `${sku}|${batchNo}`
  const producedBatchMap = new Map<
    string,
    {
      sku: string
      skuLabel: string
      batchNumber: string
      productionDate: string
      productionDateFormatted: string
      totalProduction: number
    }
  >()

  for (const report of reports) {
    const reportDateStr = toDateStr(report.date)
    const reportDateFormatted = formatDateDMY(reportDateStr)

    // 1. Gather production output batches in this report (needed for all categories)
    const boxItems: {
      id: string
      sku: string
      skuLabel: string
      batchNo: string
      qty: number
      type: string
    }[] = []

    for (const prod of report.productions) {
      const skuLabel = SKU_LABELS[prod.productType] || prod.productType
      for (const b of prod.batches) {
        const bNo = (b.batchNo || "").trim()
        const qty = Number(b.qty) || 0
        if (bNo || qty > 0) {
          boxItems.push({
            id: b.id,
            sku: prod.productType,
            skuLabel,
            batchNo: bNo || "N/A — No Batch",
            qty,
            type: b.type === "OTHER" ? (b.otherType || "OTHER") : (b.type || "Standard"),
          })

          if (bNo && !bNo.startsWith("N/A")) {
            boxBatchesSet.add(bNo)

            // Track for Sheet 3 (Production & Distribution)
            const mapKey = `${prod.productType}|${bNo}`
            const existingBatch = producedBatchMap.get(mapKey)
            if (existingBatch) {
              existingBatch.totalProduction += qty
            } else {
              producedBatchMap.set(mapKey, {
                sku: prod.productType,
                skuLabel,
                batchNumber: bNo,
                productionDate: reportDateStr,
                productionDateFormatted: reportDateFormatted,
                totalProduction: qty,
              })
            }
          }
        }
      }
    }

    if (boxItems.length === 0) {
      boxItems.push({
        id: `empty-box-${report.id}`,
        sku: "N/A",
        skuLabel: "N/A",
        batchNo: "N/A — No Batch",
        qty: 0,
        type: "N/A",
      })
    }

    // 2A. OUTPUT mode: gather all raw material batches used in this shift and attach to each FG box output
    if (activeCategory === "OUTPUT") {
      const bottleBList: string[] = []
      const capBList: string[] = []
      const labelBList: string[] = []
      const allCartonBList: string[] = []
      const cartonBySkuMap = new Map<string, string[]>()

      for (const inv of report.inventory) {
        const b = (inv.batchNo || "").trim()
        if (!b) continue
        const sk = (inv.sectionKey || "").toUpperCase()
        if (sk.includes("BOTTLE")) {
          if (!bottleBList.includes(b)) bottleBList.push(b)
        } else if (sk.includes("CAP") && !sk.includes("CARTON")) {
          if (!capBList.includes(b)) capBList.push(b)
        } else if (sk.includes("LABEL")) {
          if (!labelBList.includes(b)) labelBList.push(b)
        } else if (sk.includes("CARTON") || sk.includes("BOX")) {
          if (!allCartonBList.includes(b)) allCartonBList.push(b)
          const cSku = extractCartonSku(inv.sectionKey || "")
          if (cSku) {
            const list = cartonBySkuMap.get(cSku) || []
            if (!list.includes(b)) list.push(b)
            cartonBySkuMap.set(cSku, list)
          }
        }
      }

      const bottleBatchStr = bottleBList.join(", ") || "-"
      const capBatchStr = capBList.join(", ") || "-"
      const labelBatchStr = labelBList.join(", ") || "-"
      const fallbackCartonStr = allCartonBList.join(", ") || "-"

      for (const box of boxItems) {
        const skuCartons = cartonBySkuMap.get(box.sku)
        const cartonBatchStr =
          skuCartons && skuCartons.length > 0 ? skuCartons.join(", ") : fallbackCartonStr

        rawOutputRows.push({
          id: `${report.id}-${box.id}`,
          reportId: report.id,
          isoWeek: isoWeekString,
          date: reportDateStr,
          dateFormatted: reportDateFormatted,
          shift: report.shift || "AM",
          line: report.line || "Line 1",
          sku: box.sku,
          skuLabel: box.skuLabel,
          fgBatchNo: box.batchNo,
          boxQty: box.qty,
          boxType: box.type,
          bottleBatch: bottleBatchStr,
          capBatch: capBatchStr,
          labelBatch: labelBatchStr,
          cartonBatch: cartonBatchStr,
          reportStatus: report.status || "APPROVED",
          preparedBy: report.preparedBy || "N/A",
        })
      }
      continue
    }

    // 2B. Material modes (BOTTLE / CAP / LABEL / CARTON): gather selected category usage batches
    const materialItems: {
      id: string
      sectionKey: string
      batchNo: string
      bags: number
      mult: number
      pcs: number
      materialTypeLabel?: string
      grossWeightKg?: number
    }[] = []

    for (const inv of report.inventory) {
      if (!matchesMaterialSection(inv.sectionKey || "", activeCategory)) continue

      const bNo = (inv.batchNo || "").trim()
      let bags = Number(inv.bags) || 0
      let mult = Number(inv.mult) || 1
      let pcs = Math.round(bags * mult)
      let materialTypeLabel: string | undefined
      let grossWeightKg: number | undefined

      if (activeCategory === "CAP") {
        const meta = parseCapMeta(inv.labelType)
        mult = Number(inv.mult) > 1 ? Number(inv.mult) : CAP_PCS_PER_BOX
        if (bags <= 0 && meta) {
          pcs = capPcsFromInput(meta.weight, meta.boxes)
          bags = pcs > 0 ? pcs / mult : 0
        } else {
          pcs = Math.round(bags * mult)
        }
        grossWeightKg = meta?.weight || 0
      } else if (activeCategory === "LABEL") {
        const rawLt = (inv.labelType || "").trim()
        materialTypeLabel = rawLt && !rawLt.startsWith("{") ? rawLt : "-"
        pcs = Math.round(bags * mult)
      } else if (activeCategory === "CARTON") {
        materialTypeLabel = formatCartonSkuLabel(inv.sectionKey || "")
        pcs = Math.round(bags * mult)
      }

      if (bNo || bags > 0 || (grossWeightKg || 0) > 0) {
        materialItems.push({
          id: inv.id,
          sectionKey: inv.sectionKey || "",
          batchNo: bNo || "N/A — No Batch",
          bags,
          mult,
          pcs,
          materialTypeLabel,
          grossWeightKg,
        })
      }
    }

    if (materialItems.length === 0) {
      materialItems.push({
        id: `empty-${activeCategory.toLowerCase()}-${report.id}`,
        sectionKey: "",
        batchNo: "N/A — Not Logged",
        bags: 0,
        mult: activeCategory === "CAP" ? CAP_PCS_PER_BOX : 1,
        pcs: 0,
        materialTypeLabel: "-",
        grossWeightKg: 0,
      })
    }

    // 3. Cross-link each material batch with output box batches produced in this shift
    for (const mat of materialItems) {
      let targetBoxes = boxItems
      if (activeCategory === "CARTON" && /^BOX_/i.test(mat.sectionKey)) {
        const cartonSku = extractCartonSku(mat.sectionKey)
        const skuMatched = boxItems.filter(b => b.sku === cartonSku)
        if (skuMatched.length > 0) {
          targetBoxes = skuMatched
        }
      }

      for (const box of targetBoxes) {
        rawRows.push({
          id: `${report.id}-${mat.id}-${box.id}`,
          reportId: report.id,
          materialItemId: mat.id,
          materialSectionKey: mat.sectionKey,
          materialTypeLabel: mat.materialTypeLabel,
          grossWeightKg: mat.grossWeightKg,
          isoWeek: isoWeekString,
          date: reportDateStr,
          dateFormatted: reportDateFormatted,
          shift: report.shift || "AM",
          line: report.line || "Line 1",
          sku: box.sku,
          skuLabel: box.skuLabel,
          bottleBatchNo: mat.batchNo,
          bottleBags: mat.bags,
          bottleMult: mat.mult,
          bottlePcs: mat.pcs,
          boxBatchNo: box.batchNo,
          boxQty: box.qty,
          boxType: box.type,
          reportStatus: report.status || "APPROVED",
          preparedBy: report.preparedBy || "N/A",
        })
      }
    }
  }

  // 4. Filter by batch number if specified
  const cleanFilter = (batchNo || "").trim().toLowerCase()
  let detailedRows = rawRows
  let outputRows = rawOutputRows

  if (activeCategory === "OUTPUT") {
    if (cleanFilter) {
      outputRows = rawOutputRows.filter(row =>
        row.fgBatchNo.toLowerCase().includes(cleanFilter)
      )
    }
  } else if (cleanBatchFilters.length > 0) {
    detailedRows = rawRows.filter(row => {
      const matchedReport = reports.find(r => r.id === row.reportId)
      if (!matchedReport) return false
      return cleanBatchFilters.some(f => {
        const term = f.batchNo.toLowerCase()
        if (f.category === "OUTPUT") {
          return row.boxBatchNo.toLowerCase().includes(term)
        } else if (f.category === "BOTTLE") {
          return row.bottleBatchNo.toLowerCase().includes(term)
        } else if (f.category === "CAP") {
          return matchedReport.inventory.some(
            i =>
              i.sectionKey.toUpperCase().includes("CAP") &&
              !i.sectionKey.toUpperCase().includes("CARTON") &&
              (i.batchNo || "").toLowerCase().includes(term)
          )
        } else if (f.category === "CARTON") {
          return matchedReport.inventory.some(
            i =>
              (i.sectionKey.toUpperCase().includes("CARTON") || i.sectionKey.toUpperCase().includes("BOX")) &&
              (i.batchNo || "").toLowerCase().includes(term)
          )
        } else if (f.category === "LABEL") {
          return matchedReport.inventory.some(
            i =>
              i.sectionKey.toUpperCase().includes("LABEL") &&
              (i.batchNo || "").toLowerCase().includes(term)
          )
        } else {
          // ALL categories
          return (
            row.boxBatchNo.toLowerCase().includes(term) ||
            row.bottleBatchNo.toLowerCase().includes(term) ||
            matchedReport.inventory.some(i => (i.batchNo || "").toLowerCase().includes(term))
          )
        }
      })
    })
  } else if (cleanFilter) {
    detailedRows = rawRows.filter(
      row =>
        row.bottleBatchNo.toLowerCase().includes(cleanFilter) ||
        row.boxBatchNo.toLowerCase().includes(cleanFilter)
    )
  }

  // 5. Generate Sheet 2 Aggregated Summaries by Material Batch & SKU (for Material categories)
  // Precompute output bottle ratio per SKU for proportional material allocation across multi-SKU shifts
  const reportSkuRatioMap = new Map<string, number>()
  for (const report of reports) {
    let totalOutputBottles = 0
    const skuBottlesMap = new Map<string, number>()

    for (const prod of report.productions) {
      const bpb = getBottlesPerBox(prod.productType, SKU_LABELS[prod.productType])
      const bottles = (Number(prod.totalBox) || 0) * bpb
      skuBottlesMap.set(prod.productType, (skuBottlesMap.get(prod.productType) || 0) + bottles)
      totalOutputBottles += bottles
    }

    if (totalOutputBottles > 0) {
      for (const [sku, bottles] of skuBottlesMap.entries()) {
        reportSkuRatioMap.set(`${report.id}|${sku}`, bottles / totalOutputBottles)
      }
    } else {
      const count = report.productions.length || 1
      for (const prod of report.productions) {
        reportSkuRatioMap.set(`${report.id}|${prod.productType}`, 1 / count)
      }
    }
  }

  const summaryMap = new Map<
    string,
    {
      bottleBatchNo: string
      sku: string
      skuLabel: string
      machinesSet: Set<string>
      materialTypesSet: Set<string>
      linesSet: Set<string>
      datesSet: Set<string>
      shiftReportsSet: Set<string>
      shiftBottleUsage: Map<string, { bags: number; pcs: number; grossWeightKg: number }>
      boxBatchesMap: Map<string, { qty: number; date: string }>
    }
  >()

  for (const row of detailedRows) {
    const groupKey =
      activeCategory === "LABEL" || activeCategory === "CARTON"
        ? `${row.bottleBatchNo}|${row.materialTypeLabel || "-"}|${row.skuLabel}`
        : `${row.bottleBatchNo}|${row.skuLabel}`

    let entry = summaryMap.get(groupKey)
    if (!entry) {
      entry = {
        bottleBatchNo: row.bottleBatchNo,
        sku: row.sku,
        skuLabel: row.skuLabel,
        machinesSet: new Set(),
        materialTypesSet: new Set(),
        linesSet: new Set(),
        datesSet: new Set(),
        shiftReportsSet: new Set(),
        shiftBottleUsage: new Map(),
        boxBatchesMap: new Map(),
      }
      summaryMap.set(groupKey, entry)
    }

    // Determine machine (Bottle only): 425ML Bag 181 = BM1, 425ML Bag 162 = BM2
    if (activeCategory === "BOTTLE") {
      if (row.bottleMult === 181 || row.bottleBatchNo.toUpperCase().startsWith("BM1")) {
        entry.machinesSet.add("BM1")
      } else if (row.bottleMult === 162 || row.bottleBatchNo.toUpperCase().startsWith("BM2")) {
        entry.machinesSet.add("BM2")
      }
    }

    if (row.materialTypeLabel && row.materialTypeLabel !== "-") {
      entry.materialTypesSet.add(row.materialTypeLabel)
    }
    if (row.line) entry.linesSet.add(row.line)
    if (row.dateFormatted) entry.datesSet.add(row.dateFormatted)
    entry.shiftReportsSet.add(row.reportId)

    const usageKey = row.materialItemId ? `${row.reportId}|${row.materialItemId}` : row.reportId
    if (!entry.shiftBottleUsage.has(usageKey)) {
      const isDirectCartonSkuMatch =
        activeCategory === "CARTON" &&
        Boolean(row.materialSectionKey && /^BOX_/i.test(row.materialSectionKey)) &&
        extractCartonSku(row.materialSectionKey || "") === row.sku
      const ratio = isDirectCartonSkuMatch
        ? 1
        : (reportSkuRatioMap.get(`${row.reportId}|${row.sku}`) ?? 1)
      entry.shiftBottleUsage.set(usageKey, {
        bags: row.bottleBags * ratio,
        pcs: row.bottlePcs * ratio,
        grossWeightKg: (row.grossWeightKg || 0) * ratio,
      })
    }

    // Box batches specifically produced for this SKU
    if (row.boxBatchNo && row.boxBatchNo !== "N/A — No Batch") {
      const existing = entry.boxBatchesMap.get(row.boxBatchNo)
      const maxQty = existing ? Math.max(existing.qty, row.boxQty) : row.boxQty
      entry.boxBatchesMap.set(row.boxBatchNo, {
        qty: maxQty,
        date: row.dateFormatted || "-",
      })
    }
  }

  const summaries: BottleBatchSummaryItem[] = Array.from(summaryMap.values()).map(entry => {
    let totalBags = 0
    let totalPcs = 0
    let totalGrossWeightKg = 0
    for (const u of entry.shiftBottleUsage.values()) {
      totalBags += u.bags
      totalPcs += u.pcs
      totalGrossWeightKg += u.grossWeightKg
    }

    let totalBoxesProduced = 0
    const linkedBoxBatchesList: string[] = []
    const linkedBoxes: LinkedBoxDetail[] = []
    for (const [bNo, info] of entry.boxBatchesMap.entries()) {
      totalBoxesProduced += info.qty
      linkedBoxBatchesList.push(`${bNo} (${info.qty.toLocaleString()} boxes)`)
      linkedBoxes.push({
        batchNo: bNo,
        date: info.date,
        qty: info.qty,
      })
    }

    // Sort linked boxes by date, then batchNo
    linkedBoxes.sort((a, b) => a.date.localeCompare(b.date) || a.batchNo.localeCompare(b.batchNo))

    const machine = entry.machinesSet.size > 0
      ? Array.from(entry.machinesSet).sort().join(", ")
      : "-"

    const materialTypeLabel = entry.materialTypesSet.size > 0
      ? Array.from(entry.materialTypesSet).sort().join(", ")
      : "-"

    return {
      bottleBatchNo: entry.bottleBatchNo,
      machine,
      materialTypeLabel,
      totalGrossWeightKg: Math.round(totalGrossWeightKg * 100) / 100,
      sku: entry.sku,
      skuLabel: entry.skuLabel,
      skus: entry.skuLabel,
      lines: Array.from(entry.linesSet).join(", ") || "-",
      totalBags: Math.round(totalBags * 100) / 100,
      totalPcs: Math.round(totalPcs),
      linkedBoxBatches: linkedBoxBatchesList.join("; ") || "None",
      linkedBoxes,
      totalBoxesProduced,
      shiftCount: entry.shiftReportsSet.size,
      dates: Array.from(entry.datesSet).join(", ") || "-",
    }
  })

  // Sort summaries: primary by bottleBatchNo, secondary by materialTypeLabel, tertiary by skuLabel
  summaries.sort((a, b) => {
    if (a.bottleBatchNo !== b.bottleBatchNo) {
      return a.bottleBatchNo.localeCompare(b.bottleBatchNo)
    }
    if ((a.materialTypeLabel || "") !== (b.materialTypeLabel || "")) {
      return (a.materialTypeLabel || "").localeCompare(b.materialTypeLabel || "")
    }
    return (a.skuLabel || a.skus).localeCompare(b.skuLabel || b.skus)
  })

  // 6. Generate Sheet 3: Production & Distribution Groups (Gambar 2 format)
  // Query all DO items matching the produced box batch numbers
  const doItems = boxBatchesSet.size > 0
    ? await prisma.dOLineItem.findMany({
        where: {
          batchNumber: { in: Array.from(boxBatchesSet) },
        },
        include: {
          distributionOrder: {
            select: {
              distributionDate: true,
              destination: true,
            },
          },
        },
      })
    : []

  // Sort DO items in memory by distributionDate
  if (doItems.length > 0) {
    doItems.sort((a, b) => {
      const timeA = a.distributionOrder?.distributionDate ? new Date(a.distributionOrder.distributionDate).getTime() : 0
      const timeB = b.distributionOrder?.distributionDate ? new Date(b.distributionOrder.distributionDate).getTime() : 0
      return timeA - timeB
    })
  }

  // Group DO items by batchNumber
  const doByBatchMap = new Map<string, DistributionLineItem[]>()
  for (const item of doItems) {
    const bKey = item.batchNumber.trim()
    const doDate = item.distributionOrder?.distributionDate
      ? formatDistributionDate(new Date(item.distributionOrder.distributionDate))
      : "-"
    const dest = item.distributionOrder?.destination || "-"

    let list = doByBatchMap.get(bKey)
    if (!list) {
      list = []
      doByBatchMap.set(bKey, list)
    }
    list.push({
      distributionDate: doDate,
      destination: dest,
      quantity: item.qtySent,
    })
  }

  // 6B. Build Sheet 2 Summaries for OUTPUT category (needs doByBatchMap for DO Distributed totals)
  const outputSummaries: OutputBatchSummaryItem[] = []
  if (activeCategory === "OUTPUT") {
    const outSummaryMap = new Map<
      string,
      {
        fgBatchNo: string
        sku: string
        skuLabel: string
        firstDate: string
        datesSet: Set<string>
        linesSet: Set<string>
        totalBoxesProduced: number
        bottleSet: Set<string>
        capSet: Set<string>
        labelSet: Set<string>
        cartonSet: Set<string>
      }
    >()

    const addCommaTokens = (target: Set<string>, str: string) => {
      for (const tok of str.split(",")) {
        const clean = tok.trim()
        if (clean && clean !== "-") target.add(clean)
      }
    }

    for (const row of outputRows) {
      const key = `${row.fgBatchNo}|${row.sku}`
      let entry = outSummaryMap.get(key)
      if (!entry) {
        entry = {
          fgBatchNo: row.fgBatchNo,
          sku: row.sku,
          skuLabel: row.skuLabel,
          firstDate: row.date,
          datesSet: new Set(),
          linesSet: new Set(),
          totalBoxesProduced: 0,
          bottleSet: new Set(),
          capSet: new Set(),
          labelSet: new Set(),
          cartonSet: new Set(),
        }
        outSummaryMap.set(key, entry)
      }
      if (row.date && row.date < entry.firstDate) entry.firstDate = row.date
      if (row.dateFormatted) entry.datesSet.add(row.dateFormatted)
      if (row.line) entry.linesSet.add(row.line)
      entry.totalBoxesProduced += row.boxQty
      addCommaTokens(entry.bottleSet, row.bottleBatch)
      addCommaTokens(entry.capSet, row.capBatch)
      addCommaTokens(entry.labelSet, row.labelBatch)
      addCommaTokens(entry.cartonSet, row.cartonBatch)
    }

    for (const entry of outSummaryMap.values()) {
      const distLines = entry.fgBatchNo && !entry.fgBatchNo.startsWith("N/A")
        ? doByBatchMap.get(entry.fgBatchNo) || []
        : []
      const totalDistributed = distLines.reduce((sum, d) => sum + (d.quantity || 0), 0)

      outputSummaries.push({
        fgBatchNo: entry.fgBatchNo,
        sku: entry.sku,
        skuLabel: entry.skuLabel,
        firstDate: entry.firstDate,
        dates: Array.from(entry.datesSet).join(", ") || "-",
        lines: Array.from(entry.linesSet).join(", ") || "-",
        totalBoxesProduced: entry.totalBoxesProduced,
        bottleBatches: Array.from(entry.bottleSet).join(", ") || "-",
        capBatches: Array.from(entry.capSet).join(", ") || "-",
        labelBatches: Array.from(entry.labelSet).join(", ") || "-",
        cartonBatches: Array.from(entry.cartonSet).join(", ") || "-",
        totalDistributed,
      })
    }

    outputSummaries.sort(
      (a, b) =>
        a.firstDate.localeCompare(b.firstDate) ||
        a.fgBatchNo.localeCompare(b.fgBatchNo) ||
        a.skuLabel.localeCompare(b.skuLabel)
    )
  }

  // Filter produced batches if batchNo filter is set
  const filteredBatches = Array.from(producedBatchMap.values()).filter(b => {
    if (cleanBatchFilters.length > 0) {
      return cleanBatchFilters.some(f => {
        const term = f.batchNo.toLowerCase()
        if (f.category === "OUTPUT" || f.category === "ALL") {
          if (b.batchNumber.toLowerCase().includes(term)) return true
        }
        return detailedRows.some(r => r.boxBatchNo === b.batchNumber && r.sku === b.sku)
      })
    }
    if (!cleanFilter) return true
    if (activeCategory === "OUTPUT") {
      return b.batchNumber.toLowerCase().includes(cleanFilter)
    }
    return (
      b.batchNumber.toLowerCase().includes(cleanFilter) ||
      detailedRows.some(r => r.boxBatchNo === b.batchNumber && r.sku === b.sku)
    )
  })

  // Group by SKU
  const skuDistributionMap = new Map<string, SkuDistributionGroup>()
  for (const pb of filteredBatches) {
    let group = skuDistributionMap.get(pb.sku)
    if (!group) {
      group = {
        sku: pb.sku,
        skuLabel: pb.skuLabel,
        batches: [],
      }
      skuDistributionMap.set(pb.sku, group)
    }

    // Get distribution lines for this batch, or produce 1 blank line for warehouse manual entry
    const existingDOs = doByBatchMap.get(pb.batchNumber)
    const distributions: DistributionLineItem[] =
      existingDOs && existingDOs.length > 0
        ? existingDOs
        : [{ distributionDate: "", destination: "", quantity: null }]

    group.batches.push({
      productionDate: pb.productionDate,
      productionDateFormatted: pb.productionDateFormatted,
      batchNumber: pb.batchNumber,
      totalProduction: pb.totalProduction,
      distributions,
    })
  }

  const distributionGroups: SkuDistributionGroup[] = Array.from(skuDistributionMap.values())

  // 7. Generate Sheet 4: Multi-Batch Trace Matrix
  const matrixRows: MultiBatchMatrixItem[] = []
  const filtersToTrace: BatchFilterCriteria[] =
    cleanBatchFilters.length > 0
      ? cleanBatchFilters
      : cleanFilter
      ? [{ category: activeCategory === "OUTPUT" ? "OUTPUT" : "ALL", batchNo: cleanFilter }]
      : []

  if (filtersToTrace.length > 0) {
    for (const f of filtersToTrace) {
      const term = f.batchNo.toLowerCase()
      const useCategoryOrOutput = cleanBatchFilters.length === 0 && Boolean(cleanFilter) && activeCategory !== "OUTPUT"
      for (const report of reports) {
        let isMatch = false
        if (useCategoryOrOutput) {
          isMatch =
            report.productions.some(p =>
              p.batches.some(b => (b.batchNo || "").toLowerCase().includes(term))
            ) ||
            report.inventory.some(
              i =>
                matchesMaterialSection(i.sectionKey || "", activeCategory) &&
                (i.batchNo || "").toLowerCase().includes(term)
            )
        } else if (f.category === "OUTPUT") {
          isMatch = report.productions.some(p =>
            p.batches.some(b => (b.batchNo || "").toLowerCase().includes(term))
          )
        } else if (f.category === "BOTTLE") {
          isMatch = report.inventory.some(
            i =>
              i.sectionKey.toUpperCase().includes("BOTTLE") &&
              (i.batchNo || "").toLowerCase().includes(term)
          )
        } else if (f.category === "CAP") {
          isMatch = report.inventory.some(
            i =>
              i.sectionKey.toUpperCase().includes("CAP") &&
              !i.sectionKey.toUpperCase().includes("CARTON") &&
              (i.batchNo || "").toLowerCase().includes(term)
          )
        } else if (f.category === "CARTON") {
          isMatch = report.inventory.some(
            i =>
              (i.sectionKey.toUpperCase().includes("CARTON") ||
                i.sectionKey.toUpperCase().includes("BOX")) &&
              (i.batchNo || "").toLowerCase().includes(term)
          )
        } else if (f.category === "LABEL") {
          isMatch = report.inventory.some(
            i =>
              i.sectionKey.toUpperCase().includes("LABEL") &&
              (i.batchNo || "").toLowerCase().includes(term)
          )
        } else {
          isMatch =
            report.productions.some(p =>
              p.batches.some(b => (b.batchNo || "").toLowerCase().includes(term))
            ) ||
            report.inventory.some(i => (i.batchNo || "").toLowerCase().includes(term))
        }

        if (!isMatch) continue

        const repDateStr = toDateStr(report.date)
        const repDateFormatted = formatDateDMY(repDateStr)

        // Material batches
        const bottleBList: string[] = []
        let bottlePcsTotal = 0
        const capBList: string[] = []
        const labelBList: string[] = []
        const cartonBList: string[] = []

        for (const inv of report.inventory) {
          const b = (inv.batchNo || "").trim()
          if (!b) continue
          const sk = (inv.sectionKey || "").toUpperCase()
          if (sk.includes("BOTTLE")) {
            if (!bottleBList.includes(b)) bottleBList.push(b)
            bottlePcsTotal += Math.round((Number(inv.bags) || 0) * (Number(inv.mult) || 1))
          } else if (sk.includes("CAP") && !sk.includes("CARTON")) {
            if (!capBList.includes(b)) capBList.push(b)
          } else if (sk.includes("LABEL")) {
            if (!labelBList.includes(b)) labelBList.push(b)
          } else if (sk.includes("CARTON") || sk.includes("BOX")) {
            if (!cartonBList.includes(b)) cartonBList.push(b)
          }
        }

        const bottleBatchStr = bottleBList.join(", ") || "-"
        const capBatchStr = capBList.join(", ") || "-"
        const labelBatchStr = labelBList.join(", ") || "-"
        const cartonBatchStr = cartonBList.join(", ") || "-"

        // Production output batches in this report
        let reportProdCount = 0
        for (const prod of report.productions) {
          const skuLabel = SKU_LABELS[prod.productType] || prod.productType
          for (const b of prod.batches) {
            reportProdCount++
            const fgBNo = (b.batchNo || "").trim() || "N/A"
            const dists = fgBNo !== "N/A" ? doByBatchMap.get(fgBNo) || [] : []

            matrixRows.push({
              id: `${f.category}-${f.batchNo}-${report.id}-${b.id}`,
              searchedCategory: useCategoryOrOutput ? activeCategory : f.category,
              searchedBatch: f.batchNo,
              reportId: report.id,
              reportDate: repDateStr,
              reportDateFormatted: repDateFormatted,
              shift: report.shift || "AM",
              line: report.line || "Line 1",
              reportStatus: report.status || "APPROVED",
              preparedBy: report.preparedBy || "N/A",
              fgSku: prod.productType,
              fgSkuLabel: skuLabel,
              fgBatchNo: fgBNo,
              fgBoxesProduced: Number(b.qty) || 0,
              bottleBatch: bottleBatchStr,
              bottlePcs: bottlePcsTotal,
              capBatch: capBatchStr,
              labelBatch: labelBatchStr,
              cartonBatch: cartonBatchStr,
              distributions:
                dists.length > 0
                  ? dists
                  : [{ distributionDate: "-", destination: "In Warehouse / Not Distributed", quantity: null }],
            })
          }
        }

        if (reportProdCount === 0) {
          matrixRows.push({
            id: `${f.category}-${f.batchNo}-${report.id}-no-prod`,
            searchedCategory: useCategoryOrOutput ? activeCategory : f.category,
            searchedBatch: f.batchNo,
            reportId: report.id,
            reportDate: repDateStr,
            reportDateFormatted: repDateFormatted,
            shift: report.shift || "AM",
            line: report.line || "Line 1",
            reportStatus: report.status || "APPROVED",
            preparedBy: report.preparedBy || "N/A",
            fgSku: "N/A",
            fgSkuLabel: "N/A",
            fgBatchNo: "N/A",
            fgBoxesProduced: 0,
            bottleBatch: bottleBatchStr,
            bottlePcs: bottlePcsTotal,
            capBatch: capBatchStr,
            labelBatch: labelBatchStr,
            cartonBatch: cartonBatchStr,
            distributions: [{ distributionDate: "-", destination: "-", quantity: null }],
          })
        }
      }
    }
  }

  // Compute Overall Totals
  const isOutputMode = activeCategory === "OUTPUT"

  const uniqueBottleBatches = new Set(
    detailedRows.map(r => r.bottleBatchNo).filter(b => b && !b.startsWith("N/A"))
  ).size
  const uniqueBoxBatches = isOutputMode
    ? new Set(outputRows.map(r => r.fgBatchNo).filter(b => b && !b.startsWith("N/A"))).size
    : new Set(detailedRows.map(r => r.boxBatchNo).filter(b => b && !b.startsWith("N/A"))).size

  const uniqueSkus = isOutputMode
    ? new Set(outputRows.map(r => r.sku).filter(s => s && s !== "N/A")).size
    : new Set(detailedRows.map(r => r.sku).filter(s => s && s !== "N/A")).size

  let totalBottlePcs = 0
  let totalMaterialBags = 0
  for (const s of summaries) {
    totalBottlePcs += s.totalPcs
    totalMaterialBags += s.totalBags
  }
  totalMaterialBags = Math.round(totalMaterialBags * 100) / 100

  const totalBoxesProduced = isOutputMode
    ? outputSummaries.reduce((acc, s) => acc + s.totalBoxesProduced, 0)
    : summaries.reduce((acc, s) => acc + s.totalBoxesProduced, 0)

  const totalDistributedBoxes = isOutputMode
    ? outputSummaries.reduce((acc, s) => acc + s.totalDistributed, 0)
    : 0

  return {
    dateMode,
    category: activeCategory,
    year,
    week,
    isoWeekString,
    dateRange: {
      startDate,
      endDate,
      shortRange,
    },
    filterLine: line,
    filterBatchNo: cleanFilter || (cleanBatchFilters.length > 0 ? cleanBatchFilters.map(f => f.batchNo).join(", ") : null),
    batchFilters: cleanBatchFilters.length > 0 ? cleanBatchFilters : undefined,
    detailedRows,
    summaries,
    outputRows: isOutputMode ? outputRows : undefined,
    outputSummaries: isOutputMode ? outputSummaries : undefined,
    distributionGroups,
    matrixRows: matrixRows.length > 0 ? matrixRows : undefined,
    totals: {
      totalRecords: isOutputMode ? outputRows.length : detailedRows.length,
      totalBottlePcs,
      totalMaterialBags,
      totalBoxesProduced,
      uniqueBottleBatches,
      uniqueBoxBatches,
      totalDistributedBoxes,
      uniqueSkus,
    },
  }
}
