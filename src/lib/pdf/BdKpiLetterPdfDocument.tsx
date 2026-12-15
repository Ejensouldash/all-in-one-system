/* eslint-disable jsx-a11y/alt-text */
import React from "react"
import { Document, Image, Page, Polygon, StyleSheet, Svg, Text, View } from "@react-pdf/renderer"

export type BdKpiLetterData = {
  referenceNo: string
  status: string
  issuedDate: string
  picName: string
  activityDate: string
  purposeLabel: string
  place: string
  note: string
  submittedAt: string
  rating: number | null
  evaluatorRemarks: string | null
  evaluatedByName: string | null
  evaluatedAt: string | null
  attachments: { fileName: string; sizeLabel: string }[]
  evaluatorName: string
  evaluatorTitle: string
  logoUrl?: string
}

const RATING_WORDS = ["", "Poor", "Fair", "Good", "Very Good", "Excellent"]

const styles = StyleSheet.create({
  page: { paddingTop: 40, paddingBottom: 60, paddingHorizontal: 48, fontSize: 10, fontFamily: "Helvetica", color: "#0f172a", lineHeight: 1.4 },
  watermark: {
    position: "absolute",
    top: 330,
    left: 70,
    fontSize: 96,
    fontFamily: "Helvetica-Bold",
    color: "#f59e0b",
    opacity: 0.12,
    transform: "rotate(-30deg)",
  },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderBottomWidth: 2, borderBottomColor: "#0d9488", paddingBottom: 10 },
  brand: { flexDirection: "row", alignItems: "center", gap: 10 },
  logo: { width: 40, height: 40, objectFit: "contain" },
  company: { fontSize: 12, fontFamily: "Helvetica-Bold" },
  division: { fontSize: 8, color: "#0f766e", fontFamily: "Helvetica-Bold", letterSpacing: 0.6, marginTop: 2 },
  badge: { borderRadius: 10, paddingVertical: 3, paddingHorizontal: 10, fontSize: 8, fontFamily: "Helvetica-Bold" },
  metaRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 14, fontSize: 9 },
  label: { color: "#64748b" },
  bold: { fontFamily: "Helvetica-Bold" },
  addressee: { marginTop: 16 },
  subject: { marginTop: 14, fontFamily: "Helvetica-Bold", fontSize: 10.5, textDecoration: "underline" },
  para: { marginTop: 10, textAlign: "justify" },
  sectionTitle: { marginTop: 16, marginBottom: 6, fontSize: 8.5, fontFamily: "Helvetica-Bold", color: "#0f766e", letterSpacing: 0.6 },
  table: { borderWidth: 1, borderColor: "#cbd5e1" },
  tr: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: "#e2e8f0" },
  th: { width: "32%", padding: 6, backgroundColor: "#f1f5f9", fontFamily: "Helvetica-Bold", fontSize: 9 },
  td: { width: "68%", padding: 6, fontSize: 9 },
  box: { borderWidth: 1, borderColor: "#e2e8f0", borderRadius: 4, padding: 8, fontSize: 9.5 },
  muted: { color: "#94a3b8", fontStyle: "italic" },
  stars: { flexDirection: "row", gap: 2, alignItems: "center" },
  signRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 34 },
  signBox: { width: "44%" },
  signLine: { borderTopWidth: 1, borderTopColor: "#0f172a", marginTop: 34, paddingTop: 4 },
  footer: { position: "absolute", bottom: 24, left: 48, right: 48, flexDirection: "row", justifyContent: "space-between", fontSize: 7, color: "#94a3b8", borderTopWidth: 1, borderTopColor: "#e2e8f0", paddingTop: 6 },
})

function Star({ filled }: { filled: boolean }) {
  return (
    <Svg width={11} height={11} viewBox="0 0 24 24">
      <Polygon
        points="12,2 15.09,8.26 22,9.27 17,14.14 18.18,21.02 12,17.77 5.82,21.02 7,14.14 2,9.27 8.91,8.26"
        fill={filled ? "#f59e0b" : "#e2e8f0"}
      />
    </Svg>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.tr} wrap={false}>
      <Text style={styles.th}>{label}</Text>
      <View style={styles.td}>{typeof children === "string" ? <Text>{children}</Text> : children}</View>
    </View>
  )
}

export function BdKpiLetterPdfDocument({ data }: { data: BdKpiLetterData }) {
  const done = data.status === "DONE"
  return (
    <Document title={`${data.referenceNo} — Formal Evaluation Record`} author="Bubbles O2 Business Development">
      <Page size="A4" style={styles.page}>
        {!done && <Text style={styles.watermark} fixed>PENDING</Text>}

        <View style={styles.header}>
          <View style={styles.brand}>
            {data.logoUrl ? <Image src={data.logoUrl} style={styles.logo} /> : null}
            <View>
              <Text style={styles.company}>BUBBLES O2 SDN. BHD.</Text>
              <Text style={styles.division}>BUSINESS DEVELOPMENT DIVISION — FORMAL EVALUATION RECORD</Text>
            </View>
          </View>
          <Text style={[styles.badge, done ? { backgroundColor: "#d1fae5", color: "#065f46" } : { backgroundColor: "#fef3c7", color: "#92400e" }]}>
            {done ? "DONE · EVALUATED" : "PENDING EVALUATION"}
          </Text>
        </View>

        <View style={styles.metaRow}>
          <Text>
            <Text style={styles.label}>Ref No: </Text>
            <Text style={styles.bold}>{data.referenceNo}</Text>
          </Text>
          <Text>
            <Text style={styles.label}>Date: </Text>
            <Text style={styles.bold}>{data.issuedDate}</Text>
          </Text>
        </View>

        <View style={styles.addressee}>
          <Text style={styles.label}>To:</Text>
          <Text style={styles.bold}>{data.evaluatorName}</Text>
          <Text>{data.evaluatorTitle}</Text>
          <Text>Business Development Division, Bubbles O2 Sdn. Bhd.</Text>
        </View>

        <Text style={styles.subject}>
          SUBJECT: KPI ACTIVITY REPORT — {data.purposeLabel.toUpperCase()} BY {data.picName.toUpperCase()}
        </Text>

        <Text style={styles.para}>
          Dear {data.evaluatorName}, this record documents the {data.purposeLabel.toLowerCase()} activity carried out by {data.picName} at{" "}
          {data.place} on {data.activityDate}, submitted through the Business Development KPI &amp; Performance module for your evaluation.
        </Text>

        <Text style={styles.sectionTitle}>ACTIVITY SUMMARY</Text>
        <View style={styles.table}>
          <Row label="Person in Charge (PIC)">{data.picName}</Row>
          <Row label="Activity Date">{data.activityDate}</Row>
          <Row label="Purpose">{data.purposeLabel}</Row>
          <Row label="Place">{data.place}</Row>
          <Row label="Submitted">{data.submittedAt}</Row>
          <Row label="Status">{done ? "DONE" : "PENDING"}</Row>
          <Row label="Rating">
            {data.rating ? (
              <View style={styles.stars}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <Star key={n} filled={n <= (data.rating ?? 0)} />
                ))}
                <Text style={{ marginLeft: 6 }}>
                  {data.rating} / 5 · {RATING_WORDS[data.rating]}
                </Text>
              </View>
            ) : (
              <Text style={styles.muted}>Not rated yet</Text>
            )}
          </Row>
        </View>

        <Text style={styles.sectionTitle}>ACTIVITY NOTE</Text>
        <View style={styles.box}>
          <Text>{data.note}</Text>
        </View>

        <Text style={styles.sectionTitle}>ATTACHMENTS ({data.attachments.length})</Text>
        <View style={styles.box}>
          {data.attachments.length === 0 ? (
            <Text style={styles.muted}>No attachments.</Text>
          ) : (
            data.attachments.map((a, i) => (
              <Text key={`${a.fileName}-${i}`}>
                {i + 1}. {a.fileName} ({a.sizeLabel})
              </Text>
            ))
          )}
        </View>

        <Text style={styles.sectionTitle}>EVALUATOR REMARKS</Text>
        <View style={styles.box} wrap={false}>
          {data.evaluatorRemarks ? <Text>{data.evaluatorRemarks}</Text> : <Text style={styles.muted}>No remarks yet.</Text>}
        </View>

        <View style={styles.signRow} wrap={false}>
          <View style={styles.signBox}>
            <Text style={styles.label}>Prepared by:</Text>
            <View style={styles.signLine}>
              <Text style={styles.bold}>{data.picName}</Text>
              <Text>Person in Charge, Business Development</Text>
              <Text style={styles.label}>Submitted {data.submittedAt}</Text>
            </View>
          </View>
          <View style={styles.signBox}>
            <Text style={styles.label}>Evaluated by:</Text>
            <View style={styles.signLine}>
              <Text style={styles.bold}>{data.evaluatedByName || data.evaluatorName}</Text>
              <Text>{data.evaluatorTitle}</Text>
              <Text style={styles.label}>{done && data.evaluatedAt ? `Evaluated ${data.evaluatedAt}` : "Awaiting evaluation"}</Text>
            </View>
          </View>
        </View>

        <View style={styles.footer} fixed>
          <Text>Bubbles O2 AIO System · Business Development KPI &amp; Performance · {data.referenceNo}</Text>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  )
}
