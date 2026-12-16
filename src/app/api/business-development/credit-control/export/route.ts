import { NextRequest, NextResponse } from "next/server"
import * as XLSX from "xlsx"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import { canAccessBdCreditControl } from "@/lib/business-development/access"
import { getDebtorExportRows, type DebtorFilters } from "@/lib/business-development/debtor-aging-server"
import { FOLLOW_UP_META, RISK_META, type FollowUpStatus, type RiskLevel } from "@/lib/business-development/debtor-aging-shared"

export const runtime = "nodejs"

/** The Credit Control listing, with the same filters as on screen, as .xlsx. */
export async function GET(request: NextRequest) {
  const access = await getAccessInfo()
  if (!access || !canAccessBdCreditControl(access)) return new NextResponse("Unauthorized", { status: 401 })

  const sp = request.nextUrl.searchParams
  const snapshot = sp.get("week")
    ? await prisma.bdDebtorSnapshot.findFirst({ where: { id: sp.get("week")!, status: "COMMITTED" }, select: { id: true, statementDate: true } })
    : await prisma.bdDebtorSnapshot.findFirst({ where: { status: "COMMITTED" }, orderBy: { statementDate: "desc" }, select: { id: true, statementDate: true } })
  if (!snapshot) return new NextResponse("No Debtors Aging has been uploaded yet.", { status: 404 })

  const filters: DebtorFilters = {
    q: sp.get("q")?.slice(0, 100) || undefined,
    area: sp.get("area") || undefined,
    term: sp.get("term") || undefined,
    bucket: sp.get("bucket") || undefined,
    risk: sp.get("risk") || undefined,
    agent: sp.get("agent") || undefined,
    region: sp.get("region") || undefined,
    status: sp.get("status") || undefined,
    pic: sp.get("pic") || undefined,
    show: sp.get("show") || undefined,
    sort: sp.get("sort") || undefined,
  }
  let rows = await getDebtorExportRows(snapshot.id, filters)
  const paidOnly = sp.get("paid") === "1"
  if (paidOnly) rows = rows.filter((r) => r.weekPay > 0.005)

  const sheet = XLSX.utils.json_to_sheet(
    rows.map((r) => ({
      "Cust. No.": r.customerCode,
      Name: r.name,
      "Name (2)": r.outletName ?? "",
      Area: r.area ?? "",
      Agent: r.agent ?? "",
      Region: r.region2 ?? "",
      Term: r.account.termDaysOverride ?? r.termDays ?? "",
      Current: r.current,
      "30 Days": r.d30,
      "60 Days": r.d60,
      "90 Days": r.d90,
      "120 Days": r.d120,
      "150+ Days": r.d150,
      Balance: r.balance,
      "Overdue Past Term": r.overdueAmount,
      "Balance Last Week": r.prevBalance ?? "",
      "Paid This Week": r.weekPay,
      "Mtd-Pay": r.mtdPay,
      "Last Pay": r.lastPayDate ?? "",
      Risk: RISK_META[r.riskLevel as RiskLevel]?.label ?? r.riskLevel,
      "Credit Limit": r.account.creditLimit ?? "",
      "On Hold": r.account.onHold ? "YES" : "",
      PIC: r.account.picName ?? "",
      "Follow-up": r.account.lastStatus ? FOLLOW_UP_META[r.account.lastStatus as FollowUpStatus]?.label ?? r.account.lastStatus : "",
      "Promise Date": r.account.promiseDate ?? "",
      "Last Remark": r.account.lastRemark ?? "",
      Telephone: r.phone ?? "",
    })),
  )
  sheet["!cols"] = [{ wch: 10 }, { wch: 36 }, { wch: 30 }, { wch: 12 }, { wch: 14 }, { wch: 10 }, { wch: 6 }]
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, sheet, snapshot.statementDate)
  const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer

  const name = `${paidOnly ? "Weekly-Collection" : "Debtors-Aging"}-${snapshot.statementDate}.xlsx`
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  })
}
