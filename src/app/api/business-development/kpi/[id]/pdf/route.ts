import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import { canReadKpiReport } from "@/lib/business-development/kpi-server"
import { KPI_EVALUATOR_NAME, KPI_EVALUATOR_TITLE, kpiPurposeLabel } from "@/lib/business-development/ops-shared"
import { loadBdLogoDataUrl, pdfResponseHeaders, renderBdPdf } from "@/lib/business-development/ops-pdf"
import { BdKpiLetterPdfDocument } from "@/lib/pdf/BdKpiLetterPdfDocument"
import { formatMalaysiaDateTime, malaysiaDayKey } from "@/lib/dateTime"

export const runtime = "nodejs"

const longDate = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
const size = (b: number) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`)

/** Formal A4 evaluation letter. PENDING reports carry a watermark; DONE reports are the final record. */
export async function GET(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const access = await getAccessInfo()
  if (!access) return new NextResponse("Unauthorized", { status: 401 })
  const { id } = await props.params
  const report = await prisma.bdKpiReport.findUnique({
    where: { id },
    include: { attachments: { select: { fileName: true, fileSize: true }, orderBy: { createdAt: "asc" } } },
  })
  if (!report) return new NextResponse("Report not found", { status: 404 })
  if (!canReadKpiReport(access, report)) return new NextResponse("Forbidden", { status: 403 })

  try {
    const buffer = await renderBdPdf(BdKpiLetterPdfDocument, {
      data: {
        referenceNo: report.referenceNo,
        status: report.status,
        issuedDate: longDate(new Date(`${malaysiaDayKey(new Date())}T00:00:00Z`)),
        picName: report.picName,
        activityDate: longDate(report.activityDate),
        purposeLabel: kpiPurposeLabel(report.purpose),
        place: report.place,
        note: report.note,
        submittedAt: formatMalaysiaDateTime(report.createdAt, false),
        rating: report.rating,
        evaluatorRemarks: report.evaluatorRemarks,
        evaluatedByName: report.evaluatedByName,
        evaluatedAt: report.evaluatedAt ? formatMalaysiaDateTime(report.evaluatedAt, false) : null,
        attachments: report.attachments.map((a) => ({ fileName: a.fileName, sizeLabel: size(a.fileSize) })),
        evaluatorName: KPI_EVALUATOR_NAME,
        evaluatorTitle: KPI_EVALUATOR_TITLE,
        logoUrl: await loadBdLogoDataUrl(),
      },
    })
    const download = request.nextUrl.searchParams.get("download") === "1"
    return new NextResponse(buffer as unknown as BodyInit, {
      status: 200,
      headers: pdfResponseHeaders(`${report.referenceNo}-Evaluation-Record.pdf`, download),
    })
  } catch (error) {
    console.error("[BD KPI] Letter PDF failed:", error)
    return new NextResponse("Failed to generate the evaluation letter.", { status: 500 })
  }
}
