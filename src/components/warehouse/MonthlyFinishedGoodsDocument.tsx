import { GMPHeader } from "@/components/GMPHeader"
import {
  MFG_DOC,
  MFG_MONTH_NAMES,
  mfgRowQuantities,
  mfgSkuLabel,
  paginateMfg,
  showMfgQty,
  type MfgReportGroup,
} from "@/lib/warehouse/monthlyFinishedGoods"

/** Data rows per printed A4 landscape page (GMP header + table header repeat on every page). */
export const MFG_PRINT_ROWS_PER_PAGE = 25
/** Rows kept free on the last page for the Verified By block. */
export const MFG_PRINT_VERIFY_RESERVE = 5

const COLS = 13
// DATE, PRODUCT, BATCH, PROD DATE, 4 × (QTY, REMARK), PREPARED BY
const COL_WIDTHS = ["8%", "9%", "9%", "9%", "6.5%", "6.5%", "6.5%", "6.5%", "6.5%", "6.5%", "6.5%", "6.5%", "13%"]

/**
 * The Monthly Finished Good Report as printed pages: each page repeats the GMP header and the
 * table header, and restates DATE / PRODUCT TYPE on its first row so a group that runs over a
 * page break still says what it is. One Verified By signature sits at the bottom of the last page.
 */
export function MonthlyFinishedGoodsDocument({
  groups,
  month,
  year,
  signature,
  verifierName,
}: {
  groups: MfgReportGroup[]
  month: number
  year: number
  signature: string | null
  verifierName: string | null
}) {
  const pages = paginateMfg(groups, MFG_PRINT_ROWS_PER_PAGE, MFG_PRINT_VERIFY_RESERVE)
  const cell = "mfg-cell border border-black px-1 text-center align-middle"
  const head = "border border-black px-1 py-1 text-center align-middle font-bold bg-gray-100 leading-tight"

  return (
    <div className="mfg-doc space-y-8 print:space-y-0">
      <style>{`
        .mfg-table { table-layout: fixed; }
        .mfg-table td.mfg-cell { height: 20px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        /* Thick rule above each date + product group; no rule between the rows of one group in
           DATE / PRODUCT TYPE, so those two columns read as merged. */
        .mfg-table td.mfg-grp { border-top-width: 2px; }
        .mfg-table td.mfg-cont { border-top-style: hidden; }
        @media print {
          @page { size: A4 landscape; margin: 8mm; }
          .mfg-page { break-after: page; border: 0 !important; box-shadow: none !important; padding: 0 2px !important; }
          .mfg-page:last-child { break-after: auto; }
          .mfg-page .mfg-gmp > div { margin-bottom: 10px; }
          .mfg-table { font-size: 8.5px; }
          .mfg-table td.mfg-cell { height: 17px; }
          .mfg-table th { background-color: #f3f4f6 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        }
      `}</style>

      {pages.map((page, p) => (
        <section key={p} className="mfg-page bg-white border border-gray-200 shadow-sm p-6">
          <div className="mfg-gmp">
            <GMPHeader
              documentTitle={MFG_DOC.title}
              documentNumber={MFG_DOC.documentNumber}
              issue={MFG_DOC.issue}
              date={MFG_DOC.date}
              page={`${p + 1} of ${pages.length}`}
            />
          </div>

          <div className="text-center mb-4 print:mb-2">
            <h1 className="font-black text-xl print:text-base uppercase underline">Monthly Finished Good Report</h1>
            <p className="font-bold text-sm print:text-xs mt-1 uppercase">MONTH: {MFG_MONTH_NAMES[month - 1]} {year}</p>
          </div>

          <table className="mfg-table w-full border-collapse border border-black text-[11px]">
            <colgroup>
              {COL_WIDTHS.map((w, i) => <col key={i} style={{ width: w }} />)}
            </colgroup>
            <thead>
              <tr>
                <th rowSpan={2} className={head}>DATE</th>
                <th rowSpan={2} className={head}>PRODUCT TYPE</th>
                <th rowSpan={2} className={head}>BATCH NO</th>
                <th rowSpan={2} className={head}>PRODUCTION DATE</th>
                <th colSpan={2} className={head}>BALANCE IN WAREHOUSE</th>
                <th colSpan={2} className={head}>TRANSFER IN</th>
                <th colSpan={2} className={head}>TRANSFER OUT</th>
                <th colSpan={2} className={head}>BALANCE CARRY FORWARD</th>
                <th rowSpan={2} className={head}>PREPARED BY</th>
              </tr>
              <tr>
                {[0, 1, 2, 3].map((i) => (
                  <QtyRemarkHeads key={i} head={head} />
                ))}
              </tr>
            </thead>
            <tbody>
              {page.lines.map(({ row, group, groupStart, showLead }, i) => {
                const q = mfgRowQuantities(row)
                const sep = groupStart ? "mfg-grp" : ""
                const lead = groupStart ? "mfg-grp" : i === 0 ? "" : "mfg-cont"
                return (
                  <tr key={`${group.key}|${row.batchNumber}`}>
                    <td className={`${cell} ${lead} font-bold`}>{showLead ? group.date : ""}</td>
                    <td className={`${cell} ${lead} font-bold uppercase`}>{showLead ? mfgSkuLabel(group.sku) : ""}</td>
                    <td className={`${cell} ${sep} font-bold uppercase`}>{row.batchNumber}</td>
                    <td className={`${cell} ${sep}`}>{row.productionDate}</td>
                    <td className={`${cell} ${sep}`}>{showMfgQty(q.opening)}</td>
                    <td className={`${cell} ${sep}`}></td>
                    <td className={`${cell} ${sep}`}>{showMfgQty(q.in)}</td>
                    <td className={`${cell} ${sep}`}></td>
                    <td className={`${cell} ${sep}`}>{showMfgQty(q.out)}</td>
                    <td className={`${cell} ${sep}`}></td>
                    <td className={`${cell} ${sep} font-bold`}>{showMfgQty(q.closing)}</td>
                    <td className={`${cell} ${sep}`}></td>
                    <td className={`${cell} ${sep}`} title={row.preparedBy}>{row.preparedBy}</td>
                  </tr>
                )
              })}
              {page.isLast && groups.length === 0 && (
                <tr>
                  <td colSpan={COLS} className={`${cell} italic text-gray-500`}>
                    No data for this month. Set opening stock if this is the first month.
                  </td>
                </tr>
              )}
              {Array.from({ length: page.blankRows }).map((_, i) => (
                <tr key={`blank-${i}`}>
                  {Array.from({ length: COLS }).map((__, c) => (
                    <td key={c} className={`${cell} ${i === 0 ? "mfg-grp" : ""}`}>&nbsp;</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>

          {page.isLast && (
            <div className="mt-6 print:mt-4 flex justify-end">
              <div className="w-64 text-center text-xs print:text-[9px]">
                <div className="font-bold uppercase text-left">Verified By:</div>
                <div className="h-14 print:h-12 flex items-end justify-center">
                  {signature && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={signature} alt="Verified signature" className="max-h-full max-w-full object-contain" />
                  )}
                </div>
                <div className="border-t border-black pt-1 font-bold uppercase min-h-[1.25rem]">
                  {verifierName || ""}
                </div>
              </div>
            </div>
          )}
        </section>
      ))}
    </div>
  )
}

/** The QTY (BOX) / REMARK (PALLET) pair under each quantity heading. */
function QtyRemarkHeads({ head }: { head: string }) {
  return (
    <>
      <th className={head}>QTY (BOX)</th>
      <th className={head}>REMARK (PALLET)</th>
    </>
  )
}
