"use client"

import { StandardGmpTableReportClient } from "@/components/forms/StandardGmpTableReportClient"

export default function LFCRReportClient({ records }: { records: any[] }) {
  return (
    <StandardGmpTableReportClient
      formType="lfcr"
      badge="SGMP/08/LFCR"
      title="LIGHTING FIXTURES CLEANING RECORDS"
      subtitle="View, print, and export lighting fixture cleaning records."
      recNo="SGMP/08/LFCR"
      issueNo="1/10/2022"
      revNo="2"
      effectiveDate="01/07/2026"
      records={records}
      dateField="date"
      searchPlaceholder="Search location, activity, checked by..."
      searchKeys={["cleaningLocation", "activityPerformed", "condition", "supervisedBy", "checkedBy"]}
      columns={[
        { key: "date", label: "Date", render: (r) => new Date(r.date).toLocaleDateString("en-GB") },
        { key: "cleaningLocation", label: "Cleaning Location" },
        { key: "activityPerformed", label: "Activity Performed" },
        { key: "condition", label: "Condition", align: "center" },
        { key: "nextCourseOfAction", label: "Next Course of Action" },
        { key: "supervisedBy", label: "Supervised By" },
        { key: "checkedBy", label: "Checked By" },
        { key: "verifiedBy", label: "Verified By", render: (r) => r.verifiedBy || "-" },
      ]}
    />
  )
}
