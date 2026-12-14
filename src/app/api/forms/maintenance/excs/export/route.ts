import { NextResponse } from "next/server"
import { promises as fs } from "fs"
import path from "path"
import { prisma } from "@/lib/prisma"
import { Prisma } from "@prisma/client"
import { getAccessInfo, hasAnyModule } from "@/lib/access"
import { buildExcsWorkbook } from "@/lib/excel/buildExcsWorkbook"

export const runtime = "nodejs"
export const maxDuration = 60

let cachedLogoBuffer: Buffer | null = null

async function getLogoBuffer(): Promise<Buffer | null> {
  if (cachedLogoBuffer) return cachedLogoBuffer
  try {
    cachedLogoBuffer = await fs.readFile(path.join(process.cwd(), "public", "assets", "BubblesO2_Logo.png"))
    return cachedLogoBuffer
  } catch (err) {
    console.error("Failed to read BubblesO2_Logo.png for ExCS Excel export:", err)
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

    const andFilters: Prisma.ProductionExternalCalibrationScheduleWhereInput[] = []

    if (year && year !== "ALL") {
      const y = parseInt(year, 10)
      if (!Number.isNaN(y)) {
        const range = {
          gte: new Date(Date.UTC(y, 0, 1, 0, 0, 0, 0)),
          lte: new Date(Date.UTC(y, 11, 31, 23, 59, 59, 999)),
        }
        andFilters.push({
          OR: [
            { calibrationDueDate: range },
            { AND: [{ calibrationDueDate: null }, { date: range }] },
          ],
        })
      }
    }

    if (search) {
      andFilters.push({
        OR: [
          { instrumentEquipment: { contains: search, mode: "insensitive" } },
          { thirdParty: { contains: search, mode: "insensitive" } },
          { frequency: { contains: search, mode: "insensitive" } },
          { tolerance: { contains: search, mode: "insensitive" } },
          { calibrationDueSign: { contains: search, mode: "insensitive" } },
          { preparedBy: { contains: search, mode: "insensitive" } },
        ],
      })
    }

    const where: Prisma.ProductionExternalCalibrationScheduleWhereInput =
      andFilters.length > 0 ? { AND: andFilters } : {}

    const records = await prisma.productionExternalCalibrationSchedule.findMany({
      where,
      orderBy: [{ srNo: "asc" }, { createdAt: "asc" }],
    })

    const logoBuffer = await getLogoBuffer()
    const workbook = await buildExcsWorkbook(records, {
      logoBuffer,
      exportedBy: access.name || "Bubbles O2 User",
    })

    const buffer = await workbook.xlsx.writeBuffer()
    const suffix = year && year !== "ALL" ? `_${year}` : "_ALL"
    const filename = `SGMP_10_ExCS_External_Calibration_Schedule${suffix}.xlsx`

    return new NextResponse(new Uint8Array(buffer as ArrayBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "private, no-cache, no-store, must-revalidate",
      },
    })
  } catch (error: unknown) {
    console.error("Error exporting SGMP/10/ExCS Excel:", error)
    const message = error instanceof Error ? error.message : "Failed to generate Excel export."
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
