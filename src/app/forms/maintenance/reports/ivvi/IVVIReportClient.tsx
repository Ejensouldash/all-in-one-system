"use client"

import { StandardGmpTableReportClient } from "@/components/forms/StandardGmpTableReportClient"

export function IVVIReportClient({ data }: { data: any[]; userRole?: string }) {
  return (
    <StandardGmpTableReportClient
      formType="ivvi"
      badge="SGMP/14/IVVI"
      title="INCOMING VEHICLE VISUAL INSPECTION RECORDS"
      subtitle="View, print, and export incoming vehicle inspection logs."
      recNo="SGMP/14/IVVI"
      issueNo="1/10/2022"
      revNo="2"
      effectiveDate="01/07/2026"
      records={data}
      dateField="date"
      searchPlaceholder="Search vehicle no, company, product..."
      searchKeys={["vehicleNo", "companyName", "purpose", "product", "checkedBy"]}
      columns={[
        { key: "date", label: "Date", render: (r) => new Date(r.date).toLocaleDateString("en-GB") },
        { key: "vehicleNo", label: "Vehicle No", render: (r) => <span className="font-bold uppercase">{r.vehicleNo}</span> },
        { key: "companyName", label: "Company Name" },
        { key: "purpose", label: "Purpose" },
        { key: "product", label: "Product" },
        {
          key: "visualInspection",
          label: "Visual Inspection",
          align: "center",
          render: (r) =>
            r.visualInspection ? (
              <span className="font-bold text-emerald-700">OK</span>
            ) : (
              <span className="font-bold text-red-700">NOT OK{r.reason ? ` (${r.reason})` : ""}</span>
            ),
        },
        { key: "checkedBy", label: "Checked By" },
        { key: "verifiedBy", label: "Verified By", render: (r) => r.verifiedBy || "-" },
      ]}
    />
  )
}
