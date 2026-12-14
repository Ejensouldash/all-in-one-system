"use client"

import { StandardGmpTableReportClient } from "@/components/forms/StandardGmpTableReportClient"

export default function MGLReportClient({ records }: { records: any[] }) {
  return (
    <StandardGmpTableReportClient
      formType="mgl"
      badge="SGMP/12/MGL"
      title="MONTHLY GLASS LOG RECORDS"
      subtitle="View, print, and export monthly glass inspection logs."
      recNo="SGMP/12/MGL"
      issueNo="1/10/2022"
      revNo="2"
      effectiveDate="01/07/2026"
      records={records}
      dateField="createdAt"
      searchPlaceholder="Search month, area, condition..."
      searchKeys={["inspectionMonth", "inspectionArea", "conditionOfGlass", "remarks", "checkedBy"]}
      columns={[
        { key: "inspectionMonth", label: "Inspection Month" },
        { key: "inspectionArea", label: "Inspection Area" },
        { key: "conditionOfGlass", label: "Condition of Glass" },
        { key: "remarks", label: "Remarks" },
        { key: "checkedBy", label: "Checked By" },
        { key: "verifiedBy", label: "Verified By", render: (r) => r.verifiedBy || "-" },
      ]}
    />
  )
}
