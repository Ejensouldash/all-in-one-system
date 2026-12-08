"use client"

import { useState, useEffect, useTransition } from "react"
import { useRouter, usePathname } from "next/navigation"
import { Trash2, Loader2, Search, CheckSquare, ChevronLeft, ChevronRight } from "lucide-react"
import { deleteDailyReports, deleteTransferIns } from "@/app/actions/databaseManager"

type DailyReportRow = {
  id: string
  date: Date | string
  shift: string
  line: string
  preparedBy: string
  status: string
}

type TransferInRow = {
  id: string
  receiveDate: Date | string
  receiveTime: string
  doNumber: string
  receiverName: string
  itemCount?: number
  items?: unknown[]
}

export function DatabaseManagerClient({
  dailyReports,
  transferIns,
  activeTab,
  currentPage,
  pageSize,
  totalReports,
  totalTransferIns,
  initialQuery,
}: {
  dailyReports: DailyReportRow[]
  transferIns: TransferInRow[]
  activeTab: "REPORTS" | "DO"
  currentPage: number
  pageSize: number
  totalReports: number
  totalTransferIns: number
  initialQuery: string
}) {
  const router = useRouter()
  const pathname = usePathname()
  const [isPending, startTransition] = useTransition()

  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [isDeleting, setIsDeleting] = useState(false)
  const [searchTerm, setSearchTerm] = useState(initialQuery)

  const navigateWithParams = (next: { tab?: "REPORTS" | "DO"; page?: number; q?: string }) => {
    const params = new URLSearchParams()
    const nextTab = next.tab ?? activeTab
    const nextPage = next.page ?? 1
    const nextQ = next.q !== undefined ? next.q : searchTerm.trim()

    if (nextTab !== "REPORTS") params.set("tab", nextTab)
    if (nextPage > 1) params.set("page", String(nextPage))
    if (nextQ) params.set("q", nextQ)

    const qs = params.toString()
    setSelectedIds([])
    startTransition(() => {
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
    })
  }

  // Debounced server-side search
  useEffect(() => {
    const trimmed = searchTerm.trim()
    if (trimmed === initialQuery) return
    const timer = setTimeout(() => {
      navigateWithParams({ page: 1, q: trimmed })
    }, 300)
    return () => clearTimeout(timer)
  }, [searchTerm])

  const activeData = activeTab === "REPORTS" ? dailyReports : transferIns
  const activeTotal = activeTab === "REPORTS" ? totalReports : totalTransferIns
  const totalPages = Math.max(1, Math.ceil(activeTotal / pageSize))

  const toggleSelectAll = () => {
    if (selectedIds.length === activeData.length) {
      setSelectedIds([])
    } else {
      setSelectedIds(activeData.map((d) => d.id))
    }
  }

  const toggleSelect = (id: string) => {
    if (selectedIds.includes(id)) {
      setSelectedIds(selectedIds.filter(selectedId => selectedId !== id))
    } else {
      setSelectedIds([...selectedIds, id])
    }
  }

  const handleDelete = async () => {
    if (selectedIds.length === 0) return
    if (!confirm(`WARNING: You are about to permanently delete ${selectedIds.length} records. This action cannot be undone. Proceed?`)) return

    setIsDeleting(true)
    const res = activeTab === "REPORTS"
      ? await deleteDailyReports(selectedIds)
      : await deleteTransferIns(selectedIds)
    setIsDeleting(false)

    if (res.success) {
      setSelectedIds([])
      router.refresh()
    } else {
      alert(`Error: ${res.error}`)
    }
  }

  return (
    <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
      {/* Action Bar */}
      <div className="bg-gray-50 border-b border-gray-200 p-4 flex flex-col sm:flex-row justify-between items-center gap-4">
        {/* Sub-Tabs */}
        <div className="flex bg-gray-200/50 p-1 rounded-lg">
          <button
            type="button"
            onClick={() => navigateWithParams({ tab: "REPORTS", page: 1 })}
            className={`px-4 py-2 text-sm font-bold uppercase tracking-wider rounded-md transition-colors active:scale-[0.98] ${activeTab === "REPORTS" ? "bg-white text-indigo-700 shadow-sm" : "text-gray-500 hover:text-gray-700"}`}
          >
            Daily Reports ({totalReports})
          </button>
          <button
            type="button"
            onClick={() => navigateWithParams({ tab: "DO", page: 1 })}
            className={`px-4 py-2 text-sm font-bold uppercase tracking-wider rounded-md transition-colors active:scale-[0.98] ${activeTab === "DO" ? "bg-white text-emerald-700 shadow-sm" : "text-gray-500 hover:text-gray-700"}`}
          >
            Transfer Ins ({totalTransferIns})
          </button>
        </div>

        <div className="flex items-center gap-3 w-full sm:w-auto">
          {isPending && <Loader2 className="h-4 w-4 animate-spin text-indigo-600 shrink-0" />}
          <div className="relative flex-1 sm:flex-none">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <Search className="h-4 w-4 text-gray-400" />
            </div>
            <input
              type="text"
              placeholder="Search records..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10 pr-4 py-2 w-full sm:w-64 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
          </div>
        </div>
      </div>

      {/* Floating Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="bg-red-50 border-b border-red-100 p-3 flex justify-between items-center animate-in slide-in-from-top-2">
          <div className="flex items-center text-red-800 font-bold text-sm">
            <CheckSquare className="h-5 w-5 mr-2 text-red-600" />
            {selectedIds.length} item{selectedIds.length > 1 ? 's' : ''} selected
          </div>
          <button
            onClick={handleDelete}
            disabled={isDeleting}
            className="bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded-lg text-sm font-bold shadow-sm flex items-center transition-colors disabled:opacity-50"
          >
            {isDeleting ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Trash2 className="h-4 w-4 mr-2" />}
            Delete Selected
          </button>
        </div>
      )}

      {/* Data Table */}
      <div className={`overflow-x-auto transition-opacity ${isPending ? "opacity-60" : "opacity-100"}`}>
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <th scope="col" className="px-6 py-4 text-left">
                <input
                  type="checkbox"
                  checked={activeData.length > 0 && selectedIds.length === activeData.length}
                  onChange={toggleSelectAll}
                  className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 w-4 h-4 cursor-pointer"
                />
              </th>
              {activeTab === "REPORTS" ? (
                <>
                  <th className="px-6 py-4 text-left text-xs font-black text-gray-500 uppercase tracking-wider">Date</th>
                  <th className="px-6 py-4 text-left text-xs font-black text-gray-500 uppercase tracking-wider">Shift</th>
                  <th className="px-6 py-4 text-left text-xs font-black text-gray-500 uppercase tracking-wider">Line</th>
                  <th className="px-6 py-4 text-left text-xs font-black text-gray-500 uppercase tracking-wider">Prepared By</th>
                  <th className="px-6 py-4 text-left text-xs font-black text-gray-500 uppercase tracking-wider">Status</th>
                </>
              ) : (
                <>
                  <th className="px-6 py-4 text-left text-xs font-black text-gray-500 uppercase tracking-wider">Receive Date</th>
                  <th className="px-6 py-4 text-left text-xs font-black text-gray-500 uppercase tracking-wider">Time</th>
                  <th className="px-6 py-4 text-left text-xs font-black text-gray-500 uppercase tracking-wider">DO Number</th>
                  <th className="px-6 py-4 text-left text-xs font-black text-gray-500 uppercase tracking-wider">Receiver</th>
                  <th className="px-6 py-4 text-left text-xs font-black text-gray-500 uppercase tracking-wider">Items</th>
                </>
              )}
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {activeData.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-6 py-12 text-center text-gray-500 font-medium italic">
                  No records found matching your search.
                </td>
              </tr>
            ) : activeTab === "REPORTS" ? (
              dailyReports.map((item) => (
                <tr key={item.id} className={selectedIds.includes(item.id) ? "bg-red-50/50" : "hover:bg-gray-50 transition-colors"}>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(item.id)}
                      onChange={() => toggleSelect(item.id)}
                      className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 w-4 h-4 cursor-pointer"
                    />
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm font-bold text-gray-900">{new Date(item.date).toLocaleDateString('en-GB')}</td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm">{item.shift}</td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">{item.line}</td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500 uppercase">{item.preparedBy}</td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm font-bold">{item.status}</td>
                </tr>
              ))
            ) : (
              transferIns.map((item) => (
                <tr key={item.id} className={selectedIds.includes(item.id) ? "bg-red-50/50" : "hover:bg-gray-50 transition-colors"}>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(item.id)}
                      onChange={() => toggleSelect(item.id)}
                      className="rounded border-gray-300 text-indigo-600 focus:ring-indigo-500 w-4 h-4 cursor-pointer"
                    />
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm font-bold text-gray-900">{new Date(item.receiveDate).toLocaleDateString('en-GB')}</td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm">{item.receiveTime}</td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-emerald-700">{item.doNumber}</td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500 uppercase">{item.receiverName}</td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm font-bold">{item.itemCount ?? item.items?.length ?? 0} items</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      {totalPages > 1 && (
        <div className="bg-gray-50 border-t border-gray-200 px-6 py-3 flex items-center justify-between text-xs font-bold text-gray-600">
          <span>
            Page {currentPage} of {totalPages} ({activeTotal} total records)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={currentPage <= 1 || isPending}
              onClick={() => navigateWithParams({ page: currentPage - 1 })}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-300 bg-white text-gray-700 hover:bg-gray-100 disabled:opacity-40 transition-colors"
            >
              <ChevronLeft className="h-4 w-4" /> Prev
            </button>
            <button
              type="button"
              disabled={currentPage >= totalPages || isPending}
              onClick={() => navigateWithParams({ page: currentPage + 1 })}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-300 bg-white text-gray-700 hover:bg-gray-100 disabled:opacity-40 transition-colors"
            >
              Next <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
