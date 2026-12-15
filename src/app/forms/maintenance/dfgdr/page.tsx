import { redirect } from "next/navigation"
import Link from "next/link"
import { ArrowLeft, FileText, ClipboardCheck } from "lucide-react"
import { getAccessInfo, hasAnyModule } from "@/lib/access"
import { getResolvedDfgdrDays } from "@/lib/gmp/finishedGoodsDistribution"
import { DFGDRFormClient } from "./DFGDRFormClient"

export const metadata = {
  title: "SGMP/22/DFGDR - Daily Finished Goods Distribution Records",
}

export const dynamic = "force-dynamic"

export default async function DFGDRChecklistPage() {
  const access = await getAccessInfo()
  if (!access) redirect("/login?callbackUrl=/forms/maintenance/dfgdr")

  const canAccess =
    access.isSuperAdmin ||
    hasAnyModule(access, [
      "GMP_FORMS",
      "MAINTENANCE_FORMS",
      "GMP_SUMMARY",
      "MAINTENANCE_SUMMARY",
      "GMP_REPORTS",
      "MAINTENANCE_REPORTS",
    ])
  if (!canAccess) redirect("/dashboard")

  const now = new Date()
  const month = now.getMonth() + 1
  const year = now.getFullYear()
  const initialDays = await getResolvedDfgdrDays({ month, year })

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-7xl mx-auto">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/forms/maintenance"
            className="inline-flex items-center text-sm font-bold text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="w-4 h-4 mr-1.5" /> Kembali ke GMP Forms
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/forms/maintenance/stf"
              className="inline-flex items-center px-3.5 py-2 text-xs font-black uppercase bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-xl hover:bg-emerald-100"
            >
              ← SGMP/22/STF
            </Link>
            <Link
              href="/forms/maintenance/summary"
              className="inline-flex items-center px-3.5 py-2 text-xs font-black uppercase bg-amber-50 text-amber-900 border border-amber-200 rounded-xl hover:bg-amber-100"
            >
              <ClipboardCheck className="w-3.5 h-3.5 mr-1.5" /> GMP Summary (Sign)
            </Link>
            <Link
              href="/forms/maintenance/reports/dfgdr"
              className="inline-flex items-center px-3.5 py-2 text-xs font-black uppercase bg-slate-900 text-white rounded-xl hover:bg-slate-800"
            >
              <FileText className="w-3.5 h-3.5 mr-1.5" /> DFGDR Reports (Print A4)
            </Link>
          </div>
        </div>

        <DFGDRFormClient
          initialDays={initialDays}
          initialMonth={month}
          initialYear={year}
          currentUserName={access.name || "Ariffin Halim"}
        />
      </div>
    </div>
  )
}
