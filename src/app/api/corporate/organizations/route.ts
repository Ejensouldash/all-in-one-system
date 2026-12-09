import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import {
  canAccessCorporate,
  canManageCorporate,
  getAccessInfo,
} from "@/lib/access"
import { ensureDefaultCorporateOrganizations } from "@/lib/corporate/seed-organizations"
import { validateExternalHttpUrl } from "@/lib/corporate/fetchers"
import type {
  CorporateExtractionMode,
  CorporateSourceRole,
} from "@prisma/client"

export const dynamic = "force-dynamic"

function slugifyCode(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
}

export async function GET() {
  const access = await getAccessInfo()
  if (!canAccessCorporate(access)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 })
  }

  await ensureDefaultCorporateOrganizations(true)

  const organizations = await prisma.corporateOrganization.findMany({
    include: {
      sourceUrls: { orderBy: { createdAt: "asc" } },
      syncRuns: {
        orderBy: { startedAt: "desc" },
        take: 5,
        include: {
          triggeredBy: { select: { name: true, email: true } },
        },
      },
      _count: {
        select: {
          executives: { where: { status: "ACTIVE" } },
        },
      },
    },
    orderBy: [{ isActive: "desc" }, { shortName: "asc" }],
  })

  // Also include verification-needed counts per org
  const needsVerificationCounts = await prisma.corporateExecutive.groupBy({
    by: ["organizationId"],
    where: { status: "NEEDS_VERIFICATION" },
    _count: { id: true },
  })
  const verifyMap = new Map(
    needsVerificationCounts.map((r) => [r.organizationId, r._count.id])
  )

  const data = organizations.map((org) => ({
    ...org,
    activeExecutiveCount: org._count.executives,
    needsVerificationCount: verifyMap.get(org.id) ?? 0,
  }))

  return NextResponse.json({ organizations: data })
}

export async function POST(req: NextRequest) {
  const access = await getAccessInfo()
  if (!canManageCorporate(access)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  try {
    const body = await req.json()

    if (body?.action === "seedDefaults") {
      const result = await ensureDefaultCorporateOrganizations(false)
      return NextResponse.json({ success: true, ...result })
    }

    const name = typeof body?.name === "string" ? body.name.trim() : ""
    const shortName =
      typeof body?.shortName === "string" && body.shortName.trim()
        ? body.shortName.trim()
        : name

    if (!name) {
      return NextResponse.json(
        { error: "Organization name is required." },
        { status: 400 }
      )
    }

    const baseCode = slugifyCode(body?.code || shortName || name) || `org-${Date.now()}`
    let code = baseCode
    const existingCode = await prisma.corporateOrganization.findUnique({
      where: { code },
      select: { id: true },
    })
    if (existingCode) {
      code = `${baseCode}-${Math.floor(100 + Math.random() * 900)}`
    }

    const rawUrls: Array<{ url: string; role?: string; adapterKey?: string | null }> =
      Array.isArray(body?.sourceUrls) ? body.sourceUrls : []

    const validatedUrls: Array<{
      url: string
      role: CorporateSourceRole
      adapterKey: string | null
    }> = []

    for (const item of rawUrls) {
      if (!item?.url || !item.url.trim()) continue
      validateExternalHttpUrl(item.url.trim())
      const role = (
        ["MANAGEMENT_TEAM", "STAFF_DIRECTORY", "ORG_CHART", "GENERAL"].includes(
          item.role || ""
        )
          ? item.role
          : "MANAGEMENT_TEAM"
      ) as CorporateSourceRole
      validatedUrls.push({
        url: item.url.trim(),
        role,
        adapterKey: item.adapterKey ?? null,
      })
    }

    const extractionMode = (
      ["AUTO_HYBRID", "DIRECT_URL", "WEB_SEARCH", "MANUAL_ONLY"].includes(
        body?.extractionMode || ""
      )
        ? body.extractionMode
        : validatedUrls.length > 0
          ? "AUTO_HYBRID"
          : "WEB_SEARCH"
    ) as CorporateExtractionMode

    const created = await prisma.corporateOrganization.create({
      data: {
        code,
        name,
        shortName,
        category: typeof body?.category === "string" ? body.category : "GOVERNMENT_AGENCY",
        officialDomain:
          typeof body?.officialDomain === "string"
            ? body.officialDomain.trim().replace(/^https?:\/\//i, "").replace(/\/.*$/, "") || null
            : null,
        extractionMode,
        includeOnlyExecutives: body?.includeOnlyExecutives !== false,
        customInstructions:
          typeof body?.customInstructions === "string"
            ? body.customInstructions.trim() || null
            : null,
        sourceUrls: {
          create: validatedUrls,
        },
      },
      include: {
        sourceUrls: true,
      },
    })

    return NextResponse.json({ organization: created }, { status: 201 })
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create organization." },
      { status: 400 }
    )
  }
}
