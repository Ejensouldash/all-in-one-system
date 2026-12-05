/* eslint-disable jsx-a11y/alt-text */
import React from "react"
import { Document, Page, Text, View, Image, StyleSheet } from "@react-pdf/renderer"
import { BD_COMPANY_ENTITIES, type BdCompanyEntityCode } from "@/lib/business-development/constants"

export type BdQuotationPdfData = {
  quotationNo: string
  companyEntity: string
  quotationDate: string
  validUntil?: string | null
  customerName: string
  customerCode: string
  customerAddress?: string | null
  attentionTo?: string | null
  paymentTerms: string
  deliveryTerms?: string | null
  currency: string
  subtotal: number
  discountTotal: number
  taxTotal: number
  grandTotal: number
  notes?: string | null
  preparedByName: string
  preparedSig?: string | null
  items: Array<{
    sku?: string | null
    description: string
    uom: string
    quantity: number
    unitPrice: number
    discount: number
    tax: number
    lineTotal: number
  }>
  logoUrl?: string
}

const styles = StyleSheet.create({
  page: {
    padding: 32,
    fontSize: 9,
    fontFamily: "Helvetica",
    color: "#0f172a",
    backgroundColor: "#ffffff",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    borderBottomWidth: 2,
    borderBottomColor: "#0d9488",
    paddingBottom: 12,
    marginBottom: 16,
  },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 10, maxWidth: "65%" },
  logo: { width: 40, height: 40, objectFit: "contain" },
  companyName: { fontSize: 13, fontFamily: "Helvetica-Bold", color: "#0f172a" },
  companyAddr: { fontSize: 7.5, color: "#475569", marginTop: 2, lineHeight: 1.3 },
  titleCol: { alignItems: "flex-end" },
  title: { fontSize: 18, fontFamily: "Helvetica-Bold", color: "#0f766e", letterSpacing: 1 },
  ref: { fontSize: 9.5, fontFamily: "Helvetica-Bold", color: "#0f172a", marginTop: 4 },
  meta: { fontSize: 8, color: "#475569", marginTop: 2 },
  toGrid: { flexDirection: "row", gap: 16, marginBottom: 16 },
  toBox: {
    flex: 1.4,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 6,
    padding: 10,
  },
  termsBox: {
    flex: 1,
    backgroundColor: "#f0fdfa",
    borderWidth: 1,
    borderColor: "#99f6e4",
    borderRadius: 6,
    padding: 10,
  },
  boxLabel: { fontSize: 7.5, fontFamily: "Helvetica-Bold", color: "#0f766e", marginBottom: 4, letterSpacing: 0.6 },
  custName: { fontSize: 10.5, fontFamily: "Helvetica-Bold", color: "#0f172a" },
  bodyText: { fontSize: 8.5, color: "#334155", marginTop: 2, lineHeight: 1.35 },
  table: { borderWidth: 1, borderColor: "#cbd5e1", marginBottom: 14 },
  tHead: { flexDirection: "row", backgroundColor: "#0f172a", color: "#ffffff", fontFamily: "Helvetica-Bold", fontSize: 8 },
  tr: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: "#e2e8f0" },
  cNo: { width: "6%", padding: 6 },
  cDesc: { width: "44%", padding: 6 },
  cQty: { width: "12%", padding: 6, textAlign: "right" },
  cUom: { width: "8%", padding: 6, textAlign: "center" },
  cPrice: { width: "14%", padding: 6, textAlign: "right" },
  cTotal: { width: "16%", padding: 6, textAlign: "right", fontFamily: "Helvetica-Bold" },
  totalsWrap: { alignItems: "flex-end", marginBottom: 18 },
  totalsBox: { width: "42%", borderWidth: 1, borderColor: "#cbd5e1", borderRadius: 4, overflow: "hidden" },
  totRow: { flexDirection: "row", justifyContent: "space-between", padding: 6, borderBottomWidth: 1, borderBottomColor: "#e2e8f0" },
  totGrand: { flexDirection: "row", justifyContent: "space-between", padding: 8, backgroundColor: "#0f172a", color: "#ffffff", fontFamily: "Helvetica-Bold", fontSize: 10 },
  notesBox: {
    borderWidth: 1,
    borderColor: "#e2e8f0",
    backgroundColor: "#f8fafc",
    padding: 10,
    borderRadius: 4,
    marginBottom: 20,
  },
  sigRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 12 },
  sigBox: { width: "44%" },
  sigImg: { height: 32, width: 100, objectFit: "contain", marginBottom: 4 },
  sigRule: { borderTopWidth: 1, borderTopColor: "#94a3b8", paddingTop: 4, marginTop: 4 },
  footer: {
    position: "absolute",
    bottom: 20,
    left: 32,
    right: 32,
    flexDirection: "row",
    justifyContent: "space-between",
    fontSize: 7.5,
    color: "#64748b",
    borderTopWidth: 1,
    borderTopColor: "#e2e8f0",
    paddingTop: 6,
  },
})

function rm(val: number) {
  return Number(val || 0).toLocaleString("en-MY", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

export function BdQuotationPdfDocument({ data }: { data: BdQuotationPdfData }) {
  const entity =
    BD_COMPANY_ENTITIES[(data.companyEntity as BdCompanyEntityCode) || "BOMSB"] ||
    BD_COMPANY_ENTITIES.BOMSB

  return (
    <Document>
      <Page size="A4" orientation="portrait" style={styles.page}>
        <View style={styles.header}>
          <View style={styles.brandRow}>
            {data.logoUrl ? <Image src={data.logoUrl} style={styles.logo} /> : null}
            <View>
              <Text style={styles.companyName}>{entity.legalName}</Text>
              <Text style={styles.companyAddr}>{entity.addressInline}</Text>
              <Text style={styles.companyAddr}>
                Tel: {entity.phone} | Email: {entity.email}
              </Text>
            </View>
          </View>
          <View style={styles.titleCol}>
            <Text style={styles.title}>QUOTATION</Text>
            <Text style={styles.ref}>{data.quotationNo}</Text>
            <Text style={styles.meta}>Date: {data.quotationDate}</Text>
            {data.validUntil ? <Text style={styles.meta}>Valid Until: {data.validUntil}</Text> : null}
          </View>
        </View>

        <View style={styles.toGrid}>
          <View style={styles.toBox}>
            <Text style={styles.boxLabel}>QUOTED TO</Text>
            <Text style={styles.custName}>{data.customerName}</Text>
            <Text style={styles.bodyText}>Customer Code: {data.customerCode}</Text>
            {data.attentionTo ? <Text style={styles.bodyText}>Attn: {data.attentionTo}</Text> : null}
            {data.customerAddress ? <Text style={styles.bodyText}>{data.customerAddress}</Text> : null}
          </View>
          <View style={styles.termsBox}>
            <Text style={styles.boxLabel}>COMMERCIAL TERMS</Text>
            <Text style={styles.bodyText}>Payment Terms: {data.paymentTerms}</Text>
            <Text style={styles.bodyText}>Delivery: {data.deliveryTerms || "Standard Delivery"}</Text>
            <Text style={styles.bodyText}>Currency: {data.currency}</Text>
          </View>
        </View>

        <View style={styles.table}>
          <View style={styles.tHead}>
            <Text style={styles.cNo}>No</Text>
            <Text style={styles.cDesc}>Item / SKU Description</Text>
            <Text style={styles.cQty}>Qty</Text>
            <Text style={styles.cUom}>UOM</Text>
            <Text style={styles.cPrice}>Unit Price ({data.currency})</Text>
            <Text style={styles.cTotal}>Amount ({data.currency})</Text>
          </View>
          {data.items.map((item, idx) => (
            <View key={idx} style={styles.tr}>
              <Text style={styles.cNo}>{idx + 1}</Text>
              <View style={styles.cDesc}>
                <Text style={{ fontFamily: "Helvetica-Bold" }}>{item.description}</Text>
                {item.sku ? <Text style={{ fontSize: 7.5, color: "#64748b", marginTop: 1 }}>SKU: {item.sku}</Text> : null}
              </View>
              <Text style={styles.cQty}>{item.quantity}</Text>
              <Text style={styles.cUom}>{item.uom}</Text>
              <Text style={styles.cPrice}>{rm(item.unitPrice)}</Text>
              <Text style={styles.cTotal}>{rm(item.lineTotal)}</Text>
            </View>
          ))}
        </View>

        <View style={styles.totalsWrap}>
          <View style={styles.totalsBox}>
            <View style={styles.totRow}>
              <Text>Subtotal</Text>
              <Text>{data.currency} {rm(data.subtotal)}</Text>
            </View>
            {data.discountTotal > 0 ? (
              <View style={styles.totRow}>
                <Text>Discount</Text>
                <Text>- {data.currency} {rm(data.discountTotal)}</Text>
              </View>
            ) : null}
            {data.taxTotal > 0 ? (
              <View style={styles.totRow}>
                <Text>Tax / SST</Text>
                <Text>{data.currency} {rm(data.taxTotal)}</Text>
              </View>
            ) : null}
            <View style={styles.totGrand}>
              <Text>GRAND TOTAL</Text>
              <Text>{data.currency} {rm(data.grandTotal)}</Text>
            </View>
          </View>
        </View>

        {data.notes ? (
          <View style={styles.notesBox}>
            <Text style={styles.boxLabel}>TERMS &amp; NOTES</Text>
            <Text style={styles.bodyText}>{data.notes}</Text>
          </View>
        ) : null}

        <View style={styles.sigRow}>
          <View style={styles.sigBox}>
            <Text style={{ fontSize: 8, color: "#475569", marginBottom: 6 }}>Prepared By ({entity.legalName}):</Text>
            {data.preparedSig ? <Image src={data.preparedSig} style={styles.sigImg} /> : <View style={{ height: 32 }} />}
            <View style={styles.sigRule}>
              <Text style={{ fontFamily: "Helvetica-Bold", fontSize: 8.5 }}>{data.preparedByName}</Text>
              <Text style={{ fontSize: 7.5, color: "#64748b" }}>Business Development Department</Text>
            </View>
          </View>
          <View style={styles.sigBox}>
            <Text style={{ fontSize: 8, color: "#475569", marginBottom: 6 }}>Customer Acceptance &amp; Company Stamp:</Text>
            <View style={{ height: 32 }} />
            <View style={styles.sigRule}>
              <Text style={{ fontSize: 8, color: "#64748b" }}>Authorized Signature &amp; Date</Text>
            </View>
          </View>
        </View>

        <View style={styles.footer}>
          <Text>System-generated official quotation — {data.quotationNo}</Text>
          <Text>Page 1 of 1</Text>
        </View>
      </Page>
    </Document>
  )
}
