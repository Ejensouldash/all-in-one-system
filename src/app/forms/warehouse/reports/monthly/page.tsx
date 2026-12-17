"use client"

import { useState, useEffect, useMemo } from "react"
import { getMonthlyDistributionReport } from "@/app/actions/warehouse-reports"
import { GMPHeader } from "@/components/GMPHeader"
import { GenericSignatureModal } from "@/components/forms/GenericSignatureModal"
import { fromTotalBottles } from "@/lib/warehouse/stockUnits"
import * as XLSX from "xlsx"

type ReportRow = {
  date: string
  sku: string
  batchNumber: string
  productionDate: string
  balanceOpening: number
  transferIn: number
  transferOut: number
  balanceCarryForward: number
  // Exact bottle counts (ledger path only). The legacy path only has whole cartons.
  openingBottles?: number
  inBottles?: number
  outBottles?: number
  closingBottles?: number
  preparedBy: string
}

type ReportGroup = { key: string; date: string; sku: string; rows: ReportRow[] }

const SKU_LABELS: Record<string, string> = {
  p425_24: "425ML X 24",
  p425_6: "425ML X 6",
  p800_12: "800ML X 12",
  p800_20: "800ML X 20",
}

// Order the product groups the way the paper form lists them.
const SKU_ORDER = ["p425_24", "p425_6", "p800_12", "p800_20"]

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
]

// Blank rows at the bottom of the printed form, for entries written by hand.
const BLANK_PRINT_ROWS = 5

function dateValue(ddmmyyyy: string) {
  const [d, m, y] = ddmmyyyy.split("/").map(Number)
  return new Date(y, (m || 1) - 1, d || 1).getTime()
}

function skuRank(sku: string) {
  const i = SKU_ORDER.indexOf(sku)
  return i === -1 ? SKU_ORDER.length : i
}

/** Group rows by (date, product type), then sort batches inside each group. */
function groupRows(rows: ReportRow[]): ReportGroup[] {
  const map = new Map<string, ReportGroup>()
  for (const row of rows) {
    const key = `${row.date}|${row.sku}`
    let group = map.get(key)
    if (!group) {
      group = { key, date: row.date, sku: row.sku, rows: [] }
      map.set(key, group)
    }
    group.rows.push(row)
  }
  const groups = [...map.values()]
  for (const g of groups) g.rows.sort((a, b) => a.batchNumber.localeCompare(b.batchNumber))
  groups.sort((a, b) => {
    const byDate = dateValue(a.date) - dateValue(b.date)
    if (byDate !== 0) return byDate
    const bySku = skuRank(a.sku) - skuRank(b.sku)
    if (bySku !== 0) return bySku
    return a.sku.localeCompare(b.sku)
  })
  return groups
}

/** Quantity in boxes: "-" for zero, "1,523", or "5 + 3 btl" when there are loose bottles. */
function boxQty(sku: string, bottles: number | undefined, cartons: number): string | number {
  if (bottles === undefined) return cartons === 0 ? "-" : cartons
  if (bottles === 0) return "-"
  const sign = bottles < 0 ? "-" : ""
  const { qtyCartons, qtyLooseBottles } = fromTotalBottles(sku, Math.abs(bottles))
  if (qtyLooseBottles === 0) return bottles < 0 ? -qtyCartons : qtyCartons
  if (qtyCartons === 0) return `${sign}${qtyLooseBottles} btl`
  return `${sign}${qtyCartons.toLocaleString("en-MY")} + ${qtyLooseBottles} btl`
}

function showQty(value: string | number) {
  return typeof value === "number" ? value.toLocaleString("en-MY") : value
}

function rowQuantities(row: ReportRow) {
  return {
    opening: boxQty(row.sku, row.openingBottles, row.balanceOpening),
    in: boxQty(row.sku, row.inBottles, row.transferIn),
    out: boxQty(row.sku, row.outBottles, row.transferOut),
    closing: boxQty(row.sku, row.closingBottles, row.balanceCarryForward),
  }
}

export default function MonthlyReportPage() {
  const [month, setMonth] = useState(new Date().getMonth() + 1)
  const [year, setYear] = useState(new Date().getFullYear())
  const [reportData, setReportData] = useState<ReportRow[]>([])
  const [loading, setLoading] = useState(false)
  const [isSignModalOpen, setIsSignModalOpen] = useState(false)
  const [signature, setSignature] = useState<string | null>(null)
  const [pendingAction, setPendingAction] = useState<'print' | 'excel' | null>(null)

  useEffect(() => {
    let cancelled = false
    async function fetchData() {
      setLoading(true)
      const res = await getMonthlyDistributionReport(month, year)
      if (cancelled) return
      if (res.success && res.data) {
        setReportData(res.data as ReportRow[])
      }
      setLoading(false)
    }
    fetchData()
    return () => {
      cancelled = true
    }
  }, [month, year])

  const groups = useMemo(() => groupRows(reportData), [reportData])

  const handleAction = (action: 'print' | 'excel') => {
    if (signature) {
      executeAction(action)
    } else {
      setPendingAction(action)
      setIsSignModalOpen(true)
    }
  }

  const handleSignatureConfirm = async (sigData: string) => {
    setSignature(sigData)
    setIsSignModalOpen(false)
    if (pendingAction) {
      executeAction(pendingAction)
      setPendingAction(null)
    }
  }

  const executeAction = (action: 'print' | 'excel') => {
    if (action === 'print') {
      setTimeout(() => window.print(), 100)
    } else if (action === 'excel') {
      exportToExcel()
    }
  }

  const exportToExcel = () => {
    const monthLabel = `${MONTH_NAMES[month - 1]} ${year}`.toUpperCase()
    const aoa: (string | number)[][] = [
      ["MONTHLY FINISHED GOOD REPORT"],
      [`MONTH: ${monthLabel}`],
      ["BOMSB-LNW-850-001-QR02 · Issue 04"],
      [
        "DATE", "PRODUCT TYPE", "BATCH NO", "PRODUCTION DATE",
        "BALANCE IN WAREHOUSE", "", "TRANSFER IN", "", "TRANSFER OUT", "", "BALANCE CARRY FORWARD", "",
        "PREPARED BY", "VERIFIED BY",
      ],
      [
        "", "", "", "",
        "QTY (BOX)", "REMARK (PALLET)", "QTY (BOX)", "REMARK (PALLET)",
        "QTY (BOX)", "REMARK (PALLET)", "QTY (BOX)", "REMARK (PALLET)",
        "", "",
      ],
    ]
    const headerTop = 3
    const merges: XLSX.Range[] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 13 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 13 } },
      { s: { r: 2, c: 0 }, e: { r: 2, c: 13 } },
    ]
    for (const c of [0, 1, 2, 3, 12, 13]) {
      merges.push({ s: { r: headerTop, c }, e: { r: headerTop + 1, c } })
    }
    for (const c of [4, 6, 8, 10]) {
      merges.push({ s: { r: headerTop, c }, e: { r: headerTop, c: c + 1 } })
    }

    for (const group of groups) {
      const firstRow = aoa.length
      group.rows.forEach((row, i) => {
        const q = rowQuantities(row)
        aoa.push([
          i === 0 ? group.date : "",
          i === 0 ? SKU_LABELS[group.sku] || group.sku : "",
          row.batchNumber,
          row.productionDate,
          q.opening, "",
          q.in, "",
          q.out, "",
          q.closing, "",
          row.preparedBy,
          i === 0 && signature ? "Verified (e-signed)" : "",
        ])
      })
      const lastRow = aoa.length - 1
      if (lastRow > firstRow) {
        for (const c of [0, 1, 13]) merges.push({ s: { r: firstRow, c }, e: { r: lastRow, c } })
      }
    }

    const ws = XLSX.utils.aoa_to_sheet(aoa)
    ws["!merges"] = merges
    ws["!cols"] = [
      { wch: 12 }, { wch: 14 }, { wch: 12 }, { wch: 15 },
      { wch: 11 }, { wch: 15 }, { wch: 11 }, { wch: 15 },
      { wch: 11 }, { wch: 15 }, { wch: 11 }, { wch: 15 },
      { wch: 22 }, { wch: 20 },
    ]
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, "Monthly Report")
    XLSX.writeFile(wb, `Monthly_Finished_Goods_Report_${month}_${year}.xlsx`)
  }

  const cell = "border border-black px-1.5 py-1.5 text-center align-middle"
  const head = `${cell} font-bold bg-gray-100 leading-tight`

  return (
    <div className="bg-white min-h-screen text-black p-4 sm:p-8 font-sans print:p-0 print:bg-white max-w-7xl mx-auto">
      <div className="print:hidden mb-6 flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-black uppercase">Monthly Finished Goods</h2>
          <p className="text-sm text-gray-500 font-bold">Auto-calculated monthly summary based on DOs and Transfers.</p>
        </div>
        <div className="flex gap-4">
          <select
            value={month}
            onChange={(e) => setMonth(Number(e.target.value))}
            className="border-2 border-gray-300 p-2 font-bold focus:border-purple-500 outline-none"
          >
            {MONTH_NAMES.map((m, i) => (
              <option key={i+1} value={i+1}>{m}</option>
            ))}
          </select>
          <input
            type="number"
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="border-2 border-gray-300 p-2 font-bold focus:border-purple-500 outline-none w-24"
          />
          <button
            onClick={() => handleAction('excel')}
            className="bg-green-600 text-white px-6 py-2 font-bold uppercase hover:bg-green-800 transition-colors"
          >
            Export Excel
          </button>
          <button
            onClick={() => handleAction('print')}
            className="bg-black text-white px-6 py-2 font-bold uppercase hover:bg-gray-800 transition-colors"
          >
            Print PDF
          </button>
        </div>
      </div>

      <style>{`
        @media print {
          @page { size: A4 landscape; margin: 8mm; }
          .print-wrapper { width: 100%; }
          .mfg-table { width: 100%; font-size: 8.5px; border-collapse: collapse; }
          .mfg-table th, .mfg-table td { border: 1px solid black; padding: 3px 2px; }
          .mfg-table th { background-color: #f3f4f6 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          .mfg-table thead { display: table-header-group; }
          .mfg-table tr { break-inside: avoid; }
          .mfg-scroll { overflow: visible !important; }
        }
      `}</style>

      <div className="print-wrapper">
        <GMPHeader
          documentTitle="MONTHLY FINISHED GOOD REPORT"
          documentNumber="BOMSB-LNW-850-001-QR02"
          issue="04"
          date="01/07/2026"
        />

        <div className="text-center mb-6">
          <h1 className="font-black text-xl uppercase underline">Monthly Finished Good Report</h1>
          <p className="font-bold text-sm mt-1 uppercase">MONTH: {MONTH_NAMES[month-1]} {year}</p>
        </div>

        {loading ? (
          <div className="text-center p-10 font-bold text-gray-500">Calculating data...</div>
        ) : (
          <div className="mfg-scroll overflow-x-auto">
            <table className="mfg-table w-full min-w-[1100px] border-collapse border border-black text-[11px]">
              <thead>
                <tr>
                  <th rowSpan={2} className={`${head} w-[7%]`}>DATE</th>
                  <th rowSpan={2} className={`${head} w-[8%]`}>PRODUCT TYPE</th>
                  <th rowSpan={2} className={`${head} w-[8%]`}>BATCH NO</th>
                  <th rowSpan={2} className={`${head} w-[8%]`}>PRODUCTION DATE</th>
                  <th colSpan={2} className={head}>BALANCE IN WAREHOUSE</th>
                  <th colSpan={2} className={head}>TRANSFER IN</th>
                  <th colSpan={2} className={head}>TRANSFER OUT</th>
                  <th colSpan={2} className={head}>BALANCE CARRY FORWARD</th>
                  <th rowSpan={2} className={`${head} w-[9%]`}>PREPARED BY</th>
                  <th rowSpan={2} className={`${head} w-[9%]`}>VERIFIED BY</th>
                </tr>
                <tr>
                  {[0, 1, 2, 3].map((i) => (
                    <FragmentCols key={i} head={head} />
                  ))}
                </tr>
              </thead>
              <tbody>
                {groups.map((group) =>
                  group.rows.map((row, i) => {
                    const q = rowQuantities(row)
                    const first = i === 0
                    // Thicker rule above each date + product group.
                    const sep = first ? "border-t-2" : ""
                    return (
                      <tr key={`${group.key}|${row.batchNumber}`}>
                        {first && (
                          <>
                            <td rowSpan={group.rows.length} className={`${cell} ${sep} font-bold`}>{group.date}</td>
                            <td rowSpan={group.rows.length} className={`${cell} ${sep} font-bold uppercase`}>
                              {SKU_LABELS[group.sku] || group.sku}
                            </td>
                          </>
                        )}
                        <td className={`${cell} ${sep} font-bold uppercase`}>{row.batchNumber}</td>
                        <td className={`${cell} ${sep}`}>{row.productionDate}</td>
                        <td className={`${cell} ${sep}`}>{showQty(q.opening)}</td>
                        <td className={`${cell} ${sep}`}></td>
                        <td className={`${cell} ${sep}`}>{showQty(q.in)}</td>
                        <td className={`${cell} ${sep}`}></td>
                        <td className={`${cell} ${sep}`}>{showQty(q.out)}</td>
                        <td className={`${cell} ${sep}`}></td>
                        <td className={`${cell} ${sep} font-bold`}>{showQty(q.closing)}</td>
                        <td className={`${cell} ${sep}`}></td>
                        <td className={`${cell} ${sep}`}>{row.preparedBy}</td>
                        {first && (
                          <td rowSpan={group.rows.length} className={`${cell} ${sep}`}>
                            {signature && (
                              <img src={signature} alt="Verified signature" className="h-8 max-w-full mx-auto object-contain" />
                            )}
                          </td>
                        )}
                      </tr>
                    )
                  })
                )}
                {groups.length === 0 && (
                  <tr>
                    <td colSpan={14} className={`${cell} p-6 italic text-gray-500`}>
                      No data for this month. Set opening stock if this is the first month.
                    </td>
                  </tr>
                )}
                {Array.from({ length: BLANK_PRINT_ROWS }).map((_, i) => (
                  <tr key={`blank-${i}`} className="hidden print:table-row">
                    {Array.from({ length: 14 }).map((__, c) => (
                      <td key={c} className={`${cell} ${i === 0 ? "border-t-2" : ""}`}>&nbsp;</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <GenericSignatureModal
        isOpen={isSignModalOpen}
        onClose={() => {
          setIsSignModalOpen(false)
          setPendingAction(null)
        }}
        onConfirm={handleSignatureConfirm}
        userName="Authorized Personnel"
        role="Warehouse Approver"
        title="Approve Monthly Report"
      />
    </div>
  )
}

/** The QTY (BOX) / REMARK (PALLET) pair under each quantity heading. */
function FragmentCols({ head }: { head: string }) {
  return (
    <>
      <th className={`${head} w-[6%]`}>QTY (BOX)</th>
      <th className={`${head} w-[6%]`}>REMARK (PALLET)</th>
    </>
  )
}
