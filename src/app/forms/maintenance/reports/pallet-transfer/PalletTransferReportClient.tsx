"use client"

import Link from "next/link"
import { Boxes } from "lucide-react"
import { StandardGmpTableReportClient } from "@/components/forms/StandardGmpTableReportClient"

export function PalletTransferReportClient({ records }: { records: any[] }) {
  return (
    <StandardGmpTableReportClient
      formType="pallet-transfer"
      badge="LOGISTICS & WAREHOUSE"
      title="PALLET TRANSFER LEDGER REPORT"
      subtitle="Returnable wooden pallet movement ledger (issue, return, damage, loss & adjustments)."
      recNo="PALLET-LEDGER"
      issueNo="1/10/2022"
      revNo="1"
      effectiveDate="01/07/2026"
      records={records}
      dateField="date"
      searchPlaceholder="Search transfer no, custodian, vehicle..."
      searchKeys={["transferNo", "movementType", "fromCustodian", "toCustodian", "vehicleNo", "driverName", "status"]}
      extraHeaderAction={
        <Link
          href="/forms/maintenance/pallet-transfer"
          className="inline-flex items-center px-3.5 py-2.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-black uppercase tracking-wider text-xs shadow-sm transition-colors"
        >
          <Boxes className="w-4 h-4 mr-1.5" /> Open Ledger
        </Link>
      }
      columns={[
        {
          key: "date",
          label: "Date",
          render: (r) => new Date(r.date).toLocaleDateString("en-GB"),
        },
        { key: "transferNo", label: "Transfer No" },
        { key: "movementType", label: "Movement" },
        { key: "fromCustodian", label: "From Custodian" },
        { key: "toCustodian", label: "To Custodian" },
        { key: "palletSummary", label: "Pallet Breakdown" },
        { key: "totalPallets", label: "Total Qty", align: "right" },
        { key: "vehicleNo", label: "Vehicle / Driver", render: (r) => `${r.vehicleNo} (${r.driverName})` },
        { key: "status", label: "Status", align: "center" },
        { key: "remarks", label: "Remarks" },
      ]}
    />
  )
}
