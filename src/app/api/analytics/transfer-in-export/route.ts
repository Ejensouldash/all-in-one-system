import { NextResponse } from "next/server"
import { auth } from "@/auth"
import {
  getTransferInLogReport,
  normalizeCategoryFilter,
  normalizeShiftFilter,
  normalizeSourceFilter,
  type TransferInCategoryFilter,
  type TransferInSourceFilter,
} from "@/lib/analytics/transferInLog"
import { buildTransferInWorkbook } from "@/lib/excel/TransferInWorkbook"

export const runtime = "nodejs"
export const maxDuration = 60

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

const CATEGORY_SLUGS: Record<TransferInCategoryFilter, string> = {
  ALL: "",
  BOTTLE: "_Bottle",
  BOX: "_Box",
  CAP: "_Cap",
  LABEL: "_Label",
  OTHERS: "_Others",
}

const SOURCE_SLUGS: Record<TransferInSourceFilter, string> = {
  ALL: "",
  MANUAL: "_Manual",
  DRM: "_WarehouseDRM",
  WITHDRAWAL: "_AmbilBahan",
}

export async function POST(request: Request) {
  const session = await auth()
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  try {
    const body = await request.json().catch(() => ({}))
    const dateMode = body.dateMode === "CUSTOM" ? "CUSTOM" : "ISO_WEEK"

    const currentYear = new Date().getFullYear()
    const year = Number(body.year) || currentYear
    const week = Number(body.week) || 1
    let from = typeof body.from === "string" && ISO_DATE.test(body.from) ? body.from : ""
    let to = typeof body.to === "string" && ISO_DATE.test(body.to) ? body.to : ""

    if (dateMode === "CUSTOM") {
      if (!from || !to) {
        return NextResponse.json(
          { error: "Both From and To dates are required in YYYY-MM-DD format." },
          { status: 400 }
        )
      }
      if (from > to) {
        ;[from, to] = [to, from]
      }
    } else {
      if (year < 2020 || year > 2050 || week < 1 || week > 53) {
        return NextResponse.json(
          { error: "Invalid Year or ISO Week number." },
          { status: 400 }
        )
      }
    }

    const category = normalizeCategoryFilter(body.category)
    const source = normalizeSourceFilter(body.source)
    const shift = normalizeShiftFilter(body.shift)
    const search = typeof body.search === "string" ? body.search.trim().slice(0, 100) : ""

    const user = session.user as { name?: string | null; email?: string | null }
    const preparedBy = user?.name || user?.email || "BubblesO2 AIO System"

    const generatedAt = new Intl.DateTimeFormat("en-GB", {
      dateStyle: "long",
      timeStyle: "short",
      timeZone: "Asia/Kuala_Lumpur",
    }).format(new Date())

    const report = await getTransferInLogReport({
      dateMode,
      year,
      week,
      from,
      to,
      category,
      source,
      shift,
      search,
    })

    const buffer = await buildTransferInWorkbook(report, preparedBy, generatedAt)

    const periodSlug =
      dateMode === "CUSTOM"
        ? `${from}_to_${to}`
        : `${year}_W${String(week).padStart(2, "0")}`
    const catSlug = CATEGORY_SLUGS[category] || ""
    const srcSlug = SOURCE_SLUGS[source] || ""
    const shiftSlug = shift !== "ALL" ? `_${shift}` : ""
    const fileName = `BubblesO2_Transfer_In_Log_${periodSlug}${catSlug}${srcSlug}${shiftSlug}.xlsx`

    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "Content-Length": String(buffer.length),
        "Cache-Control": "no-store",
      },
    })
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to generate Transfer In Log Excel file"
    console.error("Failed to generate transfer-in log workbook:", error)
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
