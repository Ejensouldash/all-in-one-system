import "server-only"

import { prisma } from "@/lib/prisma"
import type {
  CoaSampleAttachment,
  CoaTestParameter,
  DailyKarShiftSource,
  ProductDecisionCategoryValue,
  ProductHoldReleaseKpi,
  ProductHoldReleaseRow,
  ProductHoldReleaseRowSource,
  ProductLabStatusValue,
  ProductQaApprovalValue,
  ProductSheetGroup,
} from "./productHoldReleaseTypes"
import {
  buildRowKey,
  defaultDecisionForAllocation,
  formatUtcDateMeta,
  inferDecisionCategory,
  inferLabStatusFromStatusText,
  normalizeAllocationType,
  normalizeProductTypeToSku,
} from "./productHoldReleaseTypes"

// Start pulling Daily KAR production output fresh from 1 October 2026 onwards.
export const PRODUCT_HOLD_RELEASE_START_DATE = new Date("2026-10-01T00:00:00.000Z")

export interface ProductHoldReleaseFilters {
  sheet?: ProductSheetGroup
  q?: string
  week?: number | null
  month?: string // YYYY-MM
  decision?: ProductDecisionCategoryValue | "ALL"
  labStatus?: ProductLabStatusValue | "ALL"
  qaApproval?: ProductQaApprovalValue | "ALL"
  sort?: "desc" | "asc"
}

function parseJsonParameters(raw: unknown): CoaTestParameter[] {
  if (!Array.isArray(raw)) return []
  return raw.map((entry: unknown) => {
    const item = entry && typeof entry === "object" ? (entry as Record<string, unknown>) : {}
    return {
      parameter: String(item.parameter || ""),
      unit: String(item.unit || ""),
      testMethod: String(item.testMethod || ""),
      result: String(item.result || ""),
      qcFlag: item.qcFlag === "ATTENTION" ? "ATTENTION" : item.qcFlag === "OK" ? "OK" : undefined,
      qcHint: item.qcHint ? String(item.qcHint) : undefined,
    }
  })
}

export async function getProductHoldReleaseData(filters: ProductHoldReleaseFilters = {}): Promise<{
  rows: ProductHoldReleaseRow[]
  allRows: ProductHoldReleaseRow[]
  kpi: ProductHoldReleaseKpi
  availableWeeks: number[]
  availableMonths: string[]
}> {
  const [reports, savedRecords] = await Promise.all([
    prisma.dailyReport.findMany({
      where: {
        date: { gte: PRODUCT_HOLD_RELEASE_START_DATE },
        status: { in: ["PENDING", "APPROVED"] },
        noProduction: false,
      },
      orderBy: [{ date: "asc" }, { createdAt: "asc" }],
      select: {
        id: true,
        date: true,
        shift: true,
        line: true,
        status: true,
        productions: {
          select: {
            productType: true,
            batches: {
              select: {
                batchNo: true,
                qty: true,
                type: true,
                otherType: true,
              },
            },
          },
        },
      },
    }),
    prisma.productHoldReleaseRecord.findMany({
      include: {
        coaLinks: {
          orderBy: { linkedAt: "desc" },
          include: {
            sample: {
              include: {
                document: true,
              },
            },
          },
        },
        _count: {
          select: { audits: true },
        },
      },
    }),
  ])

  const savedMap = new Map<string, (typeof savedRecords)[number]>()
  for (const rec of savedRecords) {
    const meta = formatUtcDateMeta(rec.productionDate)
    const key = buildRowKey(meta.dateIso, rec.sku, rec.batchNo.trim().toUpperCase(), rec.allocationType.trim().toUpperCase())
    savedMap.set(key, rec)
  }

  // Aggregate Daily KAR batches by (productionDate, sku, batchNo, allocationType)
  const aggregated = new Map<
    string,
    {
      dateUtc: Date
      dateIso: string
      dateDisplay: string
      week: number
      dayName: string
      sku: string
      bottleSize: "800" | "425"
      sheetGroup: Exclude<ProductSheetGroup, "ALL">
      batchNo: string
      allocationType: string
      quantity: number
      hasPendingKar: boolean
      shiftSources: DailyKarShiftSource[]
    }
  >()

  for (const report of reports) {
    const dateMeta = formatUtcDateMeta(report.date)
    for (const prod of report.productions) {
      const skuInfo = normalizeProductTypeToSku(prod.productType)
      if (!skuInfo) continue

      for (const batch of prod.batches) {
        const batchNo = (batch.batchNo || "").trim().toUpperCase()
        if (!batchNo) continue
        const qty = Number(batch.qty) || 0
        if (qty <= 0) continue

        const allocationType = normalizeAllocationType(batch.type, batch.otherType)
        const key = buildRowKey(dateMeta.dateIso, skuInfo.sku, batchNo, allocationType)

        const existing = aggregated.get(key)
        if (existing) {
          existing.quantity += qty
          if (report.status !== "APPROVED") existing.hasPendingKar = true
          existing.shiftSources.push({
            reportId: report.id,
            shift: report.shift,
            line: report.line,
            status: report.status,
            qty,
          })
        } else {
          aggregated.set(key, {
            dateUtc: report.date,
            dateIso: dateMeta.dateIso,
            dateDisplay: dateMeta.dateDisplay,
            week: dateMeta.week,
            dayName: dateMeta.dayName,
            sku: skuInfo.sku,
            bottleSize: skuInfo.bottleSize,
            sheetGroup: skuInfo.sheetGroup,
            batchNo,
            allocationType,
            quantity: qty,
            hasPendingKar: report.status !== "APPROVED",
            shiftSources: [
              {
                reportId: report.id,
                shift: report.shift,
                line: report.line,
                status: report.status,
                qty,
              },
            ],
          })
        }
      }
    }
  }

  const mapCoaAttachments = (rec: (typeof savedRecords)[number] | undefined): CoaSampleAttachment[] =>
    rec
      ? rec.coaLinks.map((link) => ({
          linkId: link.id,
          sampleId: link.sample.id,
          documentId: link.sample.document.id,
          fileName: link.sample.document.fileName,
          labVendorName: link.sample.document.labVendorName,
          labAddress: link.sample.document.labAddress,
          labContact: link.sample.document.labContact,
          labJobNo: link.sample.document.labJobNo,
          reportStage: link.sample.document.reportStage,
          reportNo: link.sample.reportNo,
          labSampleId: link.sample.sampleId,
          sampleMarkingRaw: link.sample.sampleMarkingRaw,
          batchNo: link.sample.batchNo,
          bottleSize: link.sample.bottleSize,
          sampleDescription: link.sample.sampleDescription,
          pageRange: link.sample.pageRange,
          reportedDate: link.sample.document.reportedDate,
          sampleReceivedDate: link.sample.document.sampleReceivedDate,
          testingPeriod: link.sample.document.testingPeriod,
          sampleCondition: link.sample.document.sampleCondition,
          testResults: parseJsonParameters(link.sample.testResults),
          verdictLabel: link.sample.verdictLabel,
          verdictNotes: link.sample.verdictNotes,
          confirmedByName: link.sample.confirmedByName,
          confirmedAt: link.sample.confirmedAt.toISOString(),
          uploadedByName: link.sample.document.uploadedByName,
          uploadedAt: link.sample.document.createdAt.toISOString(),
        }))
      : []

  const allRows: ProductHoldReleaseRow[] = []
  const weekSet = new Set<number>()
  const monthSet = new Set<string>()
  const consumedSavedKeys = new Set<string>()

  for (const [rowKey, agg] of aggregated.entries()) {
    weekSet.add(agg.week)
    monthSet.add(agg.dateIso.slice(0, 7))

    const saved = savedMap.get(rowKey)
    if (saved) consumedSavedKeys.add(rowKey)
    const fallbackDecision = defaultDecisionForAllocation(agg.allocationType)

    allRows.push({
      rowKey,
      recordId: saved?.id ?? null,
      rowSource: "DAILY_KAR",
      productionDate: agg.dateIso,
      dateDisplay: agg.dateDisplay,
      week: agg.week,
      dayName: agg.dayName,
      sku: agg.sku,
      bottleSize: agg.bottleSize,
      sheetGroup: agg.sheetGroup,
      batchNo: agg.batchNo,
      allocationType: agg.allocationType,
      quantity: agg.quantity,
      totalPalletText: saved?.totalPalletText ?? "",
      hasPendingKar: agg.hasPendingKar,
      shiftSources: agg.shiftSources,
      dateVerifiedText: saved?.dateVerifiedText ?? "",
      decisionCategory: (saved?.decisionCategory as ProductDecisionCategoryValue) ?? fallbackDecision.decisionCategory,
      decisionLabel: saved?.decisionLabel ?? fallbackDecision.decisionLabel,
      qcCheckText: saved?.qcCheckText ?? "",
      labStatus: (saved?.labStatus as ProductLabStatusValue) ?? "NOT_SENT",
      labStatusText: saved?.labStatusText ?? "",
      labSentDate: saved?.labSentDate ? formatUtcDateMeta(saved.labSentDate).dateIso : null,
      labVendorName: saved?.labVendorName ?? "",
      labResultLabel: saved?.labResultLabel ?? "",
      qaApproval: saved?.qaApproval ?? "PENDING",
      qaApprovedByName: saved?.qaApprovedByName ?? null,
      qaApprovedAt: saved?.qaApprovedAt?.toISOString() ?? null,
      remarks: saved?.remarks ?? "",
      coaAttachments: mapCoaAttachments(saved),
      auditCount: saved?._count.audits ?? 0,
      updatedByName: saved?.updatedByName ?? null,
      updatedAt: saved?.updatedAt ? saved.updatedAt.toISOString() : null,
    })
  }

  // Hybrid mode: append standalone Excel-imported rows (e.g. historical Sept Week 39-40,
  // split lots, or rows not present in Daily KAR) so no QC history is hidden.
  for (const [rowKey, rec] of savedMap.entries()) {
    if (consumedSavedKeys.has(rowKey)) continue
    const isStandaloneExcel =
      rec.source === "EXCEL_IMPORT" ||
      rec.importedQuantity !== null ||
      rec.productionDate < PRODUCT_HOLD_RELEASE_START_DATE
    if (!isStandaloneExcel) continue

    const skuInfo = normalizeProductTypeToSku(rec.sku)
    if (!skuInfo) continue

    const dateMeta = formatUtcDateMeta(rec.productionDate)
    weekSet.add(dateMeta.week)
    monthSet.add(dateMeta.dateIso.slice(0, 7))

    const allocationType = rec.allocationType.trim().toUpperCase() || "STANDARD"
    const fallbackDecision = defaultDecisionForAllocation(allocationType)

    allRows.push({
      rowKey,
      recordId: rec.id,
      rowSource: "EXCEL_IMPORT",
      productionDate: dateMeta.dateIso,
      dateDisplay: dateMeta.dateDisplay,
      week: dateMeta.week,
      dayName: dateMeta.dayName,
      sku: skuInfo.sku,
      bottleSize: skuInfo.bottleSize,
      sheetGroup: skuInfo.sheetGroup,
      batchNo: rec.batchNo.trim().toUpperCase(),
      allocationType,
      quantity: rec.importedQuantity ?? 0,
      totalPalletText: rec.totalPalletText ?? "",
      hasPendingKar: false,
      shiftSources: [],
      dateVerifiedText: rec.dateVerifiedText ?? "",
      decisionCategory: (rec.decisionCategory as ProductDecisionCategoryValue) ?? fallbackDecision.decisionCategory,
      decisionLabel: rec.decisionLabel ?? fallbackDecision.decisionLabel,
      qcCheckText: rec.qcCheckText ?? "",
      labStatus: (rec.labStatus as ProductLabStatusValue) ?? "NOT_SENT",
      labStatusText: rec.labStatusText ?? "",
      labSentDate: rec.labSentDate ? formatUtcDateMeta(rec.labSentDate).dateIso : null,
      labVendorName: rec.labVendorName ?? "",
      labResultLabel: rec.labResultLabel ?? "",
      qaApproval: rec.qaApproval,
      qaApprovedByName: rec.qaApprovedByName,
      qaApprovedAt: rec.qaApprovedAt?.toISOString() ?? null,
      remarks: rec.remarks ?? "",
      coaAttachments: mapCoaAttachments(rec),
      auditCount: rec._count.audits ?? 0,
      updatedByName: rec.updatedByName ?? null,
      updatedAt: rec.updatedAt ? rec.updatedAt.toISOString() : null,
    })
  }

  const sortOrder = filters.sort === "desc" ? -1 : 1
  allRows.sort((a, b) => {
    if (a.productionDate !== b.productionDate) {
      return a.productionDate.localeCompare(b.productionDate) * sortOrder
    }
    if (a.sku !== b.sku) return a.sku.localeCompare(b.sku)
    if (a.batchNo !== b.batchNo) return a.batchNo.localeCompare(b.batchNo)
    return a.allocationType.localeCompare(b.allocationType)
  })

  // Apply optional filters
  const qLower = (filters.q || "").trim().toLowerCase()
  const rows = allRows.filter((row) => {
    if (filters.sheet && filters.sheet !== "ALL" && row.sheetGroup !== filters.sheet) return false
    if (filters.week && row.week !== filters.week) return false
    if (filters.month && !row.productionDate.startsWith(filters.month)) return false
    if (filters.decision && filters.decision !== "ALL" && row.decisionCategory !== filters.decision) return false
    if (filters.labStatus && filters.labStatus !== "ALL" && row.labStatus !== filters.labStatus) return false
    if (filters.qaApproval && filters.qaApproval !== "ALL" && row.qaApproval !== filters.qaApproval) return false
    if (qLower) {
      const hay = [
        row.batchNo,
        row.sku,
        row.allocationType,
        row.totalPalletText,
        row.decisionLabel,
        row.dateVerifiedText,
        row.qcCheckText,
        row.labStatusText,
        row.labResultLabel,
        row.labVendorName,
        row.remarks,
        row.dateDisplay,
      ]
        .join(" ")
        .toLowerCase()
      if (!hay.includes(qLower)) return false
    }
    return true
  })

  const kpi: ProductHoldReleaseKpi = {
    totalRows: rows.length,
    holdRows: 0,
    holdBoxes: 0,
    releasedRows: 0,
    releasedBoxes: 0,
    disposedRows: 0,
    disposedBoxes: 0,
    pendingLabRows: 0,
    coaAttachedRows: 0,
  }

  for (const r of rows) {
    if (r.decisionCategory === "HOLD") {
      kpi.holdRows += 1
      kpi.holdBoxes += r.quantity
    } else if (r.decisionCategory === "RELEASE") {
      kpi.releasedRows += 1
      kpi.releasedBoxes += r.quantity
    } else if (r.decisionCategory === "DISPOSED") {
      kpi.disposedRows += 1
      kpi.disposedBoxes += r.quantity
    }
    if (r.labStatus === "SENT_TO_LAB" || r.labStatus === "PENDING_RESULT") {
      kpi.pendingLabRows += 1
    }
    if (r.coaAttachments.length > 0) {
      kpi.coaAttachedRows += 1
    }
  }

  return {
    rows,
    allRows,
    kpi,
    availableWeeks: Array.from(weekSet).sort((a, b) => b - a),
    availableMonths: Array.from(monthSet).sort((a, b) => b.localeCompare(a)),
  }
}

export interface UpsertRowInput {
  productionDate: string // YYYY-MM-DD
  sku: string
  batchNo: string
  allocationType: string
  importedQuantity?: number | null
  totalPalletText?: string
  dateVerifiedText?: string
  decisionCategory?: ProductDecisionCategoryValue
  decisionLabel?: string
  qcCheckText?: string
  labStatus?: ProductLabStatusValue
  /** Free text for LAB TEST STATUS. When given without labStatus, labStatus is inferred from it. */
  labStatusText?: string
  labSentDate?: string | null
  labVendorName?: string
  labResultLabel?: string
  qaApproval?: ProductQaApprovalValue
  remarks?: string
  source?: ProductHoldReleaseRowSource
  actorId?: string | null
  actorName: string
  note?: string
}

export async function upsertProductHoldReleaseRecord(input: UpsertRowInput) {
  const productionDate = new Date(`${input.productionDate}T00:00:00.000Z`)
  const sku = input.sku.trim().toUpperCase()
  const bottleSize = sku.startsWith("800") ? "800" : "425"
  const batchNo = input.batchNo.trim().toUpperCase()
  const allocationType = (input.allocationType || "STANDARD").trim().toUpperCase()

  const existing = await prisma.productHoldReleaseRecord.findUnique({
    where: {
      productionDate_sku_batchNo_allocationType: {
        productionDate,
        sku,
        batchNo,
        allocationType,
      },
    },
  })

  const fallback = defaultDecisionForAllocation(allocationType)
  const nextDecisionLabel =
    input.decisionLabel !== undefined
      ? input.decisionLabel.trim() || fallback.decisionLabel
      : existing?.decisionLabel ?? fallback.decisionLabel
  const nextDecisionCategory =
    input.decisionCategory !== undefined
      ? input.decisionCategory
      : input.decisionLabel !== undefined
      ? inferDecisionCategory(nextDecisionLabel)
      : ((existing?.decisionCategory as ProductDecisionCategoryValue) ?? fallback.decisionCategory)

  const nextImportedQuantity =
    input.importedQuantity !== undefined ? input.importedQuantity : existing?.importedQuantity ?? null
  const nextTotalPallet =
    input.totalPalletText !== undefined ? input.totalPalletText.trim() || null : existing?.totalPalletText ?? null
  const nextDateVerified =
    input.dateVerifiedText !== undefined ? input.dateVerifiedText.trim() || null : existing?.dateVerifiedText ?? null
  const nextQcCheck =
    input.qcCheckText !== undefined ? input.qcCheckText.trim() || null : existing?.qcCheckText ?? null
  const nextLabStatusText =
    input.labStatusText !== undefined ? input.labStatusText.trim() || null : existing?.labStatusText ?? null
  const nextLabStatus =
    input.labStatus !== undefined
      ? input.labStatus
      : input.labStatusText !== undefined
      ? inferLabStatusFromStatusText(nextLabStatusText)
      : ((existing?.labStatus as ProductLabStatusValue) ?? "NOT_SENT")
  const nextLabSentDate =
    input.labSentDate !== undefined
      ? input.labSentDate
        ? new Date(`${input.labSentDate}T00:00:00.000Z`)
        : null
      : existing?.labSentDate ?? null
  const nextLabVendorName =
    input.labVendorName !== undefined ? input.labVendorName.trim() || null : existing?.labVendorName ?? null
  const nextLabResultLabel =
    input.labResultLabel !== undefined ? input.labResultLabel.trim() || null : existing?.labResultLabel ?? null
  const nextRemarks =
    input.remarks !== undefined ? input.remarks.trim() || null : existing?.remarks ?? null
  const oldQaApproval = existing?.qaApproval ?? "PENDING"
  const nextQaApproval = input.qaApproval ?? oldQaApproval
  const qaFields =
    nextQaApproval === oldQaApproval
      ? {}
      : {
          qaApproval: nextQaApproval,
          // The sign-off belongs to a Pass or Fail. Going back to Pending clears it (the audit log keeps it).
          qaApprovedByName: nextQaApproval === "PENDING" ? null : input.actorName,
          qaApprovedAt: nextQaApproval === "PENDING" ? null : new Date(),
        }
  const nextSource = input.source ?? existing?.source ?? "DAILY_KAR"

  const auditEntries: Array<{ field: string; oldValue: string | null; newValue: string | null }> = []

  const oldDecisionLabel = existing?.decisionLabel ?? fallback.decisionLabel
  if (oldDecisionLabel !== nextDecisionLabel) {
    auditEntries.push({ field: "DECISION", oldValue: oldDecisionLabel, newValue: nextDecisionLabel })
  }
  if ((existing?.totalPalletText ?? null) !== nextTotalPallet) {
    auditEntries.push({
      field: "TOTAL_PALLET",
      oldValue: existing?.totalPalletText ?? null,
      newValue: nextTotalPallet,
    })
  }
  if ((existing?.dateVerifiedText ?? null) !== nextDateVerified) {
    auditEntries.push({
      field: "DATE_VERIFIED",
      oldValue: existing?.dateVerifiedText ?? null,
      newValue: nextDateVerified,
    })
  }
  if ((existing?.qcCheckText ?? null) !== nextQcCheck) {
    auditEntries.push({ field: "QC_CHECK", oldValue: existing?.qcCheckText ?? null, newValue: nextQcCheck })
  }
  const oldLabStatusShown = existing?.labStatusText ?? existing?.labStatus ?? "NOT_SENT"
  const nextLabStatusShown = nextLabStatusText ?? nextLabStatus
  if (oldLabStatusShown !== nextLabStatusShown) {
    auditEntries.push({ field: "LAB_STATUS", oldValue: oldLabStatusShown, newValue: nextLabStatusShown })
  }
  if ((existing?.labResultLabel ?? null) !== nextLabResultLabel) {
    auditEntries.push({
      field: "LAB_RESULT",
      oldValue: existing?.labResultLabel ?? null,
      newValue: nextLabResultLabel,
    })
  }
  if (oldQaApproval !== nextQaApproval) {
    auditEntries.push({ field: "QA_APPROVAL", oldValue: oldQaApproval, newValue: nextQaApproval })
  }
  if ((existing?.remarks ?? null) !== nextRemarks) {
    auditEntries.push({
      field: "REMARKS",
      oldValue: existing?.remarks ?? null,
      newValue: nextRemarks,
    })
  }

  const record = await prisma.$transaction(async (tx) => {
    const upserted = await tx.productHoldReleaseRecord.upsert({
      where: {
        productionDate_sku_batchNo_allocationType: {
          productionDate,
          sku,
          batchNo,
          allocationType,
        },
      },
      create: {
        productionDate,
        sku,
        bottleSize,
        batchNo,
        allocationType,
        importedQuantity: nextImportedQuantity,
        totalPalletText: nextTotalPallet,
        dateVerifiedText: nextDateVerified,
        decisionCategory: nextDecisionCategory,
        decisionLabel: nextDecisionLabel,
        qcCheckText: nextQcCheck,
        labStatus: nextLabStatus,
        labStatusText: nextLabStatusText,
        labSentDate: nextLabSentDate,
        labVendorName: nextLabVendorName,
        labResultLabel: nextLabResultLabel,
        ...qaFields,
        remarks: nextRemarks,
        source: nextSource,
        updatedById: input.actorId ?? null,
        updatedByName: input.actorName,
      },
      update: {
        importedQuantity: nextImportedQuantity,
        totalPalletText: nextTotalPallet,
        dateVerifiedText: nextDateVerified,
        decisionCategory: nextDecisionCategory,
        decisionLabel: nextDecisionLabel,
        qcCheckText: nextQcCheck,
        labStatus: nextLabStatus,
        labStatusText: nextLabStatusText,
        labSentDate: nextLabSentDate,
        labVendorName: nextLabVendorName,
        labResultLabel: nextLabResultLabel,
        ...qaFields,
        remarks: nextRemarks,
        source: nextSource,
        updatedById: input.actorId ?? null,
        updatedByName: input.actorName,
      },
    })

    if (auditEntries.length > 0) {
      await tx.productHoldReleaseAudit.createMany({
        data: auditEntries.map((entry) => ({
          recordId: upserted.id,
          field: entry.field,
          oldValue: entry.oldValue,
          newValue: entry.newValue,
          note: input.note ?? null,
          actorId: input.actorId ?? null,
          actorName: input.actorName,
        })),
      })

      await tx.auditLog.create({
        data: {
          userId: input.actorId ?? null,
          userName: input.actorName,
          action: "PRODUCT_HOLD_RELEASE_UPDATE",
          details: JSON.stringify({
            productionDate: input.productionDate,
            sku,
            batchNo,
            allocationType,
            changes: auditEntries,
          }),
        },
      })
    }

    return upserted
  })

  return record
}
