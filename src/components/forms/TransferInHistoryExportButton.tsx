"use client"

import { useState } from "react"
import { FileSpreadsheet } from "lucide-react"
import { TransferInExportModal } from "./TransferInExportModal"

export function TransferInHistoryExportButton() {
  const [isOpen, setIsOpen] = useState(false)

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="flex items-center bg-emerald-700/80 hover:bg-emerald-600 text-white border border-emerald-400/40 px-5 py-3 rounded-xl font-bold transition-colors shadow-lg cursor-pointer"
      >
        <FileSpreadsheet className="w-5 h-5 mr-2 text-emerald-200" />
        Export Excel
      </button>

      <TransferInExportModal isOpen={isOpen} onClose={() => setIsOpen(false)} />
    </>
  )
}
