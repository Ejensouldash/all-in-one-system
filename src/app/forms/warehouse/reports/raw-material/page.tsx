import { redirect } from "next/navigation"
import Link from "next/link"
import { Plus, FileText, ArrowRight, PackageSearch, Ban, PackageOpen, History } from "lucide-react"
import { getAccessInfo, hasAnyModule } from "@/lib/access"
import { listRawMaterialReports } from "@/app/actions/warehouseRawMaterial"
import { GmpExcelExportButton } from "@/components/forms/GmpExcelExportButton"
import { LEDGER_PREPARED_BY } from "@/lib/warehouse/drmLedgerImport"

const dmy = (d: Date) => {
  const iso = new Date(d).toISOString().split("T")[0]
  const [y, m, day] = iso.split("-")
  return `${day}/${m}/${y}`
}

/** This month in Malaysia as YYYY-MM. */
const malaysiaMonth = () => new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 7)

const MONTH_LABEL = ["Jan", "Feb", "Mac", "Apr", "Mei", "Jun", "Jul", "Ogo", "Sep", "Okt", "Nov", "Dis"]

export default async function RawMaterialListPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const access = await getAccessInfo()
  if (!access) redirect("/login")
  if (!hasAnyModule(access, ["WAREHOUSE", "RAW_MATERIAL_WITHDRAWAL"])) redirect("/forms")

  // Production staff hold RAW_MATERIAL_WITHDRAWAL only. They take stock and see the record; they
  // do not file the warehouse's own form.
  const canFileReport = hasAnyModule(access, ["WAREHOUSE"])
  // The same modules the export route accepts for drm-w.
  const canExport = hasAnyModule(access, ["WAREHOUSE", "GMP_REPORTS", "MAINTENANCE_REPORTS"])

  // One month at a time, this month by default: the backdated ledger (Jul–Dec 2026) alone is far
  // more than the 60 newest reports the list used to stop at.
  const raw = (await searchParams).bulan
  const requested = typeof raw === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(raw) ? raw : ""
  const month = requested || malaysiaMonth()
  const [yearNum, monthNum] = month.split("-").map(Number)
  const monthLabel = `${MONTH_LABEL[monthNum - 1]} ${yearNum}`

  const res = await listRawMaterialReports(60, month)
  const reports = res.success ? res.data! : []

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl font-black uppercase tracking-tight">Daily Raw Material (Warehouse)</h2>
          <p className="text-sm text-gray-500 font-medium">
            SGMP/15/DRM (W) · Rev 3 · Baki bahan mentah warehouse &amp; auto-sync daripada borang Transfer In.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/forms/warehouse/reports/raw-material/withdraw/history"
            className="inline-flex items-center gap-2 px-3 py-2 text-gray-600 hover:text-gray-900 text-xs font-black uppercase tracking-wide"
          >
            <History className="w-4 h-4" /> Sejarah Ambil
          </Link>
          <Link
            href="/forms/warehouse/reports/raw-material/withdraw"
            className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black uppercase tracking-wide rounded-lg shadow-sm"
          >
            <PackageOpen className="w-4 h-4" /> Ambil Bahan
          </Link>
          {canFileReport && (
            <Link
              href="/forms/warehouse/reports/raw-material/new"
              className="inline-flex items-center gap-2 px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-black uppercase tracking-wide rounded-lg shadow-sm"
            >
              <Plus className="w-4 h-4" /> Borang Baharu
            </Link>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <form method="get" className="flex flex-wrap items-center gap-2">
          <label htmlFor="drm-bulan" className="text-xs font-semibold text-gray-600">Bulan</label>
          <input
            id="drm-bulan"
            type="month"
            name="bulan"
            defaultValue={month}
            className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm font-medium text-gray-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
          />
          <button
            type="submit"
            className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 shadow-2xs transition hover:bg-gray-50"
          >
            Papar
          </button>
          <span className="text-xs text-gray-500">
            {reports.length} borang · {monthLabel}
          </span>
        </form>
        {canExport && (
          <GmpExcelExportButton
            formType="drm-w"
          month={monthNum}
          year={yearNum}
          label={`Export Excel · ${monthLabel}`}
            className="inline-flex items-center justify-center rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
          />
        )}
      </div>

      {reports.length === 0 ? (
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-12 flex flex-col items-center text-center">
          <PackageSearch className="w-10 h-10 text-gray-300 mb-3" />
          <p className="text-sm font-bold text-gray-500">Tiada borang untuk {monthLabel}.</p>
          <p className="text-xs text-gray-400 mt-1 max-w-md">
            Borang pertama bermula dengan Balance In Warehouse kosong. Selepas itu setiap borang baharu
            akan ambil carry forward daripada borang sebelumnya secara automatik.
          </p>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px]">
              <thead className="bg-gray-50">
                <tr className="text-[10px] font-black uppercase tracking-wider text-gray-500">
                  <th className="px-4 py-3 text-left">Tarikh</th>
                  <th className="px-4 py-3 text-left">Shift</th>
                  <th className="px-4 py-3 text-left">#</th>
                  <th className="px-4 py-3 text-left">Status</th>
                  <th className="px-4 py-3 text-left">Sumber</th>
                  <th className="px-4 py-3 text-right">Baris</th>
                  <th className="px-4 py-3 text-right">Jumlah In</th>
                  <th className="px-4 py-3 text-right">Jumlah Out</th>
                  <th className="px-4 py-3 text-left">DO Rujukan</th>
                  <th className="px-4 py-3 text-left">Prepared By</th>
                  <th className="px-4 py-3 w-[60px]" />
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {reports.map(r => {
                  const totalIn = r.items.reduce((s, i) => s + i.qtyIn, 0)
                  const totalOut = r.items.reduce((s, i) => s + i.qtyOut, 0)
                  const isVoid = r.status === "VOID"
                  const isFromTransferIn = !!r.sourceTransferInId
                  const isLedger = !isFromTransferIn && r.preparedBy === LEDGER_PREPARED_BY
                  return (
                    <tr key={r.id} className={isVoid ? "bg-gray-50/80 text-gray-400" : "hover:bg-gray-50/60"}>
                      <td className={`px-4 py-3 text-xs font-black ${isVoid ? "text-gray-400 line-through" : "text-gray-900"}`}>
                        {dmy(r.date)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-black ${
                            isVoid
                              ? "bg-gray-200 text-gray-500"
                              : r.shift === "AM"
                                ? "bg-sky-100 text-sky-800"
                                : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {r.shift}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs font-bold text-gray-500">#{r.sequence}</td>
                      <td className="px-4 py-3">
                        {isVoid ? (
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-gray-200 text-gray-600 text-[10px] font-black"
                            title={r.voidReason || undefined}
                          >
                            <Ban className="w-3 h-3" /> VOID
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-black">
                            ACTIVE
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {isFromTransferIn ? (
                          <span className="px-2 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[10px] font-black">
                            Transfer In
                          </span>
                        ) : isLedger ? (
                          <span
                            className="px-2 py-0.5 rounded bg-violet-100 text-violet-800 text-[10px] font-black"
                            title="Borang backdated daripada import DO supplier"
                          >
                            Ledger DO Supplier
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-black">
                            Manual DRM
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-right text-gray-700">{r.items.length}</td>
                      <td className={`px-4 py-3 text-xs text-right font-black ${isVoid ? "text-gray-400" : "text-emerald-700"}`}>
                        {totalIn.toLocaleString("en-MY")}
                      </td>
                      <td className={`px-4 py-3 text-xs text-right font-black ${isVoid ? "text-gray-400" : "text-red-700"}`}>
                        {totalOut.toLocaleString("en-MY")}
                      </td>
                      <td className="px-4 py-3">
                        {isVoid ? (
                          <span className="text-[11px] text-gray-400 font-bold italic">DO dibuang</span>
                        ) : (r.linkedDoNumber || r.referenceDoNumber) ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-black text-indigo-700">
                            <ArrowRight className="w-3 h-3" />
                            {r.linkedDoNumber || r.referenceDoNumber}
                          </span>
                        ) : (
                          <span className="text-[11px] text-gray-300 font-bold">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-gray-600 truncate max-w-[180px]">{r.preparedBy}</td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          href={`/forms/warehouse/reports/raw-material/${r.id}`}
                          className="inline-flex text-gray-400 hover:text-indigo-600"
                          title="Lihat"
                        >
                          <FileText className="w-4 h-4" />
                        </Link>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
