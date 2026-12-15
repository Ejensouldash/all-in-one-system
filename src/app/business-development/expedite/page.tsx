import { redirect } from "next/navigation"
import { getAccessInfo } from "@/lib/access"
import { canAccessBdExpedite, canDecideBdExpedite, canRequestBdExpedite } from "@/lib/business-development/access"
import { getActiveMasterListImport, getTrackerFilterOptions } from "@/lib/business-development/master-list-server"
import { getActivityFeed, listExpediteRequests } from "@/lib/business-development/ops-server"
import { ExpediteClient, type ExpediteView } from "./ExpediteClient"

export const metadata = {
  title: "Expedite Delivery — Business Development | Bubbles O2 AIO",
}

export default async function ExpeditePage(props: { searchParams: Promise<{ view?: string }> }) {
  const access = await getAccessInfo()
  if (!access) redirect("/login")
  if (!canAccessBdExpedite(access)) redirect("/dashboard")

  const canRequest = canRequestBdExpedite(access)
  const canDecide = canDecideBdExpedite(access)
  const isSuperAdmin = access.isSuperAdmin

  const views: ExpediteView[] = []
  if (canRequest) views.push("request")
  views.push("monitor")
  if (canDecide) views.push("sod")
  if (isSuperAdmin) views.push("split")

  const { view: wanted } = await props.searchParams
  const fallback: ExpediteView = canDecide && !canRequest ? "sod" : canRequest ? "request" : "monitor"
  const view = views.includes(wanted as ExpediteView) ? (wanted as ExpediteView) : fallback

  const active = await getActiveMasterListImport()
  const [requests, activity, options] = await Promise.all([
    listExpediteRequests({ includeClosed: true }),
    getActivityFeed("EXPEDITE", 40),
    active && canRequest ? getTrackerFilterOptions(active.id) : Promise.resolve(null),
  ])

  return (
    <main className="mx-auto w-full max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8">
      <header className="mb-5">
        <p className="text-xs font-black uppercase tracking-[0.24em] text-teal-700">
          Business Development • BD × SOD Expedite Delivery
        </p>
        <h1 className="mt-1 text-3xl font-black tracking-tight text-slate-950">Expedite Delivery</h1>
        <p className="mt-1 text-sm text-slate-500">
          BD lists undelivered POs that need to go out sooner. SOD answers each one with one of the 3 official statuses. A request with no SOD
          answer after 3 days raises a LATE ALERT.
        </p>
      </header>
      <ExpediteClient
        view={view}
        views={views}
        currentUserId={access.userId}
        canRequest={canRequest}
        canDecide={canDecide}
        requests={requests}
        activity={activity}
        customers={options?.customers ?? []}
        months={options?.months ?? []}
        hasMasterList={!!active}
      />
    </main>
  )
}
