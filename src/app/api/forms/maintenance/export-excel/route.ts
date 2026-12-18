import { NextRequest, NextResponse } from "next/server"
import { getAccessInfo, hasAnyModule } from "@/lib/access"
import { buildSingleGmpWorkbook, getGmpExcelEntry } from "@/lib/excel/gmp/registry"

export async function GET(req: NextRequest) {
  try {
    const access = await getAccessInfo()
    if (!access) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const { searchParams } = new URL(req.url)
    const formType = (searchParams.get("formType") || "").trim()
    const entry = getGmpExcelEntry(formType)
    if (!entry) {
      return NextResponse.json({ error: `Invalid GMP formType: ${formType}` }, { status: 400 })
    }

    // Warehouse files the DRM form, so it may export it from its own page.
    const requiredModules =
      formType === "pallet-transfer"
        ? ["GMP_REPORTS", "MAINTENANCE_REPORTS", "PALLET_LEDGER", "WAREHOUSE"]
        : formType === "drm-w"
          ? ["GMP_REPORTS", "MAINTENANCE_REPORTS", "WAREHOUSE"]
          : ["GMP_REPORTS", "MAINTENANCE_REPORTS"]

    if (!hasAnyModule(access, requiredModules)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 })
    }

    const monthParam = searchParams.get("month")
    const yearParam = searchParams.get("year")
    const month = monthParam ? Number(monthParam) : undefined
    const year = yearParam ? Number(yearParam) : undefined
    const area = searchParams.get("area") || undefined
    const search = searchParams.get("search") || undefined

    const { buffer, filename } = await buildSingleGmpWorkbook(formType, {
      month: month && Number.isFinite(month) && month >= 1 && month <= 12 ? month : undefined,
      year: year && Number.isFinite(year) && year >= 2000 && year <= 2100 ? year : undefined,
      area,
      search,
    })

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    })
  } catch (err: any) {
    console.error("GMP single Excel export error:", err)
    return NextResponse.json({ error: err?.message || "Failed to generate Excel file." }, { status: 500 })
  }
}
