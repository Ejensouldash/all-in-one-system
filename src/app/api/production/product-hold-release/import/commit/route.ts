import { NextResponse } from "next/server"
import { getAccessInfo, hasAnyModule } from "@/lib/access"
import { prisma } from "@/lib/prisma"
import {
  defaultDecisionForAllocation,
  inferDecisionCategory,
  inferLabStatusFromResult,
  PRODUCT_LAB_STATUS_EDIT_MODULE,
  type ExcelImportCommitResponse,
  type ExcelImportCommitRowInput,
  type ExcelImportMode,
  type ProductDecisionCategoryValue,
  type ProductLabStatusValue,
} from "@/lib/production/productHoldReleaseTypes"

export const runtime = "nodejs"
export const maxDuration = 60

const VALID_DECISIONS = new Set<ProductDecisionCategoryValue>(["HOLD", "RELEASE", "DISPOSED", "INTERNAL"])
const VALID_LAB_STATUSES = new Set<ProductLabStatusValue>([
  "NOT_SENT",
  "SENT_TO_LAB",
  "PENDING_RESULT",
  "RESULT_RECEIVED",
])

export async function POST(request: Request) {
  const access = await getAccessInfo()
  if (!access || !hasAnyModule(access, ["PRODUCT_HOLD_RELEASE"])) {
    return NextResponse.json(
      { error: "Access denied. PRODUCT_HOLD_RELEASE module is required." },
      { status: 403 },
    )
  }

  try {
    const body = await request.json()
    const mode: ExcelImportMode = body?.mode === "OVERWRITE" ? "OVERWRITE" : "SMART_MERGE"
    const fileNames: string[] = Array.isArray(body?.fileNames)
      ? body.fileNames.map((n: unknown) => String(n)).filter(Boolean)
      : []
    const rows: ExcelImportCommitRowInput[] = Array.isArray(body?.rows) ? body.rows : []

    if (rows.length === 0) {
      return NextResponse.json(
        { error: "No rows selected for import." },
        { status: 400 },
      )
    }

    const canEditLabStatus = hasAnyModule(access, [PRODUCT_LAB_STATUS_EDIT_MODULE])
    const actorId = access.userId
    const actorName = access.name || "User"
    const auditNote = `Excel import (${mode === "OVERWRITE" ? "Overwrite" : "Smart Merge"})${
      fileNames.length > 0 ? `: ${fileNames.join(", ")}` : ""
    }`

    let createdCount = 0
    let updatedCount = 0
    let unchangedCount = 0

    // Load all existing records once to avoid N+1 reads before batched upsert
    const existingRecords = await prisma.productHoldReleaseRecord.findMany({
      include: {
        _count: { select: { coaLinks: true } },
      },
    })
    const existingMap = new Map<string, (typeof existingRecords)[number]>()
    for (const rec of existingRecords) {
      const y = rec.productionDate.getUTCFullYear()
      const m = String(rec.productionDate.getUTCMonth() + 1).padStart(2, "0")
      const d = String(rec.productionDate.getUTCDate()).padStart(2, "0")
      const k = `${y}-${m}-${d}|${rec.sku.toUpperCase()}|${rec.batchNo.toUpperCase()}|${rec.allocationType.toUpperCase()}`
      existingMap.set(k, rec)
    }

    // Process in chunks of 20 inside transactions with generous timeout & batched audit writes
    const CHUNK_SIZE = 20
    for (let start = 0; start < rows.length; start += CHUNK_SIZE) {
      const chunk = rows.slice(start, start + CHUNK_SIZE)

      await prisma.$transaction(
        async (tx) => {
          const chunkAuditRows: Array<{
            recordId: string
            field: string
            oldValue: string | null
            newValue: string | null
            note: string
            actorId: string | null
            actorName: string
          }> = []

          for (const item of chunk) {
          const productionDateStr = String(item.productionDate || "").trim()
          const sku = String(item.sku || "").trim().toUpperCase()
          const batchNo = String(item.batchNo || "").trim().toUpperCase()
          const allocationType = String(item.allocationType || "STANDARD").trim().toUpperCase()

          if (!/^\d{4}-\d{2}-\d{2}$/.test(productionDateStr) || !sku || !batchNo) {
            continue
          }

          const bottleSize = sku.startsWith("800") ? "800" : "425"
          const productionDate = new Date(`${productionDateStr}T00:00:00.000Z`)
          const mapKey = `${productionDateStr}|${sku}|${batchNo}|${allocationType}`
          const existing = existingMap.get(mapKey) ?? null
          const hasCoa = (existing?._count.coaLinks ?? 0) > 0
          const fallback = defaultDecisionForAllocation(allocationType)

          const inQty = Number.isFinite(Number(item.quantity)) ? Math.max(0, Math.round(Number(item.quantity))) : 0
          const inPallet = String(item.totalPalletText ?? "").trim()
          const inDateVerified = String(item.dateVerifiedText ?? "").trim()
          const inDecisionLabel = String(item.decisionLabel ?? "").trim().toUpperCase()
          const inDecisionCat: ProductDecisionCategoryValue = VALID_DECISIONS.has(item.decisionCategory)
            ? item.decisionCategory
            : inferDecisionCategory(inDecisionLabel)
          const inQcCheck = String(item.qcCheckText ?? "").trim()
          const inLabResult = String(item.labResultLabel ?? "").trim().toUpperCase()
          const inLabStatus: ProductLabStatusValue = VALID_LAB_STATUSES.has(item.labStatus)
            ? item.labStatus
            : inferLabStatusFromResult(inLabResult)
          // Only a workbook with a LAB TEST STATUS column carries text; blank keeps what the app has.
          const inLabStatusText = canEditLabStatus ? String(item.labStatusText ?? "").trim() : ""
          const nextLabStatusText = inLabStatusText || existing?.labStatusText || null
          const inRemarks = String(item.remarks ?? "").trim()
          const inSource = item.source === "EXCEL_IMPORT" ? "EXCEL_IMPORT" : "DAILY_KAR"

          // Compute final merged values according to mode while protecting attached COA PDFs
          const nextSource = existing?.source === "DAILY_KAR" ? "DAILY_KAR" : inSource
          const nextImportedQuantity =
            nextSource === "EXCEL_IMPORT"
              ? mode === "OVERWRITE" || !existing || inQty > 0
                ? inQty
                : existing.importedQuantity
              : existing?.importedQuantity ?? null

          const nextTotalPallet =
            mode === "OVERWRITE"
              ? inPallet || null
              : inPallet || existing?.totalPalletText || null

          const nextDateVerified =
            mode === "OVERWRITE"
              ? inDateVerified || null
              : inDateVerified || existing?.dateVerifiedText || null

          let nextDecisionLabel: string
          let nextDecisionCategory: ProductDecisionCategoryValue
          if (!existing) {
            nextDecisionLabel = inDecisionLabel || fallback.decisionLabel
            nextDecisionCategory = inDecisionLabel ? inDecisionCat : fallback.decisionCategory
          } else if (mode === "OVERWRITE") {
            nextDecisionLabel = inDecisionLabel || fallback.decisionLabel
            nextDecisionCategory = inDecisionLabel ? inDecisionCat : fallback.decisionCategory
          } else {
            // SMART_MERGE: only replace existing decision when incoming is non-empty and meaningful
            const incomingIsDefaultHold =
              inDecisionLabel === fallback.decisionLabel && inDecisionCat === "HOLD"
            if (inDecisionLabel && (!incomingIsDefaultHold || existing.decisionCategory === "HOLD")) {
              nextDecisionLabel = inDecisionLabel
              nextDecisionCategory = inDecisionCat
            } else {
              nextDecisionLabel = existing.decisionLabel
              nextDecisionCategory = existing.decisionCategory as ProductDecisionCategoryValue
            }
          }

          const nextQcCheck =
            mode === "OVERWRITE"
              ? inQcCheck || null
              : inQcCheck || existing?.qcCheckText || null

          let nextLabStatus: ProductLabStatusValue
          let nextLabResult: string | null
          if (hasCoa) {
            // Always preserve COA-linked lab verdict/status unless incoming explicitly provides a non-empty value in OVERWRITE
            nextLabStatus =
              mode === "OVERWRITE" && inLabStatus !== "NOT_SENT"
                ? inLabStatus
                : ((existing?.labStatus as ProductLabStatusValue) ?? "RESULT_RECEIVED")
            nextLabResult =
              mode === "OVERWRITE" && inLabResult
                ? inLabResult
                : existing?.labResultLabel ?? null
          } else if (mode === "OVERWRITE") {
            nextLabStatus = inLabStatus
            nextLabResult = inLabResult || null
          } else {
            nextLabStatus =
              inLabStatus !== "NOT_SENT"
                ? inLabStatus
                : ((existing?.labStatus as ProductLabStatusValue) ?? "NOT_SENT")
            nextLabResult = inLabResult || existing?.labResultLabel || null
          }

          const nextRemarks =
            mode === "OVERWRITE"
              ? inRemarks || null
              : inRemarks || existing?.remarks || null

          // Compute audit entries
          const auditEntries: Array<{ field: string; oldValue: string | null; newValue: string | null }> = []
          const oldDecisionLabel = existing?.decisionLabel ?? fallback.decisionLabel
          if (!existing || oldDecisionLabel !== nextDecisionLabel) {
            auditEntries.push({
              field: "DECISION",
              oldValue: existing ? oldDecisionLabel : null,
              newValue: nextDecisionLabel,
            })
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
            auditEntries.push({
              field: "QC_CHECK",
              oldValue: existing?.qcCheckText ?? null,
              newValue: nextQcCheck,
            })
          }
          const oldLabStatusShown = existing?.labStatusText ?? existing?.labStatus ?? "NOT_SENT"
          const nextLabStatusShown = nextLabStatusText ?? nextLabStatus
          if (oldLabStatusShown !== nextLabStatusShown || (existing?.labStatus ?? "NOT_SENT") !== nextLabStatus) {
            auditEntries.push({
              field: "LAB_STATUS",
              oldValue: oldLabStatusShown,
              newValue: nextLabStatusShown,
            })
          }
          if ((existing?.labResultLabel ?? null) !== nextLabResult) {
            auditEntries.push({
              field: "LAB_RESULT",
              oldValue: existing?.labResultLabel ?? null,
              newValue: nextLabResult,
            })
          }
          if ((existing?.remarks ?? null) !== nextRemarks) {
            auditEntries.push({
              field: "REMARKS",
              oldValue: existing?.remarks ?? null,
              newValue: nextRemarks,
            })
          }
          if (existing && nextSource === "EXCEL_IMPORT" && (existing.importedQuantity ?? null) !== nextImportedQuantity) {
            auditEntries.push({
              field: "QUANTITY",
              oldValue: existing.importedQuantity !== null ? String(existing.importedQuantity) : null,
              newValue: nextImportedQuantity !== null ? String(nextImportedQuantity) : null,
            })
          }

          if (existing && auditEntries.length === 0) {
            unchangedCount++
            continue
          }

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
              labResultLabel: nextLabResult,
              remarks: nextRemarks,
              source: nextSource,
              updatedById: actorId,
              updatedByName: actorName,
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
              labResultLabel: nextLabResult,
              remarks: nextRemarks,
              source: nextSource,
              updatedById: actorId,
              updatedByName: actorName,
            },
          })

          for (const entry of auditEntries) {
            chunkAuditRows.push({
              recordId: upserted.id,
              field: entry.field,
              oldValue: entry.oldValue,
              newValue: entry.newValue,
              note: auditNote,
              actorId,
              actorName,
            })
          }

          if (existing) {
            updatedCount++
          } else {
            createdCount++
          }

          existingMap.set(mapKey, { ...upserted, _count: { coaLinks: existing?._count.coaLinks ?? 0 } })
        }

        if (chunkAuditRows.length > 0) {
          await tx.productHoldReleaseAudit.createMany({ data: chunkAuditRows })
        }
      },
      { timeout: 25000, maxWait: 10000 },
    )
    }

    await prisma.auditLog.create({
      data: {
        userId: actorId,
        userName: actorName,
        action: "POSITIVE_RELEASE_EXCEL_IMPORT",
        details: JSON.stringify({
          mode,
          fileNames,
          createdCount,
          updatedCount,
          unchangedCount,
          totalProcessed: rows.length,
        }),
      },
    })

    const response: ExcelImportCommitResponse = {
      success: true,
      createdCount,
      updatedCount,
      unchangedCount,
      totalProcessed: rows.length,
    }

    return NextResponse.json(response)
  } catch (error) {
    console.error("POST /api/production/product-hold-release/import/commit error:", error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to import Excel records." },
      { status: 500 },
    )
  }
}
