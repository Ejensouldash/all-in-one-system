import { redirect } from "next/navigation"
import { getAccessInfo, hasAnyModule } from "@/lib/access"
import { getResolvedStfRecords } from "@/lib/gmp/finishedGoodsDistribution"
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

  let initialRecords = await getResolvedStfRecords(
    handoverId ? { handoverId } : { month, year }
  )

  // If opened via handoverId, derive its month/year and also load sibling month records for easy switching
  if (handoverId && initialRecords[0]) {
    const [yStr, mStr] = initialRecords[0].transferDate.split("-")
    year = Number(yStr) || year
    month = Number(mStr) || month
    initialRecords = await getResolvedStfRecords({ month, year })
  }

  return (
    <MaintenanceSTFReportClient
      initialRecords={initialRecords}
      initialMonth={month}
      initialYear={year}
      initialHandoverId={handoverId}
    />
  )
}
