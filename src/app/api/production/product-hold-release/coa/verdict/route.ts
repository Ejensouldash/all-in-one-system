import { NextResponse } from "next/server"
import { getAccessInfo, hasAnyModule } from "@/lib/access"
import { prisma } from "@/lib/prisma"

export const runtime = "nodejs"

export async function PATCH(request: Request) {
  const access = await getAccessInfo()
  if (!access || !hasAnyModule(access, ["PRODUCT_HOLD_RELEASE"])) {
    return NextResponse.json({ error: "Access denied. PRODUCT_HOLD_RELEASE module is required." }, { status: 403 })
  }

  try {
    const body = await request.json()
    const sampleId = String(body?.sampleId || "").trim()
    const verdictLabel = String(body?.verdictLabel || "").trim().toUpperCase()
    const verdictNotes = body?.verdictNotes !== undefined ? String(body.verdictNotes).trim() || null : undefined

    if (!sampleId || !verdictLabel) {
      return NextResponse.json({ error: "sampleId and verdictLabel are required." }, { status: 400 })
    }

    const existingSample = await prisma.productCoaSample.findUnique({
      where: { id: sampleId },
      include: {
        document: true,
        links: {
          include: {
            record: true,
          },
        },
      },
    })

    if (!existingSample) {
      return NextResponse.json({ error: "COA sample record not found." }, { status: 404 })
    }

    const isPending = verdictLabel.startsWith("PENDING")
    const nextLabStatus = isPending ? "PENDING_RESULT" : "RESULT_RECEIVED"
    const actorId = access.userId
    const actorName = access.name || "User"

    await prisma.$transaction(async (tx) => {
      await tx.productCoaSample.update({
        where: { id: sampleId },
        data: {
          verdictLabel,
          ...(verdictNotes !== undefined ? { verdictNotes } : {}),
          confirmedById: actorId,
          confirmedByName: actorName,
          confirmedAt: new Date(),
        },
      })

      for (const link of existingSample.links) {
        const oldVerdict = link.record.labResultLabel ?? existingSample.verdictLabel

        await tx.productHoldReleaseRecord.update({
          where: { id: link.recordId },
          data: {
            labStatus: nextLabStatus,
            labResultLabel: verdictLabel,
            updatedById: actorId,
            updatedByName: actorName,
          },
        })

        await tx.productHoldReleaseAudit.create({
          data: {
            recordId: link.recordId,
            field: "COA_VERDICT_UPDATED",
            oldValue: oldVerdict,
            newValue: `${verdictLabel} (${existingSample.document.reportStage} • ${existingSample.reportNo || existingSample.document.fileName})`,
            note: verdictNotes ?? null,
            actorId,
            actorName,
          },
        })
      }

      await tx.auditLog.create({
        data: {
          userId: actorId,
          userName: actorName,
          action: "PRODUCT_COA_VERDICT_UPDATED",
          details: JSON.stringify({
            sampleId,
            batchNo: existingSample.batchNo,
            bottleSize: existingSample.bottleSize,
            oldVerdict: existingSample.verdictLabel,
            newVerdict: verdictLabel,
            updatedRowCount: existingSample.links.length,
          }),
        },
      })
    })

    return NextResponse.json({
      success: true,
      sampleId,
      verdictLabel,
      labStatus: nextLabStatus,
      updatedRowCount: existingSample.links.length,
    })
  } catch (error) {
    console.error("PATCH /api/production/product-hold-release/coa/verdict error:", error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to update QC verdict." },
      { status: 500 },
    )
  }
}
