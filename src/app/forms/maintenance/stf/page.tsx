import { redirect } from "next/navigation"
import Link from "next/link"
import { ArrowLeft, FileText } from "lucide-react"
import { getAccessInfo, hasAnyModule } from "@/lib/access"
import { getResolvedDailyStfRecords } from "@/lib/gmp/finishedGoodsDistribution"
import { STFFormClient } from "./STFFormClient"

export const metadata = {
  title: "SGMP/22/STF - Stock Transfer Form",
}

export const dynamic = "force-dynamic"

export default async function STFChecklistPage() {
  const access = await getAccessInfo()
  if (!access) redirect("/login?callbackUrl=/forms/maintenance/stf")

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
  const initialRecords = await getResolvedDailyStfRecords({ month, year })

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/forms/maintenance"
            className="inline-flex items-center text-sm font-bold text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="w-4 h-4 mr-1.5" /> Kembali ke GMP Forms
          </Link>
          <div className="flex items-center gap-2">
            <Link
              href="/forms/maintenance/dfgdr"
              className="inline-flex items-center px-4 py-2 text-xs font-black uppercase bg-indigo-50 text-indigo-800 border border-indigo-200 rounded-xl hover:bg-indigo-100"
            >
              Seterusnya: SGMP/22/DFGDR →
            </Link>
            <Link
              href="/forms/maintenance/reports/stf"
              className="inline-flex items-center px-4 py-2 text-xs font-black uppercase bg-slate-900 text-white rounded-xl hover:bg-slate-800"
            >
              <FileText className="w-3.5 h-3.5 mr-1.5" /> Buka STF Reports (Print A4)
            </Link>
          </div>
        </div>

        <STFFormClient
          initialRecords={initialRecords}
          initialMonth={month}
          initialYear={year}
        />
      </div>
    </div>
  )
}
