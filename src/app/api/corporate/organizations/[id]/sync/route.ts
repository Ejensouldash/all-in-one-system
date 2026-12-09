import { NextRequest, NextResponse } from "next/server"
import { canManageCorporate, getAccessInfo } from "@/lib/access"
import { syncCorporateOrganization } from "@/lib/corporate/sync-service"

export const dynamic = "force-dynamic"
export const maxDuration = 60

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const access = await getAccessInfo()
  if (!canManageCorporate(access)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const { id } = await context.params

  try {
    const result = await syncCorporateOrganization(id, access?.userId)
    return NextResponse.json({ result })
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to sync organization." },
      { status: 400 }
    )
  }
}
