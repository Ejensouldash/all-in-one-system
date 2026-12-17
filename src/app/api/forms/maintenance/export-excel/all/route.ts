import { NextRequest, NextResponse } from "next/server"
import { getAccessInfo, hasAnyModule } from "@/lib/access"
import { buildAllGmpWorkbook } from "@/lib/excel/gmp/registry"

export async function GET(req: NextRequest) {
  try {
    const access = await getAccessInfo()
    if (!access) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    if (!hasAnyModule(access, ["GMP_REPORTS", "MAINTENANCE_REPORTS"])) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 })
    }

    const { searchParams } = new URL(req.url)
    const monthParam = searchParams.get("month")
    const yearParam = searchParams.get("year")
    const month = monthParam ? Number(monthParam) : undefined
    const year = yearParam ? Number(yearParam) : undefined

    const { buffer, filename } = await buildAllGmpWorkbook({
      month: month && Number.isFinite(month) && month >= 1 && month <= 12 ? month : undefined,
      year: year && Number.isFinite(year) && year >= 2000 && year <= 2100 ? year : undefined,
    })

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    })
  } catch (err: unknown) {
    console.error("GMP bulk Excel export error:", err)
    const message = err instanceof Error ? err.message : "Failed to generate bulk Excel file."
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
