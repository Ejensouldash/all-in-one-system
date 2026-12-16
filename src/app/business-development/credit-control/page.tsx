import { redirect } from "next/navigation"
import { getAccessInfo } from "@/lib/access"
import { canAccessBdCreditControl } from "@/lib/business-development/access"
import {
  compareSnapshots,
  getAreaSummary,
  getDebtorPage,
  getFilterOptions,
  getSnapshotKpis,
  getWeeklyCollection,
  listDebtorSnapshots,
  type DebtorFilters,
} from "@/lib/business-development/debtor-aging-server"
import { CreditControlShell, type CreditControlTab } from "./CreditControlShell"
import { DebtorListing } from "./DebtorListing"
import { AgingAnalysis } from "./AgingAnalysis"
import { WeeklyCollection } from "./WeeklyCollection"

export const metadata = {
  title: "Credit Control & Debtors Aging — Business Development | Bubbles O2 AIO",
}

type SearchParams = Partial<Record<keyof DebtorFilters | "tab" | "week" | "a" | "b" | "carea", string>>

const TABS: CreditControlTab[] = ["listing", "analysis", "collection"]

export default async function CreditControlPage(props: { searchParams: Promise<SearchParams> }) {
  const access = await getAccessInfo()
  if (!access) redirect("/login")
  if (!canAccessBdCreditControl(access)) redirect("/dashboard")

  const sp = await props.searchParams
  const tab = (TABS.includes(sp.tab as CreditControlTab) ? sp.tab : "listing") as CreditControlTab
  const snapshots = await listDebtorSnapshots()
  const current = snapshots.find((s) => s.id === sp.week) ?? snapshots[0] ?? null
  const isLatest = !!current && current.id === snapshots[0]?.id

  const filters: DebtorFilters = {
    q: sp.q?.slice(0, 100) || undefined,
    area: sp.area?.slice(0, 500) || undefined,
    term: sp.term || undefined,
    bucket: sp.bucket || undefined,
    risk: sp.risk || undefined,
    agent: sp.agent || undefined,
    region: sp.region || undefined,
    status: sp.status || undefined,
    pic: sp.pic || undefined,
    show: sp.show || undefined,
    sort: sp.sort || undefined,
    page: Math.max(1, Number(sp.page) || 1),
  }

  let body: React.ReactNode = null
  if (current && tab === "listing") {
    const [page, kpis, areas, options] = await Promise.all([
      getDebtorPage(current.id, filters),
      getSnapshotKpis(current.id),
      getAreaSummary(current.id),
      getFilterOptions(current.id),
    ])
    body = (
      <DebtorListing
        snapshot={current}
        isLatest={isLatest}
        page={page}
        kpis={kpis}
        areas={areas}
        options={options}
        filters={filters}
      />
    )
  } else if (current && tab === "analysis") {
    // Compare against the week before by default; any two weeks can be chosen.
    const idx = snapshots.findIndex((s) => s.id === current.id)
    const b = snapshots.find((s) => s.id === sp.b) ?? current
    const a = snapshots.find((s) => s.id === sp.a) ?? snapshots[idx + 1] ?? current
    const compareArea = sp.carea || null
    const [areas, comparison] = await Promise.all([getAreaSummary(current.id, true), compareSnapshots(a.id, b.id, compareArea)])
    body = (
      <AgingAnalysis
        snapshot={current}
        snapshots={snapshots}
        areas={areas}
        comparison={comparison}
        compareA={a}
        compareB={b}
        compareArea={compareArea}
      />
    )
  } else if (current && tab === "collection") {
    const collection = await getWeeklyCollection(current.id)
    const prev = snapshots[snapshots.findIndex((s) => s.id === current.id) + 1] ?? null
    body = <WeeklyCollection snapshot={current} previous={prev} collection={collection} />
  }

  return (
    <main className="mx-auto w-full max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8">
      <CreditControlShell tab={tab} snapshots={snapshots} current={current} isLatest={isLatest}>
        {body}
      </CreditControlShell>
    </main>
  )
}
