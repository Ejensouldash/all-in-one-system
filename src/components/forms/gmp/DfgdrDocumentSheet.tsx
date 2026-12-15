"use client"

import React from "react"
import {
  DFGDR_SKU_COLUMNS,
  formatIsoToDisplayDate,
  type ResolvedDfgdrDay,
} from "@/lib/gmp/finishedGoodsDistributionTypes"

interface DfgdrDocumentSheetProps {
  day: ResolvedDfgdrDay
  minRows?: number
}

export function DfgdrDocumentSheet({ day, minRows = 16 }: DfgdrDocumentSheetProps) {
  const rows = day.rows
  const padCount = Math.max(0, minRows - rows.length)
  const activeSpan = Math.max(rows.length, 1)

  return (
    <div
      className="bg-white text-black font-sans border border-gray-300 print:border-0 p-6 sm:p-8 print:p-[8mm] w-full"
      style={{ pageBreakInside: "avoid" }}
    >
      {/* Official Landscape Header matching Image 1 (SGMP/22/DFGDR) */}
      <table className="w-full border-collapse border border-black text-[10px] leading-tight mb-3">
        <tbody>
          <tr>
            <td
              rowSpan={4}
              className="border border-black p-2 text-center align-middle w-[22%]"
            >
              <img
                src="/assets/BubblesO2_Logo.png"
                alt="Bubbles O2"
                className="h-9 mx-auto object-contain"
              />
            </td>
            <td
              rowSpan={4}
              className="border border-black px-3 py-1.5 align-middle w-[46%] text-[10px] leading-snug"
            >
              <div className="font-bold">BUBBLES O2 SDN BHD</div>
              <div>KOMPLEKS AL AMMAR</div>
              <div>KG KANCHONG</div>
              <div>71200, RANTAU</div>
              <div>NEGERI SEMBILAN</div>
            </td>
            <td className="border border-black px-2 py-0.5 font-semibold w-[14%] whitespace-nowrap">
              Rec. No
            </td>
            <td className="border border-black px-2 py-0.5 font-semibold w-[18%] whitespace-nowrap">
              : SGMP/22/DFGDR
            </td>
          </tr>
          <tr>
            <td className="border border-black px-2 py-0.5 font-semibold whitespace-nowrap">
              Issue No
            </td>
            <td className="border border-black px-2 py-0.5 whitespace-nowrap">
              : 1/10/22
            </td>
          </tr>
          <tr>
            <td className="border border-black px-2 py-0.5 font-semibold whitespace-nowrap">
              Rev. No
            </td>
            <td className="border border-black px-2 py-0.5 whitespace-nowrap">
              : 1
            </td>
          </tr>
          <tr>
            <td className="border border-black px-2 py-0.5 font-semibold whitespace-nowrap">
              Effective Date
            </td>
            <td className="border border-black px-2 py-0.5 whitespace-nowrap">
              : 12/4/23
            </td>
          </tr>
        </tbody>
      </table>

      {/* Title & Distribution Date */}
      <div className="mb-2.5">
        <h1 className="text-sm font-black uppercase tracking-wide underline decoration-1 underline-offset-2">
          DAILY FINISHED GOODS DISTRIBUTION RECORDS
        </h1>
        <div className="mt-1 text-xs font-bold flex items-center gap-2">
          <span>DISTRIBUTION DATE :</span>
          <span className="inline-block min-w-[140px] border-b border-black px-2 font-black tracking-wide">
            {formatIsoToDisplayDate(day.distributionDate)}
          </span>
        </div>
      </div>

      {/* Main Landscape Table matching Image 1 */}
      <table className="w-full border-collapse border border-black text-[10px]">
        <thead>
          <tr className="bg-gray-100 print:bg-gray-100">
            <th
              colSpan={4}
              className="border border-black py-1 px-1 text-center font-bold uppercase"
            >
              TYPE OF FINISHED GOODS
            </th>
            <th
              colSpan={2}
              className="border border-black py-1 px-1 text-center font-bold uppercase"
            >
              QUANTITY
            </th>
            <th
              rowSpan={2}
              className="border border-black py-1 px-2 text-center font-bold uppercase w-[12%]"
            >
              BATCH NUMBER
            </th>
            <th
              rowSpan={2}
              className="border border-black py-1 px-2 text-center font-bold uppercase w-[11%]"
            >
              DESTINATION
            </th>
            <th
              colSpan={2}
              className="border border-black py-1 px-1 text-center font-bold uppercase"
            >
              METHOD DISTRIBUTION
            </th>
            <th
              rowSpan={2}
              className="border border-black py-1 px-1 text-center font-bold uppercase w-[9%]"
            >
              PREPARED BY
            </th>
            <th
              rowSpan={2}
              className="border border-black py-1 px-1 text-center font-bold uppercase w-[9%]"
            >
              VERIFIED BY
            </th>
          </tr>
          <tr className="bg-gray-100 print:bg-gray-100 text-[9px]">
            {DFGDR_SKU_COLUMNS.map((col) => (
              <th
                key={col.key}
                className="border border-black py-1 px-1 text-center font-bold w-[6.5%] whitespace-nowrap"
              >
                {col.label}
              </th>
            ))}
            <th className="border border-black py-1 px-1 text-center font-bold w-[6%]">
              BOX
            </th>
            <th className="border border-black py-1 px-1 text-center font-bold w-[10%]">
              REMARKS
            </th>
            <th className="border border-black py-1 px-1 text-center font-bold w-[7.5%] leading-tight">
              INTERNAL
              <br />
              VEHICLE NO
            </th>
            <th className="border border-black py-1 px-1 text-center font-bold w-[7.5%] leading-tight">
              EXTERNAL
              <br />
              VEHICLE NO
            </th>
          </tr>
        </thead>

        <tbody>
          {rows.length === 0 ? (
            <tr className="h-8">
              <td colSpan={10} className="border border-black text-center text-gray-400 italic py-3">
                Tiada rekod pengeluaran / pengedaran bagi tarikh ini.
              </td>
              <td className="border border-black p-1 text-center align-middle">
                <SignatureCell name={day.preparedBy} signature={day.preparedSignature} />
              </td>
              <td className="border border-black p-1 text-center align-middle">
                <SignatureCell name={day.verifiedBy} signature={day.verifiedSignature} />
              </td>
            </tr>
          ) : (
            rows.map((row, idx) => (
              <tr key={row.rowKey} className="h-[26px]">
                {DFGDR_SKU_COLUMNS.map((col) => (
                  <td
                    key={col.key}
                    className="border border-black text-center font-black text-xs align-middle"
                  >
                    {row.sku === col.key ? "/" : ""}
                  </td>
                ))}
                <td className="border border-black px-1.5 text-center font-bold align-middle">
                  {row.qtyBox}
                </td>
                <td className="border border-black px-1.5 text-center font-semibold uppercase align-middle">
                  {row.remarks || ""}
                </td>
                <td className="border border-black px-1.5 text-center font-semibold align-middle whitespace-nowrap">
                  {row.batchNumber}
                </td>
                <td className="border border-black px-1.5 text-center font-bold uppercase align-middle">
                  {row.destination || "BOMSB"}
                </td>
                <td className="border border-black px-1 text-center align-middle uppercase">
                  {row.internalVehicleNo || ""}
                </td>
                <td className="border border-black px-1 text-center align-middle uppercase">
                  {row.externalVehicleNo || ""}
                </td>

                {/* Prepared By & Verified By span across active data rows — Signatures ONLY (NO stamps) */}
                {idx === 0 && (
                  <>
                    <td
                      rowSpan={activeSpan}
                      className="border border-black p-1.5 text-center align-middle"
                    >
                      <SignatureCell
                        name={day.preparedBy}
                        signature={day.preparedSignature}
                      />
                    </td>
                    <td
                      rowSpan={activeSpan}
                      className="border border-black p-1.5 text-center align-middle"
                    >
                      <SignatureCell
                        name={day.verifiedBy}
                        signature={day.verifiedSignature}
                      />
                    </td>
                  </>
                )}
              </tr>
            ))
          )}

          {/* Blank padding rows to match physical A4 landscape form */}
          {Array.from({ length: padCount }).map((_, idx) => (
            <tr key={`pad-${idx}`} className="h-[24px]">
              <td className="border border-black">&nbsp;</td>
              <td className="border border-black">&nbsp;</td>
              <td className="border border-black">&nbsp;</td>
              <td className="border border-black">&nbsp;</td>
              <td className="border border-black">&nbsp;</td>
              <td className="border border-black">&nbsp;</td>
              <td className="border border-black">&nbsp;</td>
              <td className="border border-black">&nbsp;</td>
              <td className="border border-black">&nbsp;</td>
              <td className="border border-black">&nbsp;</td>
              <td className="border border-black">&nbsp;</td>
              <td className="border border-black">&nbsp;</td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Summary Footer (subtle) */}
      <div className="mt-2 flex items-center justify-between text-[9.5px] text-gray-600">
        <div>
          Total Rows: <strong>{rows.length}</strong> &nbsp;|&nbsp; Total Quantity:{" "}
          <strong>{day.totalBoxes.toLocaleString()} BOX</strong>
          {day.handoverNumbers.length > 0 && (
            <>
              {" "}
              &nbsp;|&nbsp; Source Handover: <strong>{day.handoverNumbers.join(", ")}</strong>
            </>
          )}
        </div>
        {day.remarks && <div>Note: {day.remarks}</div>}
      </div>
    </div>
  )
}

function SignatureCell({
  name,
  signature,
}: {
  name: string | null
  signature: string | null
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-1 min-h-[42px]">
      {signature ? (
        <img
          src={signature}
          alt={name || "Signature"}
          className="max-h-12 max-w-[95px] object-contain mix-blend-multiply"
        />
      ) : null}
      {name ? (
        <span className="text-[9px] font-bold uppercase leading-tight text-center break-words">
          {name}
        </span>
      ) : (
        <span className="text-[9px] text-gray-300 print:hidden">Pending</span>
      )}
    </div>
  )
}
