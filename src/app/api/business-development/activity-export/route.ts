import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import { canViewBdDashboard, canAccessBdExpedite, canAccessBdKpi } from "@/lib/business-development/access"
import { csvResponse, toCsv } from "@/lib/business-development/ops-pdf"
import { formatMalaysiaDateTime, malaysiaDayStart } from "@/lib/dateTime"

export const runtime = "nodejs"

/** Audit trail (Master List imports, PO uploads, expedite and KPI actions) for one month, as CSV. */
export async function GET(request: NextRequest) {
  const access = await getAccessInfo()
  if (!access || !(canViewBdDashboard(access) || canAccessBdExpedite(access) || canAccessBdKpi(access))) {
    return new NextResponse("Unauthorized", { status: 401 })
  }

  const month = request.nextUrl.searchParams.get("month") || ""
  if (!/^\d{4}-\d{2}$/.test(month)) return new NextResponse("month must be yyyy-mm", { status: 400 })
  const moduleFilter = request.nextUrl.searchParams.get("module")
  const [y, m] = month.split("-").map(Number)
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`

  const rows = await prisma.bdActivityLog.findMany({
    where: {
      createdAt: { gte: malaysiaDayStart(`${month}-01`), lt: malaysiaDayStart(`${next}-01`) },
      ...(moduleFilter ? { module: moduleFilter } : {}),
    },
    orderBy: { createdAt: "asc" },
    take: 20_000,
  })

  const csv = toCsv([
    ["Timestamp (MYT)", "Module", "Action", "Reference", "Actor", "Role", "Previous Value", "New Value", "Details"],
    ...rows.map((r) => [
      formatMalaysiaDateTime(r.createdAt),
      r.module,
      r.action,
      r.referenceNo,
      r.actorName,
      r.actorRole,
      r.previousValue,
      r.newValue,
      r.details,
    ]),
  ])
  return csvResponse(csv, `BD-Audit-Log-${month}${moduleFilter ? `-${moduleFilter}` : ""}.csv`)
}
