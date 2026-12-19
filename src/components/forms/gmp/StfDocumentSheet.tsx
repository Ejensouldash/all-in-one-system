"use client"

import React from "react"
import {
  formatIsoToDisplayDate,
  type ResolvedStfRecord,
  type StfBatchLine,
} from "@/lib/gmp/finishedGoodsDistributionTypes"

interface StfDocumentSheetProps {
  record: ResolvedStfRecord
  compact?: boolean
}

/**
 * How tightly the batch lines are set, so a form always prints on one A4 page.
 * - normal: up to 12 lines, the paper layout.
 * - compact: up to 24 lines, smaller type and rows.
 * - dense: a SKU with more than 4 lines lists "batch · qty" in a 3-column grid across both cells.
 * - ultra: past 60 lines, a 4-column grid in smaller type.
 * A daily form has had up to 58 lines (2/10/2026, 29 handovers), with 24 batches on one SKU.
 */
type StfDensity = "normal" | "compact" | "dense" | "ultra"

function getStfDensity(record: ResolvedStfRecord): StfDensity {
  const counts = record.items.map((row) => row.lines.length)
  const total = counts.reduce((sum, n) => sum + n, 0)
  const largest = Math.max(0, ...counts)
  if (total > 60) return "ultra"
  if (total > 24 || largest > 12) return "dense"
  if (total > 12) return "compact"
  return "normal"
}

const DENSITY_STYLES: Record<
  StfDensity,
  { table: string; descCell: string; lineCell: string; gridCols: string; gridText: string }
> = {
  normal: {
    table: "text-xs sm:text-sm print:text-[12px]",
    descCell: "py-4 print:py-2.5",
    lineCell: "py-3 print:py-2",
    gridCols: "grid-cols-3",
    gridText: "text-[11px]",
  },
  compact: {
    table: "text-[11px]",
    descCell: "py-2 print:py-1.5",
    lineCell: "py-1.5 print:py-1",
    gridCols: "grid-cols-3",
    gridText: "text-[10px]",
  },
  dense: {
    table: "text-[10.5px]",
    descCell: "py-1.5 print:py-1",
    lineCell: "py-1",
    gridCols: "grid-cols-3",
    gridText: "text-[10px]",
  },
  ultra: {
    table: "text-[10px]",
    descCell: "py-1",
    lineCell: "py-0.5",
    gridCols: "grid-cols-4",
    gridText: "text-[9px]",
  },
}

function formatQty(qty: number): string {
  return qty > 0 ? `${qty.toLocaleString("en-US")} BOX` : "-"
}

function BatchGrid({
  lines,
  gridCols,
  gridText,
  showUnit,
}: {
  lines: StfBatchLine[]
  gridCols: string
  gridText: string
  showUnit: boolean
}) {
  return (
    <div className={`grid ${gridCols} gap-x-3 gap-y-0.5 ${gridText} leading-tight`}>
      {lines.map((line, idx) => (
        <div key={idx} className="flex items-baseline justify-between gap-1.5 border-b border-dotted border-gray-300 last:border-b-0">
          <span className="font-semibold whitespace-nowrap">{line.batchNumber || "-"}</span>
          <span className="whitespace-nowrap tabular-nums">
            {line.qty > 0 ? (showUnit ? formatQty(line.qty) : line.qty.toLocaleString("en-US")) : "-"}
          </span>
        </div>
      ))}
    </div>
  )
}

export function StfDocumentSheet({ record, compact = false }: StfDocumentSheetProps) {
  const density = getStfDensity(record)
  const styles = DENSITY_STYLES[density]
  const gridMode = density === "dense" || density === "ultra"
  const refNumbers =
    record.handoverNumbers.length > 1 ? record.handoverNumbers.join(", ") : record.handoverNumber

  return (
    <div
      className={`stf-sheet bg-white text-black font-serif border border-gray-300 print:border-0 mx-auto ${
        compact ? "p-5 max-w-[740px]" : "p-8 sm:p-10 max-w-[794px]"
      } print:p-[8mm] print:max-w-none print:w-full print:h-[279mm] print:flex print:flex-col print:overflow-hidden`}
    >
      {/* One A4 page per form: fixed frame in print, signature block pinned to the bottom. */}
      <style>{`
        @media print {
          @page { size: A4 portrait; margin: 8mm; }
          .stf-sheet { box-sizing: border-box; break-inside: avoid; page-break-inside: avoid; }
          .stf-sheet table { break-inside: avoid; page-break-inside: avoid; }
          .stf-sheet thead { display: table-row-group; }
        }
      `}</style>

      {/* Official Header Table (SGMP/22/STF) */}
      <table className="w-full border-collapse border border-black text-[11px] leading-snug mb-8 print:mb-5 font-sans">
        <tbody>
          <tr>
            <td
              rowSpan={4}
              className="border border-black p-3 print:p-2 text-center align-middle w-[24%]"
            >
              <img
                src="/assets/BubblesO2_Logo.png"
                alt="Bubbles O2"
                className="h-11 print:h-10 mx-auto object-contain"
              />
            </td>
            <td className="border border-black px-2.5 py-1 font-bold text-[11px] w-[42%]">
              BUBBLES O2 SDN BHD
            </td>
            <td className="border border-black px-2 py-0.5 font-semibold w-[16%] whitespace-nowrap">
              Rec. No
            </td>
            <td className="border border-black px-2 py-0.5 font-semibold w-[18%] whitespace-nowrap">
              : SGMP/22/STF
            </td>
          </tr>
          <tr>
            <td rowSpan={3} className="border border-black px-2.5 py-1.5 align-top text-[10.5px] leading-snug">
              KOMPLEKS AL AMMAR
              <br />
              KG KANCHONG
              <br />
              71200, RANTAU
              <br />
              NEGERI SEMBILAN
            </td>
            <td className="border border-black px-2 py-0.5 font-semibold whitespace-nowrap">
              Issue No
            </td>
            <td className="border border-black px-2 py-0.5 whitespace-nowrap">
              : 1/10/2022
            </td>
          </tr>
          <tr>
            <td className="border border-black px-2 py-0.5 font-semibold whitespace-nowrap">
              Rev No
            </td>
            <td className="border border-black px-2 py-0.5 whitespace-nowrap">
              : 1
            </td>
          </tr>
          <tr>
            <td className="border border-black px-2 py-0.5 font-semibold whitespace-nowrap">
              Effective date
            </td>
            <td className="border border-black px-2 py-0.5 whitespace-nowrap">
              : 01/10/2025
            </td>
          </tr>
        </tbody>
      </table>

      {/* Title */}
      <div className="text-center mb-8 print:mb-4">
        <h1 className="text-lg sm:text-xl print:text-lg font-bold uppercase tracking-wide text-black">
          STOCK TRANSFER FORM
        </h1>
      </div>

      {/* Metadata fields */}
      <div className="space-y-3 print:space-y-2 text-sm print:text-[13px] mb-8 print:mb-5 max-w-md">
        <div className="flex items-baseline gap-2">
          <span className="font-semibold uppercase w-36 shrink-0">TRANSFER DATE:</span>
          <span className="font-sans font-semibold border-b border-dotted border-gray-400 flex-1 pb-0.5">
            {formatIsoToDisplayDate(record.transferDate)}
          </span>
        </div>
        <div className="flex items-baseline gap-2">
          <span className="font-semibold uppercase w-36 shrink-0">TRANSFER TO:</span>
          <span className="font-sans font-semibold border-b border-dotted border-gray-400 flex-1 pb-0.5 uppercase">
            {record.transferTo || "BOMSB"}
          </span>
        </div>
        <div className="flex items-baseline gap-2">
          <span className="font-semibold uppercase w-36 shrink-0">TIME:</span>
          <span className="font-sans font-semibold border-b border-dotted border-gray-400 flex-1 pb-0.5">
            {record.transferTime || "-"}
          </span>
        </div>
      </div>

      {/* Main 4-SKU Transfer Table */}
      <table className={`w-full border-collapse border border-black mb-12 print:mb-4 ${styles.table}`}>
        <thead>
          <tr className="bg-gray-50 print:bg-transparent">
            <th className="border border-black py-2 print:py-1.5 px-2 text-center font-bold w-[10%]">
              ITEM
            </th>
            <th className="border border-black py-2 print:py-1.5 px-3 text-center font-bold w-[32%]">
              DESCRIPTIONS
            </th>
            <th className="border border-black py-2 print:py-1.5 px-3 text-center font-bold w-[34%]">
              PRODUCT BATCH NUMBER
            </th>
            <th className="border border-black py-2 print:py-1.5 px-3 text-center font-bold w-[24%]">
              QUANTITY{density === "ultra" ? " (BOX)" : ""}
            </th>
          </tr>
        </thead>
        <tbody>
          {record.items.map((row) => {
            const useGrid = gridMode && row.lines.length > 4
            return (
              <tr key={row.sku} className="align-middle">
                <td className={`border border-black px-2 text-center font-sans font-medium ${styles.descCell}`}>
                  {row.itemNo}
                </td>
                <td className={`border border-black px-3 text-center font-medium leading-snug ${styles.descCell}`}>
                  <div>{row.line1}</div>
                  <div>{row.line2}</div>
                </td>
                {useGrid ? (
                  <td colSpan={2} className={`border border-black px-2 font-sans ${styles.lineCell}`}>
                    <BatchGrid
                      lines={row.lines}
                      gridCols={styles.gridCols}
                      gridText={styles.gridText}
                      showUnit={density !== "ultra"}
                    />
                  </td>
                ) : (
                  <>
                    <td className={`border border-black px-3 text-center font-sans font-semibold ${styles.lineCell}`}>
                      {row.lines.length > 0 ? (
                        <div className="space-y-0.5">
                          {row.lines.map((line, idx) => (
                            <div key={idx} className="leading-snug">
                              {line.batchNumber || "-"}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <span className="text-gray-300 print:text-transparent">-</span>
                      )}
                    </td>
                    <td className={`border border-black px-3 text-center font-sans font-semibold ${styles.lineCell}`}>
                      {row.lines.length > 0 ? (
                        <div className="space-y-0.5">
                          {row.lines.map((line, idx) => (
                            <div key={idx} className="leading-snug">
                              {density === "ultra"
                                ? line.qty > 0
                                  ? line.qty.toLocaleString("en-US")
                                  : "-"
                                : formatQty(line.qty)}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <span className="text-gray-300 print:text-transparent">-</span>
                      )}
                    </td>
                  </>
                )}
              </tr>
            )
          })}
        </tbody>
      </table>

      {/* Sender & Recipient Information Box with Digital Company Stamps (STF ONLY) */}
      <table className="w-full border-collapse border border-black text-xs print:mt-auto">
        <thead>
          <tr>
            <th className="border border-black py-2 print:py-1.5 px-3 text-center font-bold w-1/2 leading-snug">
              SENDER INFORMATION
              <br />
              (BUBBLES O2 SDN BHD)
            </th>
            <th className="border border-black py-2 print:py-1.5 px-3 text-center font-bold w-1/2 leading-snug">
              RECIPIENT INFORMATION
              <br />
              (BUBBLES O2 MARKETING SDN BHD)
            </th>
          </tr>
        </thead>
        <tbody>
          {/* Company Stamp Row */}
          <tr>
            <td className="border border-black p-2.5 print:p-2 align-top h-32 print:h-[30mm] relative">
              <div className="text-[11px] font-medium mb-1">Company stamp:</div>
              {record.showSenderStamp ? (
                <div className="flex items-center justify-center h-24 print:h-[22mm]">
                  <img
                    src="/assets/stamps/bo2sb-stamp.png"
                    alt="Bubbles O2 Sdn Bhd Digital Stamp"
                    className="h-24 print:h-[22mm] w-auto object-contain mix-blend-multiply select-none"
                  />
                </div>
              ) : (
                <div className="h-24 print:h-[22mm]" />
              )}
            </td>
            <td className="border border-black p-2.5 print:p-2 align-top h-32 print:h-[30mm] relative">
              <div className="text-[11px] font-medium mb-1">Company stamp:</div>
              {record.showRecipientStamp ? (
                <div className="flex items-center justify-center h-24 print:h-[22mm]">
                  <img
                    src="/assets/stamps/bomsb-stamp.png"
                    alt="Bubbles O2 Marketing Sdn Bhd Digital Stamp"
                    className="h-24 print:h-[22mm] w-auto object-contain mix-blend-multiply select-none"
                  />
                </div>
              ) : (
                <div className="flex items-center justify-center h-24 print:h-[22mm] text-[10px] font-sans text-gray-400 italic print:hidden">
                  {record.status === "PARTIAL"
                    ? `Diterima ${record.receivedCount}/${record.handoverIds.length} handover`
                    : "Menunggu penerimaan Warehouse"}
                </div>
              )}
            </td>
          </tr>

          {/* Sender / Recipient Name & Signature Row */}
          <tr>
            <td className="border border-black p-2.5 print:p-2 align-top h-28 print:h-[24mm]">
              <div className="text-[11px] font-medium mb-1">Sender name &amp; signature:</div>
              <div className="flex flex-col items-center justify-center min-h-[72px] print:min-h-[16mm]">
                {record.senderSignature ? (
                  <img
                    src={record.senderSignature}
                    alt={`Tandatangan ${record.senderName}`}
                    className="h-12 print:h-[11mm] max-w-[180px] object-contain mix-blend-multiply"
                  />
                ) : (
                  <div className="h-10 print:h-[9mm]" />
                )}
                <div className="font-sans text-xs font-bold uppercase mt-1 text-center">
                  {record.senderName || ""}
                </div>
              </div>
            </td>
            <td className="border border-black p-2.5 print:p-2 align-top h-28 print:h-[24mm]">
              <div className="text-[11px] font-medium mb-1">Recipient name &amp; signature:</div>
              <div className="flex flex-col items-center justify-center min-h-[72px] print:min-h-[16mm]">
                {record.recipientSignature ? (
                  <img
                    src={record.recipientSignature}
                    alt={`Tandatangan ${record.recipientName}`}
                    className="h-12 print:h-[11mm] max-w-[180px] object-contain mix-blend-multiply"
                  />
                ) : (
                  <div className="h-10 print:h-[9mm] flex items-center text-[10px] font-sans text-gray-400 italic print:hidden">
                    Belum diterima
                  </div>
                )}
                <div className="font-sans text-xs font-bold uppercase mt-1 text-center">
                  {record.recipientName || ""}
                </div>
              </div>
            </td>
          </tr>
        </tbody>
      </table>

      {/* Reference Footer (subtle) */}
      <div className="mt-3 print:mt-2 flex items-start justify-between gap-4 text-[10px] print:text-[9px] leading-snug font-sans text-gray-500">
        <span>Ref: {refNumbers}</span>
        {record.remarks ? <span className="shrink-0 max-w-[45%] text-right">Remarks: {record.remarks}</span> : <span />}
      </div>
    </div>
  )
}
