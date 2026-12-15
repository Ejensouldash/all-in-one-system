import { redirect } from "next/navigation"
import { getAccessInfo, hasAnyModule } from "@/lib/access"
import { getResolvedDfgdrDays } from "@/lib/gmp/finishedGoodsDistribution"
import { MaintenanceDFGDRReportClient } from "./MaintenanceDFGDRReportClient"

export const metadata = {
  title: "SGMP/22/DFGDR Report - Daily Finished Goods Distribution Records",
}

export const dynamic = "force-dynamic"

interface Props {
  searchParams: Promise<{
    month?: string
    year?: string
    date?: string
  }>
}

export default async function MaintenanceDFGDRReportPage({ searchParams }: Props) {
  const access = await getAccessInfo()
  if (!access) redirect("/login?callbackUrl=/forms/maintenance/reports/dfgdr")

  const canAccess =
    access.isSuperAdmin ||
    hasAnyModule(access, [
      "GMP_REPORTS",
      "MAINTENANCE_REPORTS",
      "GMP_FORMS",
      "MAINTENANCE_FORMS",
      "GMP_SUMMARY",
      "MAINTENANCE_SUMMARY",
    ])
  if (!canAccess) redirect("/dashboard")

  const sp = await searchParams
  const now = new Date()
  const focusDate =
    sp?.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : undefined

  let month = sp?.month ? Number(sp.month) : now.getMonth() + 1
  let year = sp?.year ? Number(sp.year) : now.getFullYear()
  if (focusDate) {
    const [yStr, mStr] = focusDate.split("-")
    year = Number(yStr) || year
    month = Number(mStr) || month
  }
  if (!Number.isFinite(month) || month < 1 || month > 12) month = now.getMonth() + 1
  if (!Number.isFinite(year) || year < 2020 || year > 2100) year = now.getFullYear()

  const initialDays = await getResolvedDfgdrDays({ month, year })

  return (
    <MaintenanceDFGDRReportClient
      initialDays={initialDays}
      initialMonth={month}
      initialYear={year}
      initialDate={focusDate}
      currentUserName={access.name || "Firdaus"}
    />
  )
}
