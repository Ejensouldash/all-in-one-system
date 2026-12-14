"use client"

import { StandardGmpTableReportClient } from "@/components/forms/StandardGmpTableReportClient"

export default function MWLReportClient({ records }: { records: any[] }) {
  return (
    <StandardGmpTableReportClient
      formType="mwl"
      badge="SGMP/13/MWL"
      title="MONTHLY WOOD LOG RECORDS"
      subtitle="View, print, and export monthly wood inspection logs."
      recNo="SGMP/13/MWL"
      issueNo="1/10/2022"
      revNo="2"
      effectiveDate="01/07/2026"
      records={records}
      dateField="createdAt"
      searchPlaceholder="Search month, area, condition..."
      searchKeys={["inspectionMonth", "inspectionArea", "conditionOfWood", "remarks", "checkedBy"]}
      columns={[
        { key: "inspectionMonth", label: "Inspection Month" },
        { key: "inspectionArea", label: "Inspection Area" },
        { key: "conditionOfWood", label: "Condition of Wood" },
        { key: "remarks", label: "Remarks" },
        { key: "checkedBy", label: "Checked By" },
        { key: "verifiedBy", label: "Verified By", render: (r) => r.verifiedBy || "-" },
      ]}
    />
  )
}
