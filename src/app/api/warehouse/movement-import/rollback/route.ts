import { NextRequest, NextResponse } from "next/server"
import { revalidatePath } from "next/cache"
import { prisma } from "@/lib/prisma"
import { getAccessInfo, hasAnyModule } from "@/lib/access"
import { rollbackWarehouseMovementImport } from "@/lib/warehouse/movement-excel-commit"

export const maxDuration = 120

export async function POST(request: NextRequest) {
  try {
    const access = await getAccessInfo()
    if (!access) {
      return NextResponse.json({ success: false, error: "Unauthorized. Please sign in." }, { status: 401 })
    }
    if (!hasAnyModule(access, ["WAREHOUSE"])) {
      return NextResponse.json(
        { success: false, error: "You do not have Warehouse module permission to rollback imports." },
        { status: 403 }
      )
    }

    const body = (await request.json()) as { batchId?: string }
    if (!body?.batchId) {
      return NextResponse.json({ success: false, error: "Missing batchId." }, { status: 400 })
    }

    const user = await prisma.user.findUnique({
      where: { id: access.userId },
      select: { name: true },
    })

    const result = await rollbackWarehouseMovementImport(
      prisma,
      body.batchId,
      access.userId,
      user?.name || "Warehouse Staff"
    )

    if (!result.success) {
      return NextResponse.json(result, { status: 400 })
    }

    revalidatePath("/forms/warehouse/overview")
    revalidatePath("/forms/warehouse/dashboard")
    revalidatePath("/forms/warehouse/distribution")
    revalidatePath("/forms/warehouse/gatepass")
    revalidatePath("/forms/warehouse/reports")
    revalidatePath("/forms/warehouse/reports/monthly")
    revalidatePath("/forms/warehouse/reports/daily")
    revalidatePath("/forms/warehouse/reports/balancing")
    revalidatePath("/forms/warehouse/import")

    return NextResponse.json(result)
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to roll back import batch."
    console.error("Warehouse movement rollback API error:", error)
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
