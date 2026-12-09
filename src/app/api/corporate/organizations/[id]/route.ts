import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import {
  canAccessCorporate,
  canManageCorporate,
  getAccessInfo,
} from "@/lib/access"
import { validateExternalHttpUrl } from "@/lib/corporate/fetchers"
import type {
  CorporateExtractionMode,
  CorporateSourceRole,
} from "@prisma/client"

export const dynamic = "force-dynamic"

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const access = await getAccessInfo()
  if (!canAccessCorporate(access)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 })
  }

  const { id } = await context.params
  const organization = await prisma.corporateOrganization.findUnique({
    where: { id },
    include: {
      sourceUrls: { orderBy: { createdAt: "asc" } },
      syncRuns: {
        orderBy: { startedAt: "desc" },
        take: 10,
        include: {
          triggeredBy: { select: { name: true } },
        },
      },
      changes: {
        orderBy: { createdAt: "desc" },
        take: 30,
      },
    },
  })

  if (!organization) {
    return NextResponse.json({ error: "Organization not found" }, { status: 404 })
  }

  return NextResponse.json({ organization })
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const access = await getAccessInfo()
  if (!canManageCorporate(access)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const { id } = await context.params

  try {
    const body = await req.json()
    const existing = await prisma.corporateOrganization.findUnique({
      where: { id },
      select: { id: true },
    })
    if (!existing) {
      return NextResponse.json({ error: "Organization not found" }, { status: 404 })
    }

    const updateData: Record<string, unknown> = {}
    if (typeof body?.name === "string" && body.name.trim()) {
      updateData.name = body.name.trim()
    }
    if (typeof body?.shortName === "string" && body.shortName.trim()) {
      updateData.shortName = body.shortName.trim()
    }
    if (typeof body?.category === "string") {
      updateData.category = body.category
    }
    if (body?.officialDomain !== undefined) {
      updateData.officialDomain =
        typeof body.officialDomain === "string"
          ? body.officialDomain.trim().replace(/^https?:\/\//i, "").replace(/\/.*$/, "") || null
          : null
    }
    if (
      typeof body?.extractionMode === "string" &&
      ["AUTO_HYBRID", "DIRECT_URL", "WEB_SEARCH", "MANUAL_ONLY"].includes(
        body.extractionMode
      )
    ) {
      updateData.extractionMode = body.extractionMode as CorporateExtractionMode
    }
    if (typeof body?.includeOnlyExecutives === "boolean") {
      updateData.includeOnlyExecutives = body.includeOnlyExecutives
    }
    if (body?.customInstructions !== undefined) {
      updateData.customInstructions =
        typeof body.customInstructions === "string"
          ? body.customInstructions.trim() || null
          : null
    }
    if (typeof body?.isActive === "boolean") {
      updateData.isActive = body.isActive
    }

    // Replace sourceUrls if provided
    if (Array.isArray(body?.sourceUrls)) {
      const validatedUrls: Array<{
        url: string
        role: CorporateSourceRole
        adapterKey: string | null
        isActive: boolean
      }> = []

      for (const item of body.sourceUrls) {
        if (!item?.url || !String(item.url).trim()) continue
        const cleanUrl = String(item.url).trim()
        validateExternalHttpUrl(cleanUrl)
        const role = (
          ["MANAGEMENT_TEAM", "STAFF_DIRECTORY", "ORG_CHART", "GENERAL"].includes(
            item.role || ""
          )
            ? item.role
            : "MANAGEMENT_TEAM"
        ) as CorporateSourceRole
        validatedUrls.push({
          url: cleanUrl,
          role,
          adapterKey: item.adapterKey ?? null,
          isActive: item.isActive !== false,
        })
      }

      await prisma.corporateSourceUrl.deleteMany({
        where: { organizationId: id },
      })
      if (validatedUrls.length > 0) {
        await prisma.corporateSourceUrl.createMany({
          data: validatedUrls.map((u) => ({
            organizationId: id,
            ...u,
          })),
        })
      }
    }

    const updated = await prisma.corporateOrganization.update({
      where: { id },
      data: updateData,
      include: {
        sourceUrls: { orderBy: { createdAt: "asc" } },
      },
    })

    return NextResponse.json({ organization: updated })
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update organization." },
      { status: 400 }
    )
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const access = await getAccessInfo()
  if (!canManageCorporate(access)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const { id } = await context.params
  await prisma.corporateOrganization.delete({ where: { id } })
  return NextResponse.json({ success: true })
}
