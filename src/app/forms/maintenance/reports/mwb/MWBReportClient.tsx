"use client"

import { StandardGmpTableReportClient } from "@/components/forms/StandardGmpTableReportClient"

export default function MWBReportClient({ records }: { records: any[] }) {
  return (
    <StandardGmpTableReportClient
      formType="mwb"
      badge="SGMP/13/MWB"
      title="MONTHLY WOOD BREAKAGE RECORDS"
      subtitle="View, print, and export monthly wood breakage logs."
      recNo="SGMP/13/MWB"
      issueNo="1/10/2022"
      revNo="2"
      effectiveDate="01/07/2026"
      records={records}
      dateField="createdAt"
      searchPlaceholder="Search month, area, cause..."
      searchKeys={["inspectionMonth", "areaOfInterest", "causedBy", "nextCourseOfAction", "remarks", "checkedBy"]}
      columns={[
        { key: "inspectionMonth", label: "Inspection Month" },
        { key: "areaOfInterest", label: "Area of Interest" },
        { key: "causedBy", label: "Caused By" },
        { key: "nextCourseOfAction", label: "Next Course of Action" },
        { key: "remarks", label: "Remarks" },
        { key: "checkedBy", label: "Checked By" },
        { key: "verifiedBy", label: "Verified By", render: (r) => r.verifiedBy || "-" },
      ]}
    />
  )
}
