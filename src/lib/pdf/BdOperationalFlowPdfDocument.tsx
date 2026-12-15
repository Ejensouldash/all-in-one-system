/* eslint-disable jsx-a11y/alt-text */
import React from "react"
import { Document, Image, Page, StyleSheet, Text, View } from "@react-pdf/renderer"

export type BdOperationalFlowPdfData = {
  year: number
  generatedAt: string
  generatedBy: string
  sourceFile: string | null
  months: { label: string; po: number; so: number; do: number; pending: number }[]
  totals: { po: number; so: number; do: number; pending: number }
  logoUrl?: string
}

const styles = StyleSheet.create({
  page: { padding: 36, fontSize: 9, fontFamily: "Helvetica", color: "#0f172a" },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderBottomWidth: 2,
    borderBottomColor: "#0d9488",
    paddingBottom: 10,
    marginBottom: 16,
  },
  brand: { flexDirection: "row", alignItems: "center", gap: 8 },
  logo: { width: 34, height: 34, objectFit: "contain" },
  kicker: { fontSize: 7.5, fontFamily: "Helvetica-Bold", color: "#0f766e", letterSpacing: 1 },
  title: { fontSize: 15, fontFamily: "Helvetica-Bold", marginTop: 2 },
  meta: { fontSize: 8, color: "#475569", textAlign: "right" },
  cards: { flexDirection: "row", gap: 8, marginBottom: 16 },
  card: { flex: 1, borderWidth: 1, borderColor: "#e2e8f0", borderRadius: 6, padding: 8 },
  cardLabel: { fontSize: 7.5, color: "#64748b", fontFamily: "Helvetica-Bold" },
  cardValue: { fontSize: 14, fontFamily: "Helvetica-Bold", marginTop: 3 },
  table: { borderWidth: 1, borderColor: "#e2e8f0", borderRadius: 4 },
  row: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: "#f1f5f9" },
  headRow: { flexDirection: "row", backgroundColor: "#0f172a" },
  th: { flex: 1, padding: 6, color: "#ffffff", fontFamily: "Helvetica-Bold", fontSize: 8, textAlign: "right" },
  td: { flex: 1, padding: 6, textAlign: "right" },
  first: { textAlign: "left", flex: 1.2 },
  totalRow: { flexDirection: "row", backgroundColor: "#f0fdfa" },
  note: { marginTop: 14, fontSize: 7.5, color: "#64748b", lineHeight: 1.4 },
  footer: { position: "absolute", bottom: 24, left: 36, right: 36, fontSize: 7, color: "#94a3b8", flexDirection: "row", justifyContent: "space-between" },
})

const fmt = (n: number) => n.toLocaleString("en-MY")

export function BdOperationalFlowPdfDocument({ data }: { data: BdOperationalFlowPdfData }) {
  return (
    <Document title={`BD x SOD x LNW Monthly Report ${data.year}`}>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View style={styles.brand}>
            {data.logoUrl ? <Image src={data.logoUrl} style={styles.logo} /> : null}
            <View>
              <Text style={styles.kicker}>BUSINESS DEVELOPMENT DIVISION · MONTHLY OPERATIONAL REPORT</Text>
              <Text style={styles.title}>BD x SOD x LNW Operational Flow — {data.year}</Text>
            </View>
          </View>
          <View>
            <Text style={styles.meta}>Generated: {data.generatedAt}</Text>
            <Text style={styles.meta}>By: {data.generatedBy}</Text>
          </View>
        </View>

        <View style={styles.cards}>
          {[
            { label: "TOTAL PO (BD)", value: data.totals.po },
            { label: "TOTAL SO (SOD)", value: data.totals.so },
            { label: "TOTAL DO (LNW)", value: data.totals.do },
            { label: "PENDING PO (NO DO)", value: data.totals.pending },
          ].map((c) => (
            <View key={c.label} style={styles.card}>
              <Text style={styles.cardLabel}>{c.label}</Text>
              <Text style={styles.cardValue}>{fmt(c.value)}</Text>
            </View>
          ))}
        </View>

        <View style={styles.table}>
          <View style={styles.headRow}>
            <Text style={[styles.th, styles.first]}>Month</Text>
            <Text style={styles.th}>Total PO (BD)</Text>
            <Text style={styles.th}>Total SO (SOD)</Text>
            <Text style={styles.th}>Total DO (LNW)</Text>
            <Text style={styles.th}>Pending PO</Text>
          </View>
          {data.months.map((m) => (
            <View key={m.label} style={styles.row}>
              <Text style={[styles.td, styles.first]}>{m.label}</Text>
              <Text style={styles.td}>{fmt(m.po)}</Text>
              <Text style={styles.td}>{fmt(m.so)}</Text>
              <Text style={styles.td}>{fmt(m.do)}</Text>
              <Text style={styles.td}>{fmt(m.pending)}</Text>
            </View>
          ))}
          <View style={styles.totalRow}>
            <Text style={[styles.td, styles.first, { fontFamily: "Helvetica-Bold" }]}>YTD Total</Text>
            <Text style={[styles.td, { fontFamily: "Helvetica-Bold" }]}>{fmt(data.totals.po)}</Text>
            <Text style={[styles.td, { fontFamily: "Helvetica-Bold" }]}>{fmt(data.totals.so)}</Text>
            <Text style={[styles.td, { fontFamily: "Helvetica-Bold" }]}>{fmt(data.totals.do)}</Text>
            <Text style={[styles.td, { fontFamily: "Helvetica-Bold" }]}>{fmt(data.totals.pending)}</Text>
          </View>
        </View>

        <Text style={styles.note}>
          Source: SharePoint Master List{data.sourceFile ? ` "${data.sourceFile}"` : ""}, tab {data.year}. PO rows are counted
          by PO month, SOs by SO date and DOs by DO date (an SO or DO without a usable date counts in its PO month). Pending
          PO = PO rows of that month with no DO yet. Cancelled rows are excluded.
        </Text>

        <View style={styles.footer} fixed>
          <Text>Bubbles O2 AIO System · Business Development</Text>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  )
}
