import { redirect } from "next/navigation"
import { getAccessInfo, hasAnyModule } from "@/lib/access"
import {
  getResolvedDailyStfRecords,
  getResolvedStfRecords,
} from "@/lib/gmp/finishedGoodsDistribution"
import { MaintenanceSTFReportClient } from "./MaintenanceSTFReportClient"

export const metadata = {
  title: "SGMP/22/STF Report - Stock Transfer Form",
}

export const dynamic = "force-dynamic"

interface Props {
  searchParams: Promise<{
    month?: string
    year?: string
    handoverId?: string
  }>
}

export default async function MaintenanceSTFReportPage({ searchParams }: Props) {
  const access = await getAccessInfo()
  if (!access) redirect("/login?callbackUrl=/forms/maintenance/reports/stf")

  const canAccess =
    access.isSuperAdmin ||
    hasAnyModule(access, [
      "GMP_REPORTS",
      "MAINTENANCE_REPORTS",
      "GMP_FORMS",
      "MAINTENANCE_FORMS",
      "GMP_SUMMARY",
      "MAINTENANCE_SUMMARY",
      "WAREHOUSE",
      "HANDOVER",
    ])
  if (!canAccess) redirect("/dashboard")

  const sp = await searchParams
  const now = new Date()
  const handoverId = sp?.handoverId?.trim() || undefined

  let month = sp?.month ? Number(sp.month) : now.getMonth() + 1
  let year = sp?.year ? Number(sp.year) : now.getFullYear()
  if (!Number.isFinite(month) || month < 1 || month > 12) month = now.getMonth() + 1
  if (!Number.isFinite(year) || year < 2020 || year > 2100) year = now.getFullYear()

  // Opened from a handover: show the month of its transfer date, with that day's form selected.
  if (handoverId) {
    const [single] = await getResolvedStfRecords({ handoverId })
    if (single) {
      const [yStr, mStr] = single.transferDate.split("-")
      year = Number(yStr) || year
      month = Number(mStr) || month
    }
  }

  const initialRecords = await getResolvedDailyStfRecords({ month, year })

  return (
    <MaintenanceSTFReportClient
      initialRecords={initialRecords}
      initialMonth={month}
      initialYear={year}
      initialHandoverId={handoverId}
    />
  )
}
