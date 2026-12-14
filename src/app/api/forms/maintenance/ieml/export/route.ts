import { NextResponse } from "next/server"
import { promises as fs } from "fs"
import path from "path"
import { prisma } from "@/lib/prisma"
import { Prisma } from "@prisma/client"
import { getAccessInfo, hasAnyModule } from "@/lib/access"
import { buildIemlWorkbook } from "@/lib/excel/buildIemlWorkbook"

export const runtime = "nodejs"
export const maxDuration = 60

let cachedLogoBuffer: Buffer | null = null

async function getLogoBuffer(): Promise<Buffer | null> {
  if (cachedLogoBuffer) return cachedLogoBuffer
  try {
    cachedLogoBuffer = await fs.readFile(path.join(process.cwd(), "public", "assets", "BubblesO2_Logo.png"))
    return cachedLogoBuffer
  } catch (err) {
    console.error("Failed to read BubblesO2_Logo.png for IEML Excel export:", err)
    return null
  }
}

export async function GET(request: Request) {
  try {
    const access = await getAccessInfo()
    if (
      !access ||
      (!access.isSuperAdmin &&
        !hasAnyModule(access, [
          "GMP_REPORTS",
          "MAINTENANCE_REPORTS",
          "GMP_FORMS",
          "MAINTENANCE_FORMS",
          "GMP_SUMMARY",
          "MAINTENANCE_SUMMARY",
        ]))
    ) {
      return NextResponse.json({ error: "Unauthorized access." }, { status: 401 })
    }

    const { searchParams } = new URL(request.url)
    const year = searchParams.get("year") || "ALL"
    const search = searchParams.get("search")?.trim() || ""

    const where: Prisma.ProductionInstrumentMasterListWhereInput = {}

    if (year && year !== "ALL") {
      const y = parseInt(year, 10)
      if (!Number.isNaN(y)) {
        where.date = {
          gte: new Date(Date.UTC(y, 0, 1, 0, 0, 0, 0)),
          lte: new Date(Date.UTC(y, 11, 31, 23, 59, 59, 999)),
        }
      }
    }

    if (search) {
      where.OR = [
        { instrumentEquipmentName: { contains: search, mode: "insensitive" } },
        { model: { contains: search, mode: "insensitive" } },
        { location: { contains: search, mode: "insensitive" } },
        { qualificationStatus: { contains: search, mode: "insensitive" } },
        { operationCalibrationSop: { contains: search, mode: "insensitive" } },
        { historyCard: { contains: search, mode: "insensitive" } },
        { preparedBy: { contains: search, mode: "insensitive" } },
      ]
    }

    const records = await prisma.productionInstrumentMasterList.findMany({
      where,
      orderBy: [{ srNo: "asc" }, { createdAt: "asc" }],
    })

    const logoBuffer = await getLogoBuffer()
    const workbook = await buildIemlWorkbook(records, {
      logoBuffer,
      exportedBy: access.name || "Bubbles O2 User",
    })

    const buffer = await workbook.xlsx.writeBuffer()
    const suffix = year && year !== "ALL" ? `_${year}` : "_ALL"
    const filename = `SGMP_10_IEML_Instrument_Master_List${suffix}.xlsx`

    return new NextResponse(new Uint8Array(buffer as ArrayBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "private, no-cache, no-store, must-revalidate",
      },
    })
  } catch (error: unknown) {
    console.error("Error exporting SGMP/10/IEML Excel:", error)
    const message = error instanceof Error ? error.message : "Failed to generate Excel export."
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
