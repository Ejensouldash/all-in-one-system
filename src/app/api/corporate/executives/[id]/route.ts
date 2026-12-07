import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { canManageCorporate, getAccessInfo } from "@/lib/access"
import {
  classifySeniority,
  cleanEmail,
  cleanPhone,
  splitSalutationAndName,
} from "@/lib/corporate/normalizer"
import type { ExecutiveSeniority, ExecutiveStatus } from "@prisma/client"

export const dynamic = "force-dynamic"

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
    const existing = await prisma.corporateExecutive.findUnique({ where: { id } })
    if (!existing) {
      return NextResponse.json({ error: "Executive not found" }, { status: 404 })
    }

    const updateData: Record<string, unknown> = {}

    if (typeof body?.fullName === "string" && body.fullName.trim()) {
      const parsed = splitSalutationAndName(
        body.fullName,
        body.salutation !== undefined ? body.salutation : existing.salutation
      )
      updateData.salutation = parsed.salutation
      updateData.fullName = parsed.fullName
      updateData.normalizedName = parsed.normalizedName
    } else if (body?.salutation !== undefined) {
      updateData.salutation =
        typeof body.salutation === "string" ? body.salutation.trim() || null : null
    }

    if (typeof body?.designation === "string" && body.designation.trim()) {
      updateData.designation = body.designation.trim()
      if (!body.seniority) {
        updateData.seniority = classifySeniority(body.designation.trim())
      }
    }
    if (
      typeof body?.seniority === "string" &&
      ["BOARD", "C_SUITE", "SENIOR_MANAGEMENT", "DIRECTOR_HEAD", "OFFICER"].includes(
        body.seniority
      )
    ) {
      updateData.seniority = body.seniority as ExecutiveSeniority
    }
    if (body?.division !== undefined) {
      updateData.division =
        typeof body.division === "string" ? body.division.trim() || null : null
    }
    if (body?.email !== undefined) {
      updateData.email = body.email ? cleanEmail(String(body.email)) : null
    }
    if (body?.phone !== undefined) {
      updateData.phone = body.phone ? cleanPhone(String(body.phone)) : null
    }
    if (body?.officeLocation !== undefined) {
      updateData.officeLocation =
        typeof body.officeLocation === "string"
          ? body.officeLocation.trim() || null
          : null
    }
    if (body?.notes !== undefined) {
      updateData.notes =
        typeof body.notes === "string" ? body.notes.trim() || null : null
    }
    if (
      typeof body?.status === "string" &&
      ["ACTIVE", "NEEDS_VERIFICATION", "INACTIVE"].includes(body.status)
    ) {
      updateData.status = body.status as ExecutiveStatus
    }

    if (typeof body?.manuallyEdited === "boolean") {
      updateData.manuallyEdited = body.manuallyEdited
    } else if (
      body?.fullName !== undefined ||
      body?.designation !== undefined ||
      body?.email !== undefined ||
      body?.phone !== undefined ||
      body?.division !== undefined
    ) {
      updateData.manuallyEdited = true
    }

    const updated = await prisma.corporateExecutive.update({
      where: { id },
      data: updateData,
      include: {
        organization: {
          select: { id: true, code: true, name: true, shortName: true, category: true },
        },
      },
    })

    return NextResponse.json({ executive: updated })
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update executive." },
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
  await prisma.corporateExecutive.delete({ where: { id } })
  return NextResponse.json({ success: true })
}
