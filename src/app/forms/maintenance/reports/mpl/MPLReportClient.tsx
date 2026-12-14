"use client"

import { StandardGmpTableReportClient } from "@/components/forms/StandardGmpTableReportClient"

export default function MPLReportClient({ records }: { records: any[] }) {
  return (
    <StandardGmpTableReportClient
      formType="mpl"
      badge="SGMP/13/MPL"
      title="MONTHLY PLASTIC LOG RECORDS"
      subtitle="View, print, and export monthly plastic inspection logs."
      recNo="SGMP/13/MPL"
      issueNo="1/10/2022"
      revNo="2"
      effectiveDate="01/07/2026"
      records={records}
      dateField="createdAt"
      searchPlaceholder="Search month, area, condition..."
      searchKeys={["inspectionMonth", "inspectionArea", "conditionOfPlastic", "remarks", "checkedBy"]}
      columns={[
        { key: "inspectionMonth", label: "Inspection Month" },
        { key: "inspectionArea", label: "Inspection Area" },
        { key: "conditionOfPlastic", label: "Condition of Plastic" },
        { key: "remarks", label: "Remarks" },
        { key: "checkedBy", label: "Checked By" },
        { key: "verifiedBy", label: "Verified By", render: (r) => r.verifiedBy || "-" },
      ]}
    />
  )
}
