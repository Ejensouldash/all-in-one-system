import { NextRequest, NextResponse } from "next/server"
import { createHash } from "node:crypto"
import { prisma } from "@/lib/prisma"
import { getAccessInfo, hasAnyModule } from "@/lib/access"
import { parseWarehouseMovementWorkbook } from "@/lib/warehouse/movement-excel-parser"
import { resolveBatchAvailableBottles } from "@/lib/warehouse/stock-ledger-service"

export const maxDuration = 60

export async function POST(request: NextRequest) {
  try {
    const access = await getAccessInfo()
    if (!access) {
      return NextResponse.json({ success: false, error: "Unauthorized. Please sign in." }, { status: 401 })
    }
    if (!hasAnyModule(access, ["WAREHOUSE"])) {
      return NextResponse.json(
        { success: false, error: "You do not have Warehouse module permission to import movements." },
        { status: 403 }
      )
    }

    const formData = await request.formData()
    const file = formData.get("file") as File | null
    const skipAI = formData.get("skipAI") === "true"

    if (!file) {
      return NextResponse.json({ success: false, error: "Please select an Excel (.xlsx / .xls) file to upload." }, { status: 400 })
    }

    const fileName = file.name || "warehouse-movement.xlsx"
    if (!/\.(xlsx|xls|csv)$/i.test(fileName)) {
      return NextResponse.json(
        { success: false, error: "Unsupported file format. Please upload an .xlsx, .xls, or .csv workbook." },
        { status: 400 }
      )
    }

    const buffer = Buffer.from(await file.arrayBuffer())
    if (buffer.length === 0) {
      return NextResponse.json({ success: false, error: "The uploaded file is empty." }, { status: 400 })
    }

    const fileHash = createHash("sha256").update(buffer).digest("hex")

    const [inventoryRows, existingBatch] = await Promise.all([
      prisma.inventoryBatch.findMany({
        select: {
          sku: true,
          batchNumber: true,
          availableBalance: true,
          availableBottles: true,
          totalBottlesIn: true,
          totalBottlesOut: true,
        },
      }),
      prisma.warehouseMovementImportBatch.findFirst({
        where: { fileHash, status: "COMPLETED" },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          fileName: true,
          createdAt: true,
          doCreatedCount: true,
          inRowsCount: true,
        },
      }),
    ])

    const existingBottlesBalances = new Map<string, number>()
    for (const inv of inventoryRows) {
      existingBottlesBalances.set(
        `${inv.sku}|${inv.batchNumber}`,
        resolveBatchAvailableBottles(inv)
      )
    }

    const parsed = await parseWarehouseMovementWorkbook({
      buffer,
      fileName,
      skipAI,
      existingBottlesBalances,
      existingImport: existingBatch
        ? {
            id: existingBatch.id,
            fileName: existingBatch.fileName,
            createdAt: existingBatch.createdAt.toISOString(),
            doCreatedCount: existingBatch.doCreatedCount,
            inRowsCount: existingBatch.inRowsCount,
          }
        : null,
    })

    return NextResponse.json({ success: true, data: parsed })
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to parse Excel workbook."
    console.error("Warehouse movement parse API error:", error)
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
