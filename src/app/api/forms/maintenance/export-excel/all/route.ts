import { NextRequest, NextResponse } from "next/server"
import { getAccessInfo, hasAnyModule } from "@/lib/access"
import { buildAll37GmpWorkbook } from "@/lib/excel/gmp/registry"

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

    const { buffer, filename } = await buildAll37GmpWorkbook({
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
  } catch (err: any) {
    console.error("GMP bulk 37-form Excel export error:", err)
    return NextResponse.json({ error: err?.message || "Failed to generate bulk Excel file." }, { status: 500 })
  }
}
