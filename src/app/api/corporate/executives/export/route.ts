import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { canAccessCorporate, getAccessInfo } from "@/lib/access"
import { buildCorporateExecutivesWorkbook } from "@/lib/corporate/export-excel"
import { SENIORITY_ORDER, type ExecutiveSeniorityValue } from "@/lib/corporate/types"
import type { ExecutiveSeniority, ExecutiveStatus, Prisma } from "@prisma/client"

export const dynamic = "force-dynamic"

export async function GET(req: NextRequest) {
  const access = await getAccessInfo()
  if (!canAccessCorporate(access)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 })
  }

  const sp = req.nextUrl.searchParams
  const organizationId = sp.get("organizationId") || ""
  const seniority = sp.get("seniority") || ""
  const status = sp.get("status") || ""
  const search = (sp.get("search") || "").trim()

  const where: Prisma.CorporateExecutiveWhereInput = {}
  if (organizationId && organizationId !== "ALL") {
    where.organizationId = organizationId
  }
  if (
    seniority &&
    seniority !== "ALL" &&
    ["BOARD", "C_SUITE", "SENIOR_MANAGEMENT", "DIRECTOR_HEAD", "OFFICER"].includes(
      seniority
    )
  ) {
    where.seniority = seniority as ExecutiveSeniority
  }
  if (
    status &&
    status !== "ALL" &&
    ["ACTIVE", "NEEDS_VERIFICATION", "INACTIVE"].includes(status)
  ) {
    where.status = status as ExecutiveStatus
  }
  if (search) {
    where.OR = [
      { fullName: { contains: search, mode: "insensitive" } },
      { designation: { contains: search, mode: "insensitive" } },
      { division: { contains: search, mode: "insensitive" } },
      { email: { contains: search, mode: "insensitive" } },
      { organization: { shortName: { contains: search, mode: "insensitive" } } },
    ]
  }

  const records = await prisma.corporateExecutive.findMany({
    where,
    include: {
      organization: { select: { name: true, shortName: true } },
    },
  })

  const sorted = [...records].sort((a, b) => {
    const orgDiff = a.organization.shortName.localeCompare(b.organization.shortName)
    if (orgDiff !== 0) return orgDiff
    const sDiff =
      (SENIORITY_ORDER[a.seniority as ExecutiveSeniorityValue] ?? 9) -
      (SENIORITY_ORDER[b.seniority as ExecutiveSeniorityValue] ?? 9)
    if (sDiff !== 0) return sDiff
    return a.fullName.localeCompare(b.fullName)
  })

  const buffer = await buildCorporateExecutivesWorkbook(
    sorted.map((r) => ({
      organizationShortName: r.organization.shortName,
      organizationName: r.organization.name,
      salutation: r.salutation,
      fullName: r.fullName,
      designation: r.designation,
      division: r.division,
      seniority: r.seniority,
      email: r.email,
      phone: r.phone,
      officeLocation: r.officeLocation,
      status: r.status,
      sourceUrl: r.sourceUrl,
      lastSeenAt: r.lastSeenAt,
    }))
  )

  const filename = `corporate-executives-${new Date().toISOString().slice(0, 10)}.xlsx`
  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  })
}
