import { NextResponse } from "next/server"
import { promises as fs } from "fs"
import path from "path"
import { renderToBuffer } from "@react-pdf/renderer"
import { getAccessInfo, hasAnyModule } from "@/lib/access"
import {
  fetchMaintenanceStockReport,
  SPARE_PART_INVENTORY_DOC_META,
} from "@/lib/maintenance-inventory-report"
import { SparePartInventoryDocument } from "@/lib/pdf/SparePartInventoryDocument"

export const runtime = "nodejs"
export const maxDuration = 60

let logoCache: string | null = null

async function loadLogo(): Promise<string> {
  if (logoCache) return logoCache
  try {
    const file = await fs.readFile(
      path.join(process.cwd(), "public", "assets", "BubblesO2_Logo.png")
    )
    logoCache = `data:image/png;base64,${file.toString("base64")}`
    return logoCache
  } catch (err) {
    console.error("Failed to load BubblesO2 logo for Spare Part Inventory PDF:", err)
    return ""
  }
}

export async function GET(request: Request) {
  const access = await getAccessInfo()
  if (
    !access ||
    (!access.isSuperAdmin &&
      !hasAnyModule(access, [
        "MAINTENANCE_DASHBOARD",
        "MAINTENANCE_FORMS",
        "MAINTENANCE_REPORTS",
      ]))
  ) {
    return NextResponse.json(
      { error: "Unauthorized access to export Spare Part Inventory report." },
      { status: 401 }
    )
  }

  try {
    const { searchParams } = new URL(request.url)
    const startDate = searchParams.get("startDate") || undefined
    const endDate = searchParams.get("endDate") || undefined
    const departmentsParam = searchParams.get("departments")
    const departmentParam = searchParams.get("department") || undefined
    const disposition =
      searchParams.get("disposition") === "inline" ? "inline" : "attachment"

    const departments = departmentsParam
      ? departmentsParam
          .split(",")
          .map((d) => d.trim().toUpperCase())
          .filter(Boolean)
      : departmentParam
      ? undefined
      : ["BOS", "BOM"]

    const rows = await fetchMaintenanceStockReport({
      startDate,
      endDate,
      department: departmentParam,
      departments,
    })

    const logoUrl = await loadLogo()

    const pdfBuffer = await renderToBuffer(
      SparePartInventoryDocument({
        payload: {
          logoUrl,
          rows,
          startDate,
          endDate,
        },
      })
    )

    const todaySlug = new Date().toISOString().split("T")[0]
    const dateSuffix =
      startDate || endDate
        ? `${startDate || "start"}_to_${endDate || "latest"}`
        : todaySlug
    const filename = `${SPARE_PART_INVENTORY_DOC_META.documentNumberValue}_Spare_Part_Inventory_${dateSuffix}.pdf`

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${disposition}; filename="${filename}"`,
        "Cache-Control": "private, no-cache, no-store, must-revalidate",
      },
    })
  } catch (error: unknown) {
    console.error("Error generating Spare Part Inventory PDF:", error)
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to generate Spare Part Inventory PDF.",
      },
      { status: 500 }
    )
  }
}
