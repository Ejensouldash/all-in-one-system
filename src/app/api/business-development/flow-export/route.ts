import { NextRequest, NextResponse } from "next/server"
import { getAccessInfo } from "@/lib/access"
import { canViewBdDashboard } from "@/lib/business-development/access"
import { getOperationalFlow } from "@/lib/business-development/master-list-server"
import { ENGLISH_MONTH_NAMES } from "@/lib/business-development/ops-shared"
import { csvResponse, loadBdLogoDataUrl, pdfResponseHeaders, renderBdPdf, toCsv } from "@/lib/business-development/ops-pdf"
import { BdOperationalFlowPdfDocument } from "@/lib/pdf/BdOperationalFlowPdfDocument"
import { formatMalaysiaDateTime } from "@/lib/dateTime"

export const runtime = "nodejs"

/** Monthly BD x SOD x LNW report for one year, as CSV or PDF. */
export async function GET(request: NextRequest) {
  const access = await getAccessInfo()
  if (!canViewBdDashboard(access)) return new NextResponse("Unauthorized", { status: 401 })

  const year = Number(request.nextUrl.searchParams.get("year")) || new Date().getFullYear()
  const format = request.nextUrl.searchParams.get("format") === "pdf" ? "pdf" : "csv"
  const flow = await getOperationalFlow(year)
  const months = flow.months.map((m) => ({ label: `${ENGLISH_MONTH_NAMES[m.month - 1]} ${year}`, ...m }))

  if (format === "csv") {
    const csv = toCsv([
      ["Month", "Total PO (BD)", "Total SO (SOD)", "Total DO (LNW)", "Pending PO (No DO)"],
      ...months.map((m) => [m.label, m.po, m.so, m.do, m.pending]),
      ["YTD Total", flow.totals.po, flow.totals.so, flow.totals.do, flow.totals.pending],
    ])
    return csvResponse(csv, `BD-SOD-LNW-Monthly-Report-${year}.csv`)
  }

  try {
    const buffer = await renderBdPdf(BdOperationalFlowPdfDocument, {
      data: {
        year,
        generatedAt: formatMalaysiaDateTime(new Date()),
        generatedBy: access?.name || "Unknown User",
        sourceFile: flow.importInfo?.fileName ?? null,
        months,
        totals: flow.totals,
        logoUrl: await loadBdLogoDataUrl(),
      },
    })
    return new NextResponse(buffer as unknown as BodyInit, {
      status: 200,
      headers: pdfResponseHeaders(`BD-SOD-LNW-Monthly-Report-${year}.pdf`, false),
    })
  } catch (error) {
    console.error("[BD Flow Export] PDF failed:", error)
    return new NextResponse("Failed to generate the monthly report PDF.", { status: 500 })
  }
}
