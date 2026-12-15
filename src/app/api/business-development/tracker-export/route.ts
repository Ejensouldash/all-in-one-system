import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import { canAccessBdTracking } from "@/lib/business-development/access"
import { buildTrackerWhere, getActiveMasterListImport, type TrackerFilters } from "@/lib/business-development/master-list-server"
import { monthKeyLabel, trackerRowStatus } from "@/lib/business-development/ops-shared"
import { csvResponse, toCsv } from "@/lib/business-development/ops-pdf"

export const runtime = "nodejs"

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "")

/** The tracker table, with the same filters as on screen, as CSV. */
export async function GET(request: NextRequest) {
  const access = await getAccessInfo()
  if (!access || !canAccessBdTracking(access)) return new NextResponse("Unauthorized", { status: 401 })

  const active = await getActiveMasterListImport()
  if (!active) return new NextResponse("No Master List has been imported yet.", { status: 404 })

  const sp = request.nextUrl.searchParams
  const filters: TrackerFilters = {
    q: sp.get("q") || undefined,
    customer: sp.get("customer") || undefined,
    month: sp.get("month") || undefined,
    date: sp.get("date") || undefined,
    sku: sp.get("sku") || undefined,
    status: sp.get("status") || undefined,
    method: sp.get("method") || undefined,
  }
  const rows = await prisma.bdMasterListRow.findMany({
    where: buildTrackerWhere(active.id, filters),
    orderBy: [{ poDate: { sort: "desc", nulls: "last" } }, { sheetRow: "desc" }],
    take: 20_000,
  })

  const csv = toCsv([
    [
      "Month", "PO Date", "PO Ref", "Customer Code", "Customer Name", "Station", "Area", "Agent", "State",
      "425ml x24 (ctn)", "Price 425x24", "425ml x6 (ctn)", "Price 425x6", "800ml x12 (ctn)", "Price 800x12",
      "800ml x20 (ctn)", "Price 800x20", "Total Qty", "Total Price (RM)", "SO Number", "SO Date",
      "DO Number", "DO Date", "Delivery Date", "Delivered Qty", "Invoice No", "Method", "Status", "Remarks", "Sheet Row",
    ],
    ...rows.map((r) => [
      monthKeyLabel(r.monthKey), day(r.poDate), r.poNumber, r.customerCode, r.customerName, r.stationName, r.area, r.agent, r.state,
      r.qty425x24, r.price425x24, r.qty425x6, r.price425x6, r.qty800x12, r.price800x12,
      r.qty800x20, r.price800x20, r.totalQty, r.totalPrice, r.soNumber ?? "N/A", day(r.soDate),
      r.doNumber ?? "N/A", day(r.doDate), day(r.deliveryDate), r.deliveredQty, r.invoiceNo,
      r.method === "PICKUP" ? "Pickup" : "Delivery", trackerRowStatus(r).label, r.remarks, r.sheetRow,
    ]),
  ])
  const stamp = new Date().toISOString().slice(0, 10)
  return csvResponse(csv, `PO-SO-DO-Tracker-${stamp}.csv`)
}
