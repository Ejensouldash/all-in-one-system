import { redirect } from "next/navigation"
import { getAccessInfo } from "@/lib/access"
import {
  canAccessBdKpi,
  canEvaluateBdKpi,
  canSubmitBdKpi,
  canSubmitBdKpiAdministrative,
} from "@/lib/business-development/access"
import { listKpiReports } from "@/lib/business-development/kpi-server"
import { malaysiaDayKey } from "@/lib/dateTime"
import { KpiClient } from "./KpiClient"

export const metadata = {
  title: "KPI & Performance — Business Development | Bubbles O2 AIO",
}

export default async function KpiPage(props: { searchParams: Promise<{ tab?: string }> }) {
  const access = await getAccessInfo()
  if (!access) redirect("/login")
  if (!canAccessBdKpi(access)) redirect("/dashboard")

  const canSubmit = canSubmitBdKpi(access)
  const canEvaluate = canEvaluateBdKpi(access)
  const { tab } = await props.searchParams
  const activeTab = tab === "evaluate" && canEvaluate ? "evaluate" : canSubmit ? "submit" : canEvaluate ? "evaluate" : "submit"

  const [mine, all] = await Promise.all([
    canSubmit ? listKpiReports({ picUserId: access.userId }, 50) : Promise.resolve([]),
    canEvaluate ? listKpiReports({}, 300) : Promise.resolve([]),
  ])

  return (
    <main className="mx-auto w-full max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8">
      <header className="mb-5">
        <p className="text-xs font-black uppercase tracking-[0.24em] text-teal-700">Business Development • KPI &amp; Performance</p>
        <h1 className="mt-1 text-3xl font-black tracking-tight text-slate-950">KPI &amp; Performance</h1>
        <p className="mt-1 text-sm text-slate-500">
          BD staff record each engagement here. The evaluator rates every report and issues a formal evaluation record.
        </p>
      </header>
      <KpiClient
        activeTab={activeTab}
        canSubmit={canSubmit}
        canEvaluate={canEvaluate}
        canAdministrative={canSubmitBdKpiAdministrative(access)}
        picName={access.name || "Unknown User"}
        today={malaysiaDayKey(new Date())}
        mine={mine}
        all={all}
      />
    </main>
  )
}
