import { NextResponse } from "next/server"
import { canAccessPMDaily, getAccessInfo, hasAnyModule } from "@/lib/access"
import { fetchPMAuditData } from "@/lib/reminders/pm-audit-data"
import { buildPMExportWorkbook } from "@/lib/excel/pmExportWorkbook"

export const runtime = "nodejs"
export const maxDuration = 60

export async function GET(request: Request) {
  const access = await getAccessInfo()
  if (!access || (!access.isSuperAdmin && !hasAnyModule(access, ["REMINDERS"]))) {
    return NextResponse.json({ error: "Tiada akses ke modul PMC." }, { status: 401 })
  }

  const { searchParams } = new URL(request.url)
  // Default full synchronized audit range (Jan 2026 – Mar 2027) when omitted
  const from = searchParams.get("from") || "2026-01-01"
  const to = searchParams.get("to") || "2027-03-31"
  const equipment = searchParams.get("equipment") || ""
  const status = searchParams.get("status") || ""
  const rawScope = (searchParams.get("scope") || "PM").toUpperCase()
  const scope = rawScope === "DAILY" ? "DAILY" : "PM"
  if (scope === "DAILY" && !canAccessPMDaily(access)) {
    return NextResponse.json({ error: "Tiada akses ke modul PMC Daily Routines." }, { status: 403 })
  }
  const mode = searchParams.get("mode") === "AUDITOR" ? "AUDITOR" : "INTERNAL"
  const hideInternalNotes = searchParams.get("hideInternalNotes") === "true"
  const hideOverduePending = searchParams.get("hideOverduePending") === "true"
  const hidePersonalContact = searchParams.get("hidePersonalContact") === "true"
  const hideSignatures = searchParams.get("hideSignatures") === "true"

  try {
    const data = await fetchPMAuditData(
      {
        userId: access.userId,
        isSuperAdmin: access.isSuperAdmin,
        name: access.name || undefined,
        canAccessDaily: canAccessPMDaily(access),
      },
      {
        from,
        to,
        equipment,
        status,
        scope,
        mode,
        hideInternalNotes,
        hideOverduePending,
        hidePersonalContact,
        hideSignatures,
      }
    )

    const workbook = await buildPMExportWorkbook(data, access.name || "Bubbles O2 User")
    const buffer = await workbook.xlsx.writeBuffer()
    const safeFilename = `PM_Schedule_SGMP03_${data.mode}_${data.from}_to_${data.to}.xlsx`

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${safeFilename}"`,
        "Cache-Control": "no-store",
      },
    })
  } catch (err: any) {
    console.error("Excel Export Error:", err)
    return NextResponse.json({ error: err?.message || "Failed to generate Excel file." }, { status: 500 })
  }
}
