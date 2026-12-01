import { NextResponse } from "next/server"
import { getAccessInfo, hasAnyModule } from "@/lib/access"
import { prisma } from "@/lib/prisma"

export const runtime = "nodejs"

export async function GET(request: Request) {
  const access = await getAccessInfo()
  if (!access || !hasAnyModule(access, ["PRODUCT_HOLD_RELEASE"])) {
    return NextResponse.json({ error: "Access denied." }, { status: 403 })
  }

  const { searchParams } = new URL(request.url)
  const recordId = searchParams.get("recordId")

  if (!recordId) {
    return NextResponse.json({ audits: [] })
  }

  try {
    const audits = await prisma.productHoldReleaseAudit.findMany({
      where: { recordId },
      orderBy: { createdAt: "desc" },
      take: 100,
    })

    return NextResponse.json({
      audits: audits.map((a) => ({
        id: a.id,
        field: a.field,
        oldValue: a.oldValue,
        newValue: a.newValue,
        note: a.note,
        actorName: a.actorName,
        createdAt: a.createdAt.toISOString(),
      })),
    })
  } catch (error) {
    console.error("GET /api/production/product-hold-release/audit error:", error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to load audit log." },
      { status: 500 },
    )
  }
}
