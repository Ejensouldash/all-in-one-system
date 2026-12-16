import { NextRequest, NextResponse } from "next/server"
import { revalidatePath } from "next/cache"
import { prisma } from "@/lib/prisma"
import { getAccessInfo, hasAnyModule } from "@/lib/access"
import { commitWarehouseMovementImport } from "@/lib/warehouse/movement-excel-commit"
import type { CommitWarehouseMovementPayload } from "@/lib/warehouse/movement-excel-types"

export const maxDuration = 120

export async function POST(request: NextRequest) {
  try {
    const access = await getAccessInfo()
    if (!access) {
      return NextResponse.json({ success: false, error: "Unauthorized. Please sign in." }, { status: 401 })
    }
    if (!hasAnyModule(access, ["WAREHOUSE"])) {
      return NextResponse.json(
        { success: false, error: "You do not have Warehouse module permission to commit imports." },
        { status: 403 }
      )
    }

    const body = (await request.json()) as CommitWarehouseMovementPayload
    if (!body || !body.fileName || !body.fileHash || !Array.isArray(body.inRows) || !Array.isArray(body.outRows)) {
      return NextResponse.json(
        { success: false, error: "Invalid import payload. Please re-upload and analyze the Excel file." },
        { status: 400 }
      )
    }

    const user = await prisma.user.findUnique({
      where: { id: access.userId },
      select: { id: true, name: true },
    })

    const result = await commitWarehouseMovementImport(
      prisma,
      body,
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
    const message = error instanceof Error ? error.message : "Failed to import warehouse movements."
    console.error("Warehouse movement confirm API error:", error)
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
