/* eslint-disable jsx-a11y/alt-text */
import React from "react"
import { Document, Page, Text, View, Image, StyleSheet } from "@react-pdf/renderer"
import { BD_COMPANY_ENTITIES, type BdCompanyEntityCode } from "@/lib/business-development/constants"

export type BdClaimPdfData = {
  referenceNo: string
  companyEntity: string
  submissionMode: string
  requesterName: string
  department: string
  personTeamLabel?: string | null
  eventName?: string | null
  venue?: string | null
  eventDateFrom?: string | null
  eventDateTo?: string | null
  advanceReferenceNo?: string | null
  totalExpenses: number
  advanceClaimTotal: number
  balanceToClaim: number
  remarks?: string | null
  status: string
  submittedAt: string
  requesterSignature?: string | null
  adminCheckerName?: string | null
  adminCheckedAt?: string | null
  hodApproverName?: string | null
  hodSignature?: string | null
  hodApprovedAt?: string | null
  hrReviewerName?: string | null
  hrSignature?: string | null
  hrReviewedAt?: string | null
  accountantName?: string | null
  accountantSignature?: string | null
  accountantApprovedAt?: string | null
  mdApproverName?: string | null
  mdSignature?: string | null
  mdApprovedAt?: string | null
  items: Array<{
    expenseDate?: string | null
    category: string
    description: string
    staffName?: string | null
    timeWindowNote?: string | null
    amount: number
    advanceDeductedAmount: number
  }>
  receiptsCount: number
  logoUrl?: string
}

const styles = StyleSheet.create({
  page: {
    padding: 24,
    fontSize: 8.5,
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
    paddingBottom: 8,
    marginBottom: 10,
  },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  logo: { width: 34, height: 34, objectFit: "contain" },
  companyName: { fontSize: 13, fontFamily: "Helvetica-Bold", color: "#0f172a" },
  subtitle: { fontSize: 8.5, fontFamily: "Helvetica-Bold", color: "#0284c7", marginTop: 2 },
  badgeBox: {
    backgroundColor: "#f0f9ff",
    borderWidth: 1,
    borderColor: "#bae6fd",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 4,
    alignItems: "flex-end",
  },
  badgeTitle: { fontSize: 8, fontFamily: "Helvetica-Bold", color: "#0369a1" },
  metaLine: { fontSize: 7.5, color: "#475569", marginTop: 2 },
  infoTable: { borderWidth: 1, borderColor: "#cbd5e1", marginBottom: 10 },
  infoRow: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: "#cbd5e1" },
  infoRowLast: { flexDirection: "row" },
  infoLabel: {
    width: "16%",
    backgroundColor: "#f8fafc",
    padding: 4.5,
    fontFamily: "Helvetica-Bold",
    fontSize: 7.5,
    borderRightWidth: 1,
    borderRightColor: "#cbd5e1",
  },
  infoVal: {
    width: "34%",
    padding: 4.5,
    fontSize: 8,
    borderRightWidth: 1,
    borderRightColor: "#cbd5e1",
  },
  infoValRight: { width: "34%", padding: 4.5, fontSize: 8 },
  kpiRow: { flexDirection: "row", borderWidth: 1, borderColor: "#cbd5e1", marginBottom: 10 },
  kpiCell: {
    flex: 1,
    padding: 7,
    borderRightWidth: 1,
    borderRightColor: "#cbd5e1",
    backgroundColor: "#f8fafc",
  },
  kpiCellHighlight: {
    flex: 1,
    padding: 7,
    backgroundColor: "#ecfdf5",
  },
  kpiLabel: { fontSize: 7.5, fontFamily: "Helvetica-Bold", color: "#0369a1" },
  kpiValue: { fontSize: 12, fontFamily: "Helvetica-Bold", color: "#0f172a", marginTop: 3 },
  kpiValueGreen: { fontSize: 12, fontFamily: "Helvetica-Bold", color: "#047857", marginTop: 3 },
  sectionTitle: { fontSize: 9, fontFamily: "Helvetica-Bold", marginBottom: 4 },
  table: { borderWidth: 1, borderColor: "#cbd5e1", marginBottom: 10 },
  tHead: {
    flexDirection: "row",
    backgroundColor: "#0f172a",
    color: "#ffffff",
    fontFamily: "Helvetica-Bold",
    fontSize: 8,
  },
  tr: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: "#e2e8f0" },
  cNo: { width: "5%", padding: 5, borderRightWidth: 1, borderRightColor: "#e2e8f0" },
  cDate: { width: "11%", padding: 5, borderRightWidth: 1, borderRightColor: "#e2e8f0" },
  cCat: { width: "16%", padding: 5, borderRightWidth: 1, borderRightColor: "#e2e8f0" },
  cDesc: { width: "38%", padding: 5, borderRightWidth: 1, borderRightColor: "#e2e8f0" },
  cAmt: { width: "10%", padding: 5, textAlign: "right", borderRightWidth: 1, borderRightColor: "#e2e8f0" },
  cAdv: { width: "10%", padding: 5, textAlign: "right", borderRightWidth: 1, borderRightColor: "#e2e8f0" },
  cNet: { width: "10%", padding: 5, textAlign: "right", fontFamily: "Helvetica-Bold" },
  totalRow: { flexDirection: "row", backgroundColor: "#f1f5f9", fontFamily: "Helvetica-Bold" },
  balRow: { flexDirection: "row", backgroundColor: "#e0f2fe", fontFamily: "Helvetica-Bold" },
  notesGrid: { flexDirection: "row", borderWidth: 1, borderColor: "#cbd5e1", marginBottom: 10 },
  notesCol: { flex: 1, padding: 6, borderRightWidth: 1, borderRightColor: "#cbd5e1" },
  notesColLast: { flex: 1, padding: 6 },
  notesHead: { fontSize: 7.5, fontFamily: "Helvetica-Bold", color: "#334155", marginBottom: 3 },
  notesText: { fontSize: 7.5, color: "#475569", marginBottom: 2 },
  sigGrid: { flexDirection: "row", borderWidth: 1, borderColor: "#cbd5e1" },
  sigCol: { flex: 1, borderRightWidth: 1, borderRightColor: "#cbd5e1" },
  sigColLast: { flex: 1 },
  sigHead: {
    backgroundColor: "#f1f5f9",
    padding: 4.5,
    fontSize: 7.5,
    fontFamily: "Helvetica-Bold",
    borderBottomWidth: 1,
    borderBottomColor: "#cbd5e1",
  },
  sigBody: { padding: 5, minHeight: 58, justifyContent: "space-between" },
  sigImg: { height: 24, width: 70, objectFit: "contain", marginBottom: 2 },
  sigName: { fontSize: 7.5, fontFamily: "Helvetica-Bold", color: "#0f172a" },
  sigDate: { fontSize: 7, color: "#0369a1", marginTop: 1 },
  footer: {
    position: "absolute",
    bottom: 14,
    left: 24,
    right: 24,
    flexDirection: "row",
    justifyContent: "space-between",
    fontSize: 7,
    color: "#64748b",
  },
})

function rm(val: number) {
  return Number(val || 0).toLocaleString("en-MY", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

export function BdClaimPdfDocument({ data }: { data: BdClaimPdfData }) {
  const entity =
    BD_COMPANY_ENTITIES[(data.companyEntity as BdCompanyEntityCode) || "BOMSB"] ||
    BD_COMPANY_ENTITIES.BOMSB

  const isTev = data.submissionMode === "TEAM_EVENT_TEV"

  return (
    <Document>
      <Page size="A4" orientation="landscape" style={styles.page}>
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.brandRow}>
            {data.logoUrl ? <Image src={data.logoUrl} style={styles.logo} /> : null}
            <View>
              <Text style={styles.companyName}>{entity.legalName}</Text>
              <Text style={styles.subtitle}>
                {isTev
                  ? "TRAVEL & EXPENSES VOUCHER (TEV) — MEAL ALLOWANCE CLAIM"
                  : "STAFF EXPENSE CLAIM FORM — DIGITAL SYSTEM RECORD"}
              </Text>
            </View>
          </View>
          <View style={styles.badgeBox}>
            <Text style={styles.badgeTitle}>SYSTEM CLAIM RECORD • {data.referenceNo}</Text>
            <Text style={styles.metaLine}>Tarikh Tuntutan: {data.submittedAt}</Text>
            {data.eventName ? <Text style={styles.metaLine}>Acara: {data.eventName}</Text> : null}
            {data.advanceReferenceNo ? (
              <Text style={styles.metaLine}>Linked Advance: {data.advanceReferenceNo}</Text>
            ) : null}
          </View>
        </View>

        {/* Info Grid */}
        <View style={styles.infoTable}>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>NAME (REQUESTOR)</Text>
            <Text style={styles.infoVal}>{data.requesterName.toUpperCase()}</Text>
            <Text style={styles.infoLabel}>PERSON / TEAM</Text>
            <Text style={styles.infoValRight}>{data.personTeamLabel || data.requesterName}</Text>
          </View>
          <View style={styles.infoRowLast}>
            <Text style={styles.infoLabel}>DEPARTMENT</Text>
            <Text style={styles.infoVal}>{data.department}</Text>
            <Text style={styles.infoLabel}>VENUE / PERIOD</Text>
            <Text style={styles.infoValRight}>
              {[data.venue, data.eventDateFrom && data.eventDateTo ? `${data.eventDateFrom} – ${data.eventDateTo}` : data.eventDateFrom]
                .filter(Boolean)
                .join(" | ") || "-"}
            </Text>
          </View>
        </View>

        {/* Financial Reconciliation KPI Bar */}
        <View style={styles.kpiRow}>
          <View style={styles.kpiCell}>
            <Text style={styles.kpiLabel}>JUMLAH TUNTUTAN KESELURUHAN (TOTAL EXPENSES)</Text>
            <Text style={styles.kpiValue}>RM {rm(data.totalExpenses)}</Text>
          </View>
          <View style={styles.kpiCell}>
            <Text style={styles.kpiLabel}>JUMLAH PENDAHULUAN (ADVANCE CLAIM TOTAL)</Text>
            <Text style={styles.kpiValue}>RM {rm(data.advanceClaimTotal)}</Text>
          </View>
          <View style={styles.kpiCellHighlight}>
            <Text style={styles.kpiLabel}>BAKI PERLU DITUNTUT (BALANCED TO BE CLAIMED)</Text>
            <Text style={styles.kpiValueGreen}>RM {rm(data.balanceToClaim)}</Text>
          </View>
        </View>

        {/* Expense Breakdown Table */}
        <Text style={styles.sectionTitle}>
          {isTev
            ? "PECAHAN TUNTUTAN ELAUN MAKAN (MEAL ALLOWANCE / TEV)"
            : "ITEMISED EXPENSE BREAKDOWN"}
        </Text>
        <View style={styles.table}>
          <View style={styles.tHead}>
            <Text style={styles.cNo}>No.</Text>
            <Text style={styles.cDate}>Date</Text>
            <Text style={styles.cCat}>{isTev ? "Staff / Category" : "Category"}</Text>
            <Text style={styles.cDesc}>Description &amp; Notes</Text>
            <Text style={styles.cAmt}>Amount (RM)</Text>
            <Text style={styles.cAdv}>Advance (RM)</Text>
            <Text style={styles.cNet}>Net / Total</Text>
          </View>
          {data.items.map((item, i) => (
            <View key={i} style={styles.tr}>
              <Text style={styles.cNo}>{i + 1}</Text>
              <Text style={styles.cDate}>{item.expenseDate || "-"}</Text>
              <Text style={styles.cCat}>{item.staffName || item.category.replace(/_/g, " ")}</Text>
              <Text style={styles.cDesc}>
                {item.description}
                {item.timeWindowNote ? ` ${item.timeWindowNote}` : ""}
              </Text>
              <Text style={styles.cAmt}>{rm(item.amount)}</Text>
              <Text style={styles.cAdv}>{rm(item.advanceDeductedAmount)}</Text>
              <Text style={styles.cNet}>{rm(item.amount - item.advanceDeductedAmount)}</Text>
            </View>
          ))}
          <View style={styles.totalRow}>
            <Text style={{ width: "70%", padding: 5, textAlign: "right", borderRightWidth: 1, borderRightColor: "#cbd5e1" }}>
              TOTAL
            </Text>
            <Text style={styles.cAmt}>{rm(data.totalExpenses)}</Text>
            <Text style={styles.cAdv}>{rm(data.advanceClaimTotal)}</Text>
            <Text style={styles.cNet}>{rm(data.balanceToClaim)}</Text>
          </View>
        </View>

        {/* Remarks & Reminders */}
        <View style={styles.notesGrid}>
          <View style={styles.notesCol}>
            <Text style={styles.notesHead}>REMARKS / CATATAN KHAS</Text>
            <Text style={styles.notesText}>{data.remarks || "No special remarks."}</Text>
            <Text style={styles.notesText}>
              Digital Receipts Attached in AIO System: {data.receiptsCount} file(s) (No hard-copy required)
            </Text>
          </View>
          <View style={styles.notesColLast}>
            <Text style={styles.notesHead}>REMINDER / PERINGATAN TUNTUTAN</Text>
            <Text style={styles.notesText}>• All TEV / Claims must be submitted before 1st of every month.</Text>
            <Text style={styles.notesText}>• Supporting digital receipts &amp; highlighted TNG statements archived in AIO.</Text>
            <Text style={styles.notesText}>• Admin completeness check is recorded separately from approval authorities.</Text>
          </View>
        </View>

        {/* 6-Stage Governed Digital Sign-Off Strip */}
        <View style={styles.sigGrid}>
          <View style={styles.sigCol}>
            <Text style={styles.sigHead}>1. Submitted By</Text>
            <View style={styles.sigBody}>
              {data.requesterSignature ? <Image src={data.requesterSignature} style={styles.sigImg} /> : <View style={{ height: 24 }} />}
              <View>
                <Text style={styles.sigName}>{data.requesterName}</Text>
                <Text style={styles.sigDate}>{data.submittedAt}</Text>
              </View>
            </View>
          </View>
          <View style={styles.sigCol}>
            <Text style={styles.sigHead}>2. Admin Check</Text>
            <View style={styles.sigBody}>
              <Text style={{ fontSize: 7, color: "#0284c7" }}>
                {data.adminCheckedAt ? "COMPLETENESS VERIFIED" : "Pending Check"}
              </Text>
              <View>
                <Text style={styles.sigName}>{data.adminCheckerName || "-"}</Text>
                <Text style={styles.sigDate}>{data.adminCheckedAt || ""}</Text>
              </View>
            </View>
          </View>
          <View style={styles.sigCol}>
            <Text style={styles.sigHead}>3. Approved (HOD)</Text>
            <View style={styles.sigBody}>
              {data.hodSignature ? <Image src={data.hodSignature} style={styles.sigImg} /> : <View style={{ height: 24 }} />}
              <View>
                <Text style={styles.sigName}>{data.hodApproverName || "-"}</Text>
                <Text style={styles.sigDate}>{data.hodApprovedAt || ""}</Text>
              </View>
            </View>
          </View>
          <View style={styles.sigCol}>
            <Text style={styles.sigHead}>4. Reviewed (HR)</Text>
            <View style={styles.sigBody}>
              {data.hrSignature ? <Image src={data.hrSignature} style={styles.sigImg} /> : <View style={{ height: 24 }} />}
              <View>
                <Text style={styles.sigName}>{data.hrReviewerName || "-"}</Text>
                <Text style={styles.sigDate}>{data.hrReviewedAt || ""}</Text>
              </View>
            </View>
          </View>
          <View style={styles.sigCol}>
            <Text style={styles.sigHead}>5. Accountant</Text>
            <View style={styles.sigBody}>
              {data.accountantSignature ? <Image src={data.accountantSignature} style={styles.sigImg} /> : <View style={{ height: 24 }} />}
              <View>
                <Text style={styles.sigName}>{data.accountantName || "-"}</Text>
                <Text style={styles.sigDate}>{data.accountantApprovedAt || ""}</Text>
              </View>
            </View>
          </View>
          <View style={styles.sigColLast}>
            <Text style={styles.sigHead}>6. Final (DM / MD)</Text>
            <View style={styles.sigBody}>
              {data.mdSignature ? <Image src={data.mdSignature} style={styles.sigImg} /> : <View style={{ height: 24 }} />}
              <View>
                <Text style={styles.sigName}>{data.mdApproverName || "-"}</Text>
                <Text style={styles.sigDate}>{data.mdApprovedAt || ""}</Text>
              </View>
            </View>
          </View>
        </View>

        <View style={styles.footer}>
          <Text>
            {entity.legalName} — Digital Claim / TEV ({data.referenceNo}) • Status: {data.status}
          </Text>
          <Text>Page 1 of 1</Text>
        </View>
      </Page>
    </Document>
  )
}
