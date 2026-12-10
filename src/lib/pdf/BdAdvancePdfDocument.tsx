/* eslint-disable jsx-a11y/alt-text */
// Reproduces the company's controlled (ISO) ADVANCE FORM. Positions, wording and rules are measured
// from the approved template: do not restyle it or add fields that are not on the paper form.
import React from "react"
import { Document, Page, Text, View, Image, StyleSheet } from "@react-pdf/renderer"
import { formatNumber, upper, wholeWords } from "@/lib/pdf/bdIsoFormat"

export type BdAdvancePdfData = {
  referenceNo: string
  requesterName: string
  staffNo?: string | null
  icNo?: string | null
  phone?: string | null
  position?: string | null
  division?: string | null
  department: string
  deptCode?: string | null
  destination: string
  activityDate: string
  personLabel?: string | null
  accommodationAmount: number
  accommodationNote?: string | null
  mealAllowanceTotal: number
  tollParkingAmount: number
  tollParkingNote?: string | null
  petrolDieselAmount: number
  petrolDieselNote?: string | null
  sampleAllocationAmount: number
  otherAmount: number
  totalAmount: number
  remarks?: string | null
  requestedAt: string
  requesterSignature?: string | null
  hodApproverName?: string | null
  hodSignature?: string | null
  hodApprovedAt?: string | null
  participants: Array<{
    staffName: string
    dailyRate: number
    daysCount: number
    amount: number
    remarks?: string | null
  }>
  logoUrl?: string
}

const BOLD = "Helvetica-Bold"
const INK = "#000000"
const SHADE = "#c4c4c4"
const THICK = 1.4
const THIN = 0.7

const ROW_HEIGHT = 14.45
const TEMPLATE_ROWS = 16
const MIN_REMARK_ROWS = 3

const styles = StyleSheet.create({
  page: { paddingTop: 56, paddingBottom: 22, fontSize: 8.2, fontFamily: "Helvetica", color: INK, backgroundColor: "#ffffff" },
  logo: { width: 230.6, height: 60.5, marginLeft: 198.4 },
  title: { fontFamily: BOLD, fontSize: 10.2, textAlign: "center", marginTop: -7.5, marginLeft: 4 },
  fields: { marginTop: 24.5, marginLeft: 51 },
  fieldRow: { flexDirection: "row", alignItems: "flex-end", minHeight: 14.6 },
  fieldLabel: { fontFamily: BOLD, paddingBottom: 2.2 },
  fieldColon: { paddingBottom: 2.2 },
  fieldValue: { borderBottomWidth: THIN, borderBottomColor: INK, paddingLeft: 1.8, paddingBottom: 2.6 },
  sectionA: { fontFamily: BOLD, fontSize: 7.5, marginTop: 14.5, marginLeft: 51.4, marginBottom: 7 },
  table: { marginLeft: 32.3, width: 530.8, fontSize: 7.5 },
  tableHead: {
    flexDirection: "row",
    height: 15.6,
    backgroundColor: SHADE,
    borderWidth: THICK,
    borderColor: INK,
    fontFamily: BOLD,
  },
  headNo: { width: 17.6, borderRightWidth: THIN, borderRightColor: INK, justifyContent: "center", alignItems: "center" },
  headDetails: { width: 431.5, paddingRight: 91, justifyContent: "center", alignItems: "center" },
  headAmount: { flex: 1, borderLeftWidth: THICK, borderLeftColor: INK, justifyContent: "center", alignItems: "center" },
  row: {
    flexDirection: "row",
    borderLeftWidth: THICK,
    borderLeftColor: INK,
    borderRightWidth: THICK,
    borderRightColor: INK,
    borderBottomWidth: THIN,
    borderBottomColor: INK,
  },
  cellNo: { width: 17.6, borderRightWidth: THIN, borderRightColor: INK, alignItems: "center", justifyContent: "center" },
  cellDetails: { width: 431.5, flexDirection: "row", alignItems: "center" },
  cellAmount: {
    flex: 1,
    borderLeftWidth: THICK,
    borderLeftColor: INK,
    paddingRight: 2.8,
    alignItems: "flex-end",
    justifyContent: "center",
  },
  itemLabel: { width: 78, marginLeft: 54.5 },
  itemDetail: { flex: 1, paddingRight: 6, paddingVertical: 1 },
  bannerText: { paddingLeft: 1.6, paddingRight: 6, paddingVertical: 1 },
  totalRow: { flexDirection: "row", height: 13.2 },
  totalLabel: { width: 450.5, paddingRight: 25.5, alignItems: "flex-end", justifyContent: "center" },
  totalValue: {
    flex: 1,
    borderWidth: THICK,
    borderTopWidth: 0,
    borderColor: INK,
    alignItems: "center",
    justifyContent: "center",
  },
  sectionB: { fontFamily: BOLD, fontSize: 7.5, marginLeft: 54.2 },
  term: { flexDirection: "row", marginLeft: 54.2, marginBottom: 3.3, fontSize: 6.6 },
  sigTable: { marginLeft: 52.8, width: 514, fontSize: 7.5, borderWidth: THICK, borderColor: INK },
  sigHead: {
    flexDirection: "row",
    height: 11.5,
    backgroundColor: SHADE,
    borderBottomWidth: THIN,
    borderBottomColor: INK,
    fontFamily: BOLD,
  },
  sigRow: { flexDirection: "row" },
  sigLabel: { width: 52.3, borderRightWidth: THIN, borderRightColor: INK, alignItems: "center", justifyContent: "center" },
  sigRequested: { width: 159.2, borderRightWidth: THIN, borderRightColor: INK, alignItems: "center", justifyContent: "center" },
  sigEndorsed: { width: 143.2, borderRightWidth: THIN, borderRightColor: INK, alignItems: "center", justifyContent: "center" },
  sigHeadCell: { borderRightWidth: 0 },
  sigImage: { height: 36, width: 120, objectFit: "contain" },
  signedName: { fontFamily: BOLD, textAlign: "center", paddingHorizontal: 4, paddingVertical: 2 },
  cashRow: { flexDirection: "row", alignItems: "flex-end", fontFamily: BOLD, fontSize: 7.5, marginLeft: 55.7 },
  thickRule: { marginLeft: 54, width: 513.5, height: 2.2, backgroundColor: INK, marginTop: 10.5 },
  accounts: { fontFamily: BOLD, fontSize: 7.5, marginLeft: 56, marginTop: 11.5 },
})

type Row = {
  no?: string
  banner?: { label: string; text: string }
  label?: string
  labelBold?: boolean
  detail?: string
  amount?: number | null
}

function buildRows(data: BdAdvancePdfData): Row[] {
  const amountOrBlank = (value: number) => (value > 0 ? value : null)
  const blank: Row = {}

  const meals: Row[] = data.participants.length
    ? data.participants.map((p) => ({
        detail: `${upper(p.staffName)} (RM${p.dailyRate} X ${p.daysCount} DAYS)${p.remarks ? ` ${upper(p.remarks)}` : ""}`,
        amount: p.amount,
      }))
    : [{ amount: amountOrBlank(data.mealAllowanceTotal) }]
  meals[0] = { ...meals[0], no: "2", label: "MEAL ALLOWANCE:" }

  const remarks: Row[] = []
  if (data.sampleAllocationAmount > 0) {
    remarks.push({ detail: "ALLOCATION TO BUY SAMPLE PRODUCTS", amount: data.sampleAllocationAmount })
  }
  if (data.otherAmount > 0) remarks.push({ detail: "OTHERS", amount: data.otherAmount })
  for (const line of upper(data.remarks).split(/\r?\n/)) {
    if (line.trim()) remarks.push({ detail: line.trim() })
  }
  while (remarks.length < MIN_REMARK_ROWS) remarks.push({})
  remarks[0] = { ...remarks[0], no: "5", label: "REMARKS", labelBold: true }

  return [
    { banner: { label: "DATE:", text: data.activityDate } },
    { banner: { label: "PLACE:", text: upper(data.destination) } },
    { banner: { label: "PERSON:", text: upper(data.personLabel || data.requesterName) } },
    blank,
    { no: "1", label: "ACCOMMODATION", detail: upper(data.accommodationNote), amount: amountOrBlank(data.accommodationAmount) },
    blank,
    ...meals,
    blank,
    { no: "3", label: "TOLL | PARKING", detail: upper(data.tollParkingNote), amount: amountOrBlank(data.tollParkingAmount) },
    blank,
    { no: "4", label: "PETROL | DIESEL", detail: upper(data.petrolDieselNote), amount: amountOrBlank(data.petrolDieselAmount) },
    blank,
    ...remarks,
  ]
}

function Field({ label, value, widths }: { label: string; value?: string | null; widths: [number, number, number] }) {
  return (
    <View style={styles.fieldRow}>
      <Text style={[styles.fieldLabel, { width: widths[0] }]}>{label}</Text>
      <Text style={[styles.fieldColon, { width: widths[1] }]}>:</Text>
      <Text style={[styles.fieldValue, { width: widths[2] }]}>{upper(value) || " "}</Text>
    </View>
  )
}

const LEFT_FIELD: [number, number, number] = [53, 22, 167.6]
const RIGHT_FIELD: [number, number, number] = [64.7, 16, 158]

export function BdAdvancePdfDocument({ data }: { data: BdAdvancePdfData }) {
  const rows = buildRows(data)
  const isLong = rows.length > TEMPLATE_ROWS
  // A large team squeezes the rows, and then the blank space around section B, so the form stays on
  // one page. Past that point it runs on to a second page.
  const rowHeight = isLong ? Math.max(10.4, (ROW_HEIGHT * TEMPLATE_ROWS + 20) / rows.length) : ROW_HEIGHT
  const gap = (normal: number, tight: number) => (isLong ? tight : normal)

  return (
    <Document title={data.referenceNo}>
      <Page size="A4" orientation="portrait" style={styles.page}>
        {data.logoUrl ? <Image src={data.logoUrl} style={styles.logo} /> : <View style={styles.logo} />}
        <Text style={styles.title}>ADVANCE FORM</Text>

        <View style={styles.fields}>
          {([
            ["NAME", data.requesterName, "STAFF NO.", data.staffNo],
            ["POSITION", data.position, "DIVISION", data.division],
            ["NRIC NO.", data.icNo, "DEPARTMENT", data.department],
            ["TEL NO.", data.phone, "DEPT. CODE", data.deptCode || data.department],
          ] as const).map(([leftLabel, leftValue, rightLabel, rightValue]) => (
            <View key={leftLabel} style={{ flexDirection: "row", alignItems: "flex-end" }}>
              <View style={{ width: 272.3 }}><Field label={leftLabel} value={leftValue} widths={LEFT_FIELD} /></View>
              <Field label={rightLabel} value={rightValue} widths={RIGHT_FIELD} />
            </View>
          ))}
        </View>

        <Text style={styles.sectionA}>A.   REQUEST FOR ADVANCE</Text>
        <View style={styles.table}>
          <View style={styles.tableHead} fixed>
            <View style={styles.headNo}><Text>NO</Text></View>
            <View style={styles.headDetails}><Text>DETAILS OF ADVANCE</Text></View>
            <View style={styles.headAmount}><Text>AMOUNT (RM)</Text></View>
          </View>
          {rows.map((row, i) => (
            <View
              key={i}
              wrap={false}
              style={[
                styles.row,
                { minHeight: rowHeight },
                i === rows.length - 1 ? { borderBottomWidth: THICK } : {},
              ]}
            >
              <View style={styles.cellNo}><Text>{row.no || ""}</Text></View>
              <View style={styles.cellDetails}>
                {row.banner ? (
                  <Text style={styles.bannerText} hyphenationCallback={wholeWords}>
                    <Text style={{ fontFamily: BOLD }}>{row.banner.label}</Text> {row.banner.text}
                  </Text>
                ) : (
                  <>
                    <Text style={[styles.itemLabel, row.labelBold ? { fontFamily: BOLD } : {}]}>{row.label || ""}</Text>
                    <Text style={styles.itemDetail} hyphenationCallback={wholeWords}>{row.detail || ""}</Text>
                  </>
                )}
              </View>
              <View style={styles.cellAmount}>
                <Text>{row.amount != null ? formatNumber(row.amount) : ""}</Text>
              </View>
            </View>
          ))}
          <View style={styles.totalRow} wrap={false}>
            <View style={styles.totalLabel}><Text style={{ fontFamily: BOLD }}>TOTAL</Text></View>
            <View style={styles.totalValue}><Text style={{ fontFamily: BOLD }}>{formatNumber(data.totalAmount)}</Text></View>
          </View>
        </View>

        <View wrap={false}>
          <Text style={[styles.sectionB, { marginTop: gap(31, 14), marginBottom: gap(8.5, 6) }]}>B.  TERMS AND CONDITIONS</Text>
          {[
            "I am responsible for the advance taken and will submit the relevant documents upon claims accordingly.",
            "I confirm the accuracy of the above stated expenses and accept full responsibility for any matters relating to it.",
            "A salary deduction will be effected upon failure to comply with the above conditions.",
          ].map((term, i) => (
            <View key={i} style={styles.term}>
              <Text style={{ width: 10.8 }}>{i + 1}.</Text>
              <Text>{term}</Text>
            </View>
          ))}

          <View style={[styles.sigTable, { marginTop: gap(8, 6) }]}>
            <View style={styles.sigHead}>
              <View style={styles.sigLabel} />
              <View style={[styles.sigRequested, styles.sigHeadCell, { paddingLeft: 25 }]}><Text>REQUESTED BY</Text></View>
              <View style={[styles.sigEndorsed, styles.sigHeadCell]}><Text>ENDORSED BY</Text></View>
              <View style={{ flex: 1, paddingLeft: 20, justifyContent: "center" }}><Text>APPROVED BY</Text></View>
            </View>
            {/* APPROVED BY is signed by hand on the printed form, so the system never fills it in. */}
            <View style={[styles.sigRow, { height: 40.5, borderBottomWidth: THIN, borderBottomColor: INK }]}>
              <View style={styles.sigLabel}><Text>SIGNATURE</Text></View>
              <View style={styles.sigRequested}>
                {data.requesterSignature ? <Image src={data.requesterSignature} style={styles.sigImage} /> : null}
              </View>
              <View style={styles.sigEndorsed}>
                {data.hodSignature ? <Image src={data.hodSignature} style={styles.sigImage} /> : null}
              </View>
            </View>
            <View style={[styles.sigRow, { minHeight: 15, borderBottomWidth: THIN, borderBottomColor: INK }]}>
              <View style={styles.sigLabel}><Text>NAME</Text></View>
              <View style={styles.sigRequested}><Text style={styles.signedName}>{upper(data.requesterName)}</Text></View>
              <View style={styles.sigEndorsed}><Text style={styles.signedName}>{upper(data.hodApproverName)}</Text></View>
            </View>
            <View style={[styles.sigRow, { height: 36 }]}>
              <View style={styles.sigLabel}><Text>DATE</Text></View>
              <View style={styles.sigRequested}><Text style={{ fontFamily: BOLD }}>{data.requestedAt}</Text></View>
              <View style={styles.sigEndorsed}><Text style={{ fontFamily: BOLD }}>{data.hodApprovedAt || ""}</Text></View>
            </View>
          </View>

          <View style={[styles.cashRow, { marginTop: gap(56.5, 26) }]}>
            <Text style={{ width: 89.2 }}>CASH  RECEIVED  BY :</Text>
            <View style={{ width: 126.3, borderBottomWidth: THIN, borderBottomColor: INK }} />
            <Text style={{ width: 37, marginLeft: 139.6 }}>DATE  :</Text>
            <View style={{ width: 89.6, borderBottomWidth: THIN, borderBottomColor: INK }} />
          </View>
          <View style={styles.thickRule} />
          <Text style={styles.accounts}>FOR ACCOUNTS DEPARTMENT USE ONLY</Text>
        </View>
      </Page>
    </Document>
  )
}
