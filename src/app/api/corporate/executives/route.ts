import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import {
  canAccessCorporate,
  canManageCorporate,
  getAccessInfo,
} from "@/lib/access"
import {
  classifySeniority,
  cleanEmail,
  cleanPhone,
  splitSalutationAndName,
} from "@/lib/corporate/normalizer"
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
      { salutation: { contains: search, mode: "insensitive" } },
      { designation: { contains: search, mode: "insensitive" } },
      { division: { contains: search, mode: "insensitive" } },
      { email: { contains: search, mode: "insensitive" } },
      { phone: { contains: search, mode: "insensitive" } },
      { organization: { name: { contains: search, mode: "insensitive" } } },
      { organization: { shortName: { contains: search, mode: "insensitive" } } },
    ]
  }

  const [executives, recentChanges] = await Promise.all([
    prisma.corporateExecutive.findMany({
      where,
      include: {
        organization: {
          select: {
            id: true,
            code: true,
            name: true,
            shortName: true,
            category: true,
          },
        },
      },
      orderBy: [{ organization: { shortName: "asc" } }, { fullName: "asc" }],
    }),
    prisma.corporateExecutiveChange.findMany({
      orderBy: { createdAt: "desc" },
      take: 25,
      include: {
        organization: { select: { shortName: true } },
      },
    }),
  ])

  // Sort by organization shortName, then seniority tier, then fullName
  const sorted = [...executives].sort((a, b) => {
    const orgDiff = a.organization.shortName.localeCompare(b.organization.shortName)
    if (orgDiff !== 0) return orgDiff
    const sDiff =
      (SENIORITY_ORDER[a.seniority as ExecutiveSeniorityValue] ?? 9) -
      (SENIORITY_ORDER[b.seniority as ExecutiveSeniorityValue] ?? 9)
    if (sDiff !== 0) return sDiff
    return a.fullName.localeCompare(b.fullName)
  })

  return NextResponse.json({
    executives: sorted,
    recentChanges,
  })
}

export async function POST(req: NextRequest) {
  const access = await getAccessInfo()
  if (!canManageCorporate(access)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  try {
    const body = await req.json()
    const organizationId =
      typeof body?.organizationId === "string" ? body.organizationId.trim() : ""
    const rawName = typeof body?.fullName === "string" ? body.fullName.trim() : ""
    const designation =
      typeof body?.designation === "string" ? body.designation.trim() : ""

    if (!organizationId || !rawName || !designation) {
      return NextResponse.json(
        { error: "Organization, full name, and designation are required." },
        { status: 400 }
      )
    }

    const { salutation, fullName, normalizedName } = splitSalutationAndName(
      rawName,
      typeof body?.salutation === "string" ? body.salutation : null
    )

    const seniority = classifySeniority(
      designation,
      typeof body?.seniority === "string"
        ? (body.seniority as ExecutiveSeniorityValue)
        : null
    )

    const created = await prisma.corporateExecutive.upsert({
      where: {
        organizationId_normalizedName: {
          organizationId,
          normalizedName,
        },
      },
      update: {
        salutation,
        fullName,
        designation,
        division: typeof body?.division === "string" ? body.division.trim() || null : null,
        seniority,
        email: cleanEmail(body?.email),
        phone: cleanPhone(body?.phone),
        officeLocation:
          typeof body?.officeLocation === "string"
            ? body.officeLocation.trim() || null
            : null,
        sourceUrl:
          typeof body?.sourceUrl === "string" ? body.sourceUrl.trim() || null : null,
        notes: typeof body?.notes === "string" ? body.notes.trim() || null : null,
        status: "ACTIVE",
        manuallyEdited: true,
        lastSeenAt: new Date(),
      },
      create: {
        organizationId,
        salutation,
        fullName,
        normalizedName,
        designation,
        division: typeof body?.division === "string" ? body.division.trim() || null : null,
        seniority,
        email: cleanEmail(body?.email),
        phone: cleanPhone(body?.phone),
        officeLocation:
          typeof body?.officeLocation === "string"
            ? body.officeLocation.trim() || null
            : null,
        sourceUrl:
          typeof body?.sourceUrl === "string" ? body.sourceUrl.trim() || null : null,
        notes: typeof body?.notes === "string" ? body.notes.trim() || null : null,
        confidence: "HIGH",
        status: "ACTIVE",
        manuallyEdited: true,
      },
      include: {
        organization: {
          select: { id: true, code: true, name: true, shortName: true, category: true },
        },
      },
    })

    return NextResponse.json({ executive: created }, { status: 201 })
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save executive." },
      { status: 400 }
    )
  }
}
