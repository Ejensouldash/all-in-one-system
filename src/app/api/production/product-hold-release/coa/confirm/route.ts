import { NextResponse } from "next/server"
import type { Prisma } from "@prisma/client"
import { getAccessInfo, hasAnyModule } from "@/lib/access"
import { prisma } from "@/lib/prisma"
import { defaultDecisionForAllocation } from "@/lib/production/productHoldReleaseTypes"
import { deleteR2Object } from "@/lib/sales-ordering/r2"

export const runtime = "nodejs"

interface ConfirmTargetRow {
  productionDate: string // YYYY-MM-DD
  sku: string
  batchNo: string
  allocationType: string
}

interface ConfirmSamplePayload {
  reportNo?: string
  sampleId?: string
  sampleMarkingRaw: string
  batchNo: string
  bottleSize: string
  sampleDescription?: string
  pageRange?: string
  testResults: unknown[]
  verdictLabel: string
  verdictNotes?: string
  targetRows: ConfirmTargetRow[]
}

export async function POST(request: Request) {
  const access = await getAccessInfo()
  if (!access || !hasAnyModule(access, ["PRODUCT_HOLD_RELEASE"])) {
    return NextResponse.json({ error: "Access denied. PRODUCT_HOLD_RELEASE module is required." }, { status: 403 })
  }

  try {
    const body = await request.json()
    const tempUpload = body?.tempUpload
    const documentMeta = body?.documentMeta
    const samples: ConfirmSamplePayload[] = Array.isArray(body?.samples) ? body.samples : []

    if (!tempUpload?.r2ObjectKey || !String(tempUpload.r2ObjectKey).startsWith("product-coa/")) {
      return NextResponse.json({ error: "Invalid uploaded COA reference." }, { status: 400 })
    }

    if (samples.length === 0) {
      return NextResponse.json({ error: "At least one COA sample must be confirmed." }, { status: 400 })
    }

    // Enforce human-selected verdict on every sample being attached
    for (const s of samples) {
      if (!s.verdictLabel || !String(s.verdictLabel).trim()) {
        return NextResponse.json(
          { error: `Please select a QC Lab Verdict for sample "${s.sampleMarkingRaw || s.batchNo}".` },
          { status: 400 },
        )
      }
    }

    const actorId = access.userId
    const actorName = access.name || "User"

    const result = await prisma.$transaction(async (tx) => {
      const doc = await tx.productCoaDocument.create({
        data: {
          fileName: String(tempUpload.fileName || "coa-report.pdf"),
          r2ObjectKey: String(tempUpload.r2ObjectKey),
          mimeType: String(tempUpload.mimeType || "application/pdf"),
          fileSizeBytes: Number(tempUpload.fileSizeBytes) || 0,
          labVendorName: documentMeta?.labVendorName ? String(documentMeta.labVendorName).trim() : null,
          labAddress: documentMeta?.labAddress ? String(documentMeta.labAddress).trim() : null,
          labContact: documentMeta?.labContact ? String(documentMeta.labContact).trim() : null,
          labJobNo: documentMeta?.labJobNo ? String(documentMeta.labJobNo).trim() : null,
          reportStage: documentMeta?.reportStage ? String(documentMeta.reportStage).toUpperCase() : "UNKNOWN",
          reportedDate: documentMeta?.reportedDate ? String(documentMeta.reportedDate).trim() : null,
          sampleReceivedDate: documentMeta?.sampleReceivedDate ? String(documentMeta.sampleReceivedDate).trim() : null,
          testingPeriod: documentMeta?.testingPeriod ? String(documentMeta.testingPeriod).trim() : null,
          sampleCondition: documentMeta?.sampleCondition ? String(documentMeta.sampleCondition).trim() : null,
          aiModel: body?.aiModel ? String(body.aiModel) : null,
          aiConfidence: typeof documentMeta?.confidence === "number" ? documentMeta.confidence : null,
          aiWarnings: Array.isArray(documentMeta?.warnings) ? documentMeta.warnings : [],
          rawAiJson: body?.rawAiJson ?? null,
          uploadedById: actorId,
          uploadedByName: actorName,
        },
      })

      let linkedCount = 0

      for (const s of samples) {
        const verdictLabel = String(s.verdictLabel).trim().toUpperCase()
        const isPendingVerdict = verdictLabel.startsWith("PENDING")
        const targetLabStatus = isPendingVerdict ? "PENDING_RESULT" : "RESULT_RECEIVED"
        const sampleRecord = await tx.productCoaSample.create({
          data: {
            documentId: doc.id,
            reportNo: s.reportNo ? String(s.reportNo).trim() : null,
            sampleId: s.sampleId ? String(s.sampleId).trim() : null,
            sampleMarkingRaw: String(s.sampleMarkingRaw || s.batchNo).trim(),
            batchNo: String(s.batchNo || "").trim().toUpperCase(),
            bottleSize: String(s.bottleSize || "UNKNOWN").trim().toUpperCase(),
            sampleDescription: s.sampleDescription ? String(s.sampleDescription).trim() : null,
            pageRange: s.pageRange ? String(s.pageRange).trim() : null,
            testResults: (Array.isArray(s.testResults) ? s.testResults : []) as Prisma.InputJsonValue,
            verdictLabel,
            verdictNotes: s.verdictNotes ? String(s.verdictNotes).trim() : null,
            confirmedById: actorId,
            confirmedByName: actorName,
          },
        })

        const targetRows = Array.isArray(s.targetRows) ? s.targetRows : []
        for (const target of targetRows) {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(target.productionDate) || !target.sku || !target.batchNo) continue

          const productionDate = new Date(`${target.productionDate}T00:00:00.000Z`)
          const sku = target.sku.trim().toUpperCase()
          const bottleSize = sku.startsWith("800") ? "800" : "425"
          const batchNo = target.batchNo.trim().toUpperCase()
          const allocationType = (target.allocationType || "STANDARD").trim().toUpperCase()
          const fallbackDecision = defaultDecisionForAllocation(allocationType)

          const existing = await tx.productHoldReleaseRecord.findUnique({
            where: {
              productionDate_sku_batchNo_allocationType: {
                productionDate,
                sku,
                batchNo,
                allocationType,
              },
            },
          })

          const record = await tx.productHoldReleaseRecord.upsert({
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
              decisionCategory: fallbackDecision.decisionCategory,
              decisionLabel: fallbackDecision.decisionLabel,
              labStatus: targetLabStatus,
              labVendorName: doc.labVendorName,
              labResultLabel: verdictLabel,
              updatedById: actorId,
              updatedByName: actorName,
            },
            update: {
              labStatus: targetLabStatus,
              labVendorName: doc.labVendorName || existing?.labVendorName || null,
              labResultLabel: verdictLabel,
              updatedById: actorId,
              updatedByName: actorName,
            },
          })

          await tx.productHoldReleaseCoaLink.upsert({
            where: {
              recordId_sampleId: {
                recordId: record.id,
                sampleId: sampleRecord.id,
              },
            },
            create: {
              recordId: record.id,
              sampleId: sampleRecord.id,
            },
            update: {},
          })

          await tx.productHoldReleaseAudit.create({
            data: {
              recordId: record.id,
              field: "COA_ATTACHED",
              oldValue: existing?.labResultLabel ?? null,
              newValue: `${verdictLabel} (${doc.reportStage} • ${sampleRecord.reportNo || doc.fileName})`,
              note: s.verdictNotes ? String(s.verdictNotes).trim() : null,
              actorId,
              actorName,
            },
          })

          linkedCount += 1
        }
      }

      await tx.auditLog.create({
        data: {
          userId: actorId,
          userName: actorName,
          action: "PRODUCT_COA_UPLOADED",
          details: JSON.stringify({
            documentId: doc.id,
            fileName: doc.fileName,
            labVendorName: doc.labVendorName,
            labJobNo: doc.labJobNo,
            reportStage: doc.reportStage,
            sampleCount: samples.length,
            linkedRowCount: linkedCount,
          }),
        },
      })

      return { documentId: doc.id, sampleCount: samples.length, linkedCount }
    })

    return NextResponse.json({ success: true, ...result })
  } catch (error) {
    console.error("POST /api/production/product-hold-release/coa/confirm error:", error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to save confirmed COA." },
      { status: 500 },
    )
  }
}

export async function DELETE(request: Request) {
  const access = await getAccessInfo()
  if (!access || !hasAnyModule(access, ["PRODUCT_HOLD_RELEASE"])) {
    return NextResponse.json({ error: "Access denied." }, { status: 403 })
  }

  try {
    const { searchParams } = new URL(request.url)
    const r2ObjectKey = searchParams.get("key") || ""
    if (!r2ObjectKey.startsWith("product-coa/")) {
      return NextResponse.json({ error: "Invalid object key." }, { status: 400 })
    }

    // Only delete if not yet saved to ProductCoaDocument
    const existing = await prisma.productCoaDocument.findUnique({ where: { r2ObjectKey } })
    if (!existing) {
      await deleteR2Object(r2ObjectKey).catch(() => {})
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to clean up temporary file." },
      { status: 500 },
    )
  }
}
