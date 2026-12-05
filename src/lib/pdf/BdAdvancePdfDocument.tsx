/* eslint-disable jsx-a11y/alt-text */
import React from "react"
import { Document, Page, Text, View, Image, StyleSheet } from "@react-pdf/renderer"
import { BD_COMPANY_ENTITIES, type BdCompanyEntityCode } from "@/lib/business-development/constants"

export type BdAdvancePdfData = {
  referenceNo: string
  companyEntity: string
  submissionMode: string
  requesterName: string
  staffNo?: string | null
  icNo?: string | null
  phone?: string | null
  position?: string | null
  division?: string | null
  department: string
  deptCode?: string | null
  eventName?: string | null
  destination: string
  activityDateFrom: string
  activityDateTo: string
  personLabel?: string | null
  accommodationAmount: number
  mealAllowanceTotal: number
  tollParkingAmount: number
  petrolDieselAmount: number
  sampleAllocationAmount: number
  otherAmount: number
  totalAmount: number
  requiresCooApproval: boolean
  remarks?: string | null
  status: string
  submittedAt: string
  requesterSignature?: string | null
  hodApproverName?: string | null
  hodSignature?: string | null
  hodApprovedAt?: string | null
  cooApproverName?: string | null
  cooSignature?: string | null
  cooApprovedAt?: string | null
  financeProcessorName?: string | null
  financeProcessedAt?: string | null
  cashReceivedBy?: string | null
  cashReceivedAt?: string | null
  participants: Array<{
    staffName: string
    dailyRate: number
    daysCount: number
    amount: number
    remarks?: string | null
  }>
  logoUrl?: string
}

const styles = StyleSheet.create({
  page: {
    padding: 28,
    fontSize: 9,
    fontFamily: "Helvetica",
    color: "#0f172a",
    backgroundColor: "#ffffff",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderBottomWidth: 2,
    borderBottomColor: "#0284c7",
    paddingBottom: 10,
    marginBottom: 12,
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  logo: {
    width: 36,
    height: 36,
    objectFit: "contain",
  },
  companyName: {
    fontSize: 13,
    fontFamily: "Helvetica-Bold",
    color: "#0f172a",
  },
  docSubtitle: {
    fontSize: 8.5,
    fontFamily: "Helvetica-Bold",
    color: "#0284c7",
    marginTop: 2,
    letterSpacing: 0.6,
  },
  metaBox: {
    alignItems: "flex-end",
  },
  badge: {
    backgroundColor: "#e0f2fe",
    color: "#0369a1",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
    fontSize: 8,
    fontFamily: "Helvetica-Bold",
    marginBottom: 4,
  },
  metaText: {
    fontSize: 8,
    color: "#475569",
    marginTop: 1,
  },
  infoGrid: {
    borderWidth: 1,
    borderColor: "#cbd5e1",
    marginBottom: 12,
  },
  infoRow: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: "#cbd5e1",
  },
  infoRowLast: {
    flexDirection: "row",
  },
  infoLabel: {
    width: "16%",
    backgroundColor: "#f8fafc",
    padding: 5,
    fontFamily: "Helvetica-Bold",
    fontSize: 8,
    borderRightWidth: 1,
    borderRightColor: "#cbd5e1",
    color: "#334155",
  },
  infoValue: {
    width: "34%",
    padding: 5,
    fontSize: 8.5,
    borderRightWidth: 1,
    borderRightColor: "#cbd5e1",
  },
  infoValueRight: {
    width: "34%",
    padding: 5,
    fontSize: 8.5,
  },
  sectionTitle: {
    fontSize: 9.5,
    fontFamily: "Helvetica-Bold",
    color: "#0f172a",
    marginBottom: 5,
    marginTop: 4,
  },
  table: {
    borderWidth: 1,
    borderColor: "#cbd5e1",
    marginBottom: 12,
  },
  tableHead: {
    flexDirection: "row",
    backgroundColor: "#0f172a",
    color: "#ffffff",
    fontFamily: "Helvetica-Bold",
    fontSize: 8.5,
  },
  thNo: { width: "8%", padding: 6, borderRightWidth: 1, borderRightColor: "#334155" },
  thDetails: { width: "72%", padding: 6, borderRightWidth: 1, borderRightColor: "#334155" },
  thAmount: { width: "20%", padding: 6, textAlign: "right" },
  bannerRow: {
    backgroundColor: "#f0f9ff",
    padding: 6,
    borderBottomWidth: 1,
    borderBottomColor: "#cbd5e1",
  },
  bannerText: {
    fontSize: 8.5,
    fontFamily: "Helvetica-Bold",
    color: "#0369a1",
  },
  tr: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  tdNo: { width: "8%", padding: 5, borderRightWidth: 1, borderRightColor: "#e2e8f0" },
  tdDetails: { width: "72%", padding: 5, borderRightWidth: 1, borderRightColor: "#e2e8f0" },
  tdAmount: { width: "20%", padding: 5, textAlign: "right", fontFamily: "Helvetica-Bold" },
  remarksBox: {
    backgroundColor: "#fffbeb",
    padding: 7,
    borderBottomWidth: 1,
    borderBottomColor: "#cbd5e1",
  },
  remarksText: {
    fontSize: 8,
    color: "#92400e",
    lineHeight: 1.4,
  },
  totalRow: {
    flexDirection: "row",
    backgroundColor: "#e0f2fe",
  },
  totalLabel: {
    width: "80%",
    padding: 7,
    textAlign: "right",
    fontFamily: "Helvetica-Bold",
    fontSize: 9.5,
    borderRightWidth: 1,
    borderRightColor: "#cbd5e1",
  },
  totalValue: {
    width: "20%",
    padding: 7,
    textAlign: "right",
    fontFamily: "Helvetica-Bold",
    fontSize: 10,
    color: "#0f172a",
  },
  termsBox: {
    borderWidth: 1,
    borderColor: "#cbd5e1",
    padding: 8,
    marginBottom: 12,
    backgroundColor: "#f8fafc",
  },
  termItem: {
    fontSize: 8,
    color: "#334155",
    marginBottom: 3,
  },
  sigGrid: {
    flexDirection: "row",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    marginBottom: 10,
  },
  sigCol: {
    flex: 1,
    borderRightWidth: 1,
    borderRightColor: "#cbd5e1",
  },
  sigColLast: {
    flex: 1,
  },
  sigHead: {
    backgroundColor: "#0f172a",
    color: "#ffffff",
    padding: 5,
    fontSize: 8,
    fontFamily: "Helvetica-Bold",
  },
  sigBody: {
    padding: 7,
    minHeight: 74,
    justifyContent: "space-between",
  },
  sigImage: {
    height: 30,
    width: 90,
    objectFit: "contain",
    marginBottom: 4,
  },
  sigLine: {
    fontSize: 7.5,
    color: "#334155",
    marginTop: 2,
  },
  accountsBox: {
    borderWidth: 1,
    borderColor: "#cbd5e1",
  },
  accountsHead: {
    backgroundColor: "#f1f5f9",
    padding: 5,
    fontSize: 8,
    fontFamily: "Helvetica-Bold",
    borderBottomWidth: 1,
    borderBottomColor: "#cbd5e1",
  },
  accountsRow: {
    flexDirection: "row",
  },
  accountsCell: {
    flex: 1,
    padding: 6,
    fontSize: 8,
    borderRightWidth: 1,
    borderRightColor: "#cbd5e1",
  },
  accountsCellLast: {
    flex: 1,
    padding: 6,
    fontSize: 8,
  },
  footer: {
    position: "absolute",
    bottom: 18,
    left: 28,
    right: 28,
    flexDirection: "row",
    justifyContent: "space-between",
    fontSize: 7.5,
    color: "#64748b",
    borderTopWidth: 1,
    borderTopColor: "#e2e8f0",
    paddingTop: 5,
  },
})

function rm(val: number) {
  return Number(val || 0).toLocaleString("en-MY", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

export function BdAdvancePdfDocument({ data }: { data: BdAdvancePdfData }) {
  const entity =
    BD_COMPANY_ENTITIES[(data.companyEntity as BdCompanyEntityCode) || "BOMSB"] ||
    BD_COMPANY_ENTITIES.BOMSB

  const expenseRows: Array<{ no: string; label: string; amount: number }> = []
  let idx = 1

  if (data.submissionMode === "TEAM_EVENT" && data.participants.length > 0) {
    data.participants.forEach((p, pIdx) => {
      expenseRows.push({
        no: pIdx === 0 ? String(idx++) : "",
        label:
          pIdx === 0
            ? `MEAL ALLOWANCE: ${p.staffName} (RM${p.dailyRate} x ${p.daysCount} DAYS)${p.remarks ? ` — ${p.remarks}` : ""}`
            : `${p.staffName} (RM${p.dailyRate} x ${p.daysCount} DAYS)${p.remarks ? ` — ${p.remarks}` : ""}`,
        amount: p.amount,
      })
    })
  } else if (data.mealAllowanceTotal > 0) {
    expenseRows.push({
      no: String(idx++),
      label: "MEAL ALLOWANCE",
      amount: data.mealAllowanceTotal,
    })
  }

  if (data.accommodationAmount > 0) {
    expenseRows.push({
      no: String(idx++),
      label: "ACCOMMODATION / HOTEL",
      amount: data.accommodationAmount,
    })
  }
  if (data.tollParkingAmount > 0 || data.petrolDieselAmount > 0) {
    const parts = [
      data.tollParkingAmount > 0 ? `TOLL / PARKING: RM ${rm(data.tollParkingAmount)}` : "",
      data.petrolDieselAmount > 0 ? `PETROL / DIESEL: RM ${rm(data.petrolDieselAmount)}` : "",
    ]
      .filter(Boolean)
      .join(" | ")
    expenseRows.push({
      no: String(idx++),
      label: `TOLL | PARKING | PETROL (${parts})`,
      amount: data.tollParkingAmount + data.petrolDieselAmount,
    })
  }
  if (data.sampleAllocationAmount > 0) {
    expenseRows.push({
      no: String(idx++),
      label: "SAMPLE PURCHASE ALLOCATION (SUBJECT TO COO APPROVAL)",
      amount: data.sampleAllocationAmount,
    })
  }
  if (data.otherAmount > 0) {
    expenseRows.push({
      no: String(idx++),
      label: "OTHER ALLOCATED EXPENSES",
      amount: data.otherAmount,
    })
  }

  return (
    <Document>
      <Page size="A4" orientation="portrait" style={styles.page}>
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.brandRow}>
            {data.logoUrl ? <Image src={data.logoUrl} style={styles.logo} /> : null}
            <View>
              <Text style={styles.companyName}>{entity.legalName}</Text>
              <Text style={styles.docSubtitle}>ADVANCE FORM — SYSTEM RECORD</Text>
            </View>
          </View>
          <View style={styles.metaBox}>
            <Text style={styles.badge}>{data.eventName || data.referenceNo}</Text>
            <Text style={styles.metaText}>Ref No.: {data.referenceNo}</Text>
            <Text style={styles.metaText}>Tarikh Permohonan: {data.submittedAt}</Text>
            {data.staffNo ? <Text style={styles.metaText}>Staff No.: {data.staffNo}</Text> : null}
          </View>
        </View>

        {/* Staff Information Grid */}
        <View style={styles.infoGrid}>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>NAME</Text>
            <Text style={styles.infoValue}>{data.requesterName.toUpperCase()}</Text>
            <Text style={styles.infoLabel}>STAFF NO.</Text>
            <Text style={styles.infoValueRight}>{data.staffNo || "-"}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>POSITION</Text>
            <Text style={styles.infoValue}>{data.position || "BUSINESS DEVELOPMENT"}</Text>
            <Text style={styles.infoLabel}>DIVISION</Text>
            <Text style={styles.infoValueRight}>{data.division || "BUSINESS DEVELOPMENT"}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>NRIC NO.</Text>
            <Text style={styles.infoValue}>{data.icNo || "-"}</Text>
            <Text style={styles.infoLabel}>DEPARTMENT</Text>
            <Text style={styles.infoValueRight}>{data.department}</Text>
          </View>
          <View style={styles.infoRowLast}>
            <Text style={styles.infoLabel}>TEL NO.</Text>
            <Text style={styles.infoValue}>{data.phone || "-"}</Text>
            <Text style={styles.infoLabel}>DEPT. CODE</Text>
            <Text style={styles.infoValueRight}>{data.deptCode || data.department}</Text>
          </View>
        </View>

        {/* Section A */}
        <Text style={styles.sectionTitle}>A. REQUEST FOR ADVANCE</Text>
        <View style={styles.table}>
          <View style={styles.tableHead}>
            <Text style={styles.thNo}>NO</Text>
            <Text style={styles.thDetails}>DETAILS OF ADVANCE</Text>
            <Text style={styles.thAmount}>AMOUNT (RM)</Text>
          </View>
          <View style={styles.bannerRow}>
            <Text style={styles.bannerText}>
              DATE: {data.activityDateFrom} – {data.activityDateTo} | PLACE: {data.destination.toUpperCase()} | PERSON:{" "}
              {(data.personLabel || data.requesterName).toUpperCase()}
            </Text>
          </View>

          {expenseRows.map((row, rIdx) => (
            <View key={rIdx} style={styles.tr}>
              <Text style={styles.tdNo}>{row.no}</Text>
              <Text style={styles.tdDetails}>{row.label}</Text>
              <Text style={styles.tdAmount}>{rm(row.amount)}</Text>
            </View>
          ))}

          {data.remarks ? (
            <View style={styles.remarksBox}>
              <Text style={styles.remarksText}>REMARKS: {data.remarks}</Text>
            </View>
          ) : null}

          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>TOTAL (RM)</Text>
            <Text style={styles.totalValue}>{rm(data.totalAmount)}</Text>
          </View>
        </View>

        {/* Section B */}
        <Text style={styles.sectionTitle}>B. TERMS AND CONDITIONS</Text>
        <View style={styles.termsBox}>
          <Text style={styles.termItem}>
            1. I am responsible for the advance taken and will submit the relevant documents upon claims accordingly.
          </Text>
          <Text style={styles.termItem}>
            2. I confirm the accuracy of the above stated expenses and accept full responsibility for any matters relating to it.
          </Text>
          <Text style={styles.termItem}>
            3. A salary deduction will be effected upon failure to comply with the above conditions.
          </Text>
        </View>

        {/* Approval Signatures */}
        <View style={styles.sigGrid}>
          <View style={styles.sigCol}>
            <Text style={styles.sigHead}>REQUESTED BY</Text>
            <View style={styles.sigBody}>
              {data.requesterSignature ? <Image src={data.requesterSignature} style={styles.sigImage} /> : <View style={{ height: 30 }} />}
              <View>
                <Text style={styles.sigLine}>NAME: {data.requesterName.toUpperCase()}</Text>
                <Text style={styles.sigLine}>DATE: {data.submittedAt}</Text>
              </View>
            </View>
          </View>

          <View style={styles.sigCol}>
            <Text style={styles.sigHead}>ENDORSED BY (HOD)</Text>
            <View style={styles.sigBody}>
              {data.hodSignature ? <Image src={data.hodSignature} style={styles.sigImage} /> : <View style={{ height: 30 }} />}
              <View>
                <Text style={styles.sigLine}>NAME: {(data.hodApproverName || "").toUpperCase()}</Text>
                <Text style={styles.sigLine}>DATE: {data.hodApprovedAt || ""}</Text>
              </View>
            </View>
          </View>

          <View style={styles.sigColLast}>
            <Text style={styles.sigHead}>
              {data.requiresCooApproval ? "APPROVED BY (COO — SAMPLE)" : "APPROVED BY (FINANCE)"}
            </Text>
            <View style={styles.sigBody}>
              {data.requiresCooApproval && data.cooSignature ? (
                <Image src={data.cooSignature} style={styles.sigImage} />
              ) : (
                <View style={{ height: 30 }} />
              )}
              <View>
                <Text style={styles.sigLine}>
                  NAME:{" "}
                  {data.requiresCooApproval
                    ? (data.cooApproverName || "").toUpperCase()
                    : (data.financeProcessorName || "").toUpperCase()}
                </Text>
                <Text style={styles.sigLine}>
                  DATE: {data.requiresCooApproval ? data.cooApprovedAt || "" : data.financeProcessedAt || ""}
                </Text>
              </View>
            </View>
          </View>
        </View>

        {/* Accounts Box */}
        <View style={styles.accountsBox}>
          <Text style={styles.accountsHead}>FOR ACCOUNTS DEPARTMENT USE ONLY</Text>
          <View style={styles.accountsRow}>
            <Text style={styles.accountsCell}>
              FINANCE PROCESSED BY: {data.financeProcessorName || ""}
            </Text>
            <Text style={styles.accountsCellLast}>
              DATE: {data.financeProcessedAt || ""}
            </Text>
          </View>
        </View>

        {/* Footer */}
        <View style={styles.footer}>
          <Text>
            {entity.legalName} — Advance Form ({data.referenceNo}) • Status: {data.status}
          </Text>
          <Text>Page 1 of 1</Text>
        </View>
      </Page>
    </Document>
  )
}
