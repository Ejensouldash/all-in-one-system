"use client"

import React from "react"
import {
  formatIsoToDisplayDate,
  type ResolvedStfRecord,
} from "@/lib/gmp/finishedGoodsDistributionTypes"

interface StfDocumentSheetProps {
  record: ResolvedStfRecord
  compact?: boolean
}

export function StfDocumentSheet({ record, compact = false }: StfDocumentSheetProps) {
  return (
    <div
      className={`bg-white text-black font-serif border border-gray-300 print:border-0 mx-auto ${
        compact ? "p-5 max-w-[740px]" : "p-8 sm:p-10 max-w-[794px]"
      } print:p-[10mm] print:max-w-none print:w-full`}
      style={{ pageBreakInside: "avoid" }}
    >
      {/* Official Header Table matching Image 2 (SGMP/22/STF) */}
      <table className="w-full border-collapse border border-black text-[11px] leading-snug mb-8 font-sans">
        <tbody>
          <tr>
            <td
              rowSpan={4}
              className="border border-black p-3 text-center align-middle w-[24%]"
            >
              <img
                src="/assets/BubblesO2_Logo.png"
                alt="Bubbles O2"
                className="h-11 mx-auto object-contain"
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
      <div className="text-center mb-8">
        <h1 className="text-lg sm:text-xl font-bold uppercase tracking-wide text-black">
          STOCK TRANSFER FORM
        </h1>
      </div>

      {/* Metadata fields */}
      <div className="space-y-3 text-sm mb-8 max-w-md">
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
      <table className="w-full border-collapse border border-black text-xs sm:text-sm mb-12">
        <thead>
          <tr className="bg-gray-50 print:bg-transparent">
            <th className="border border-black py-2 px-2 text-center font-bold w-[10%]">
              ITEM
            </th>
            <th className="border border-black py-2 px-3 text-center font-bold w-[32%]">
              DESCRIPTIONS
            </th>
            <th className="border border-black py-2 px-3 text-center font-bold w-[34%]">
              PRODUCT BATCH NUMBER
            </th>
            <th className="border border-black py-2 px-3 text-center font-bold w-[24%]">
              QUANTITY
            </th>
          </tr>
        </thead>
        <tbody>
          {record.items.map((row) => (
            <tr key={row.sku} className="align-middle">
              <td className="border border-black py-5 px-2 text-center font-sans font-medium">
                {row.itemNo}
              </td>
              <td className="border border-black py-5 px-3 text-center font-medium leading-relaxed">
                <div>{row.line1}</div>
                <div>{row.line2}</div>
              </td>
              <td className="border border-black py-3 px-3 text-center font-sans font-semibold">
                {row.lines.length > 0 ? (
                  <div className="space-y-1">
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
              <td className="border border-black py-3 px-3 text-center font-sans font-semibold">
                {row.lines.length > 0 ? (
                  <div className="space-y-1">
                    {row.lines.map((line, idx) => (
                      <div key={idx} className="leading-snug">
                        {line.qty > 0 ? `${line.qty} BOX` : "-"}
                      </div>
                    ))}
                  </div>
                ) : (
                  <span className="text-gray-300 print:text-transparent">-</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Sender & Recipient Information Box with Digital Company Stamps (STF ONLY) */}
      <table className="w-full border-collapse border border-black text-xs">
        <thead>
          <tr>
            <th className="border border-black py-2 px-3 text-center font-bold w-1/2 leading-snug">
              SENDER INFORMATION
              <br />
              (BUBBLES O2 SDN BHD)
            </th>
            <th className="border border-black py-2 px-3 text-center font-bold w-1/2 leading-snug">
              RECIPIENT INFORMATION
              <br />
              (BUBBLES O2 MARKETING SDN BHD)
            </th>
          </tr>
        </thead>
        <tbody>
          {/* Company Stamp Row */}
          <tr>
            <td className="border border-black p-2.5 align-top h-32 relative">
              <div className="text-[11px] font-medium mb-1">Company stamp:</div>
              {record.showSenderStamp ? (
                <div className="flex items-center justify-center h-24">
                  <img
                    src="/assets/stamps/bo2sb-stamp.png"
                    alt="Bubbles O2 Sdn Bhd Digital Stamp"
                    className="h-24 w-auto object-contain mix-blend-multiply select-none"
                  />
                </div>
              ) : (
                <div className="h-24" />
              )}
            </td>
            <td className="border border-black p-2.5 align-top h-32 relative">
              <div className="text-[11px] font-medium mb-1">Company stamp:</div>
              {record.showRecipientStamp ? (
                <div className="flex items-center justify-center h-24">
                  <img
                    src="/assets/stamps/bomsb-stamp.png"
                    alt="Bubbles O2 Marketing Sdn Bhd Digital Stamp"
                    className="h-24 w-auto object-contain mix-blend-multiply select-none"
                  />
                </div>
              ) : (
                <div className="flex items-center justify-center h-24 text-[10px] font-sans text-gray-400 italic print:hidden">
                  Menunggu penerimaan Warehouse
                </div>
              )}
            </td>
          </tr>

          {/* Sender / Recipient Name & Signature Row */}
          <tr>
            <td className="border border-black p-2.5 align-top h-28">
              <div className="text-[11px] font-medium mb-1">Sender name &amp; signature:</div>
              <div className="flex flex-col items-center justify-center min-h-[72px]">
                {record.senderSignature ? (
                  <img
                    src={record.senderSignature}
                    alt={`Tandatangan ${record.senderName}`}
                    className="h-12 max-w-[180px] object-contain mix-blend-multiply"
                  />
                ) : (
                  <div className="h-10" />
                )}
                <div className="font-sans text-xs font-bold uppercase mt-1 text-center">
                  {record.senderName || ""}
                </div>
              </div>
            </td>
            <td className="border border-black p-2.5 align-top h-28">
              <div className="text-[11px] font-medium mb-1">Recipient name &amp; signature:</div>
              <div className="flex flex-col items-center justify-center min-h-[72px]">
                {record.recipientSignature ? (
                  <img
                    src={record.recipientSignature}
                    alt={`Tandatangan ${record.recipientName}`}
                    className="h-12 max-w-[180px] object-contain mix-blend-multiply"
                  />
                ) : (
                  <div className="h-10 flex items-center text-[10px] font-sans text-gray-400 italic print:hidden">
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
      <div className="mt-3 flex items-center justify-between text-[10px] font-sans text-gray-500">
        <span>Ref: {record.handoverNumber}</span>
        {record.remarks ? <span>Remarks: {record.remarks}</span> : <span />}
      </div>
    </div>
  )
}
