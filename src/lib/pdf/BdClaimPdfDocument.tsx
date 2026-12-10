/* eslint-disable jsx-a11y/alt-text */
// Reproduces the company's controlled (ISO) Travel & Expenses Voucher. Positions and wording are
// measured from the approved template, including its own spelling ("reffered", "Balanced to be
// claimed"): do not restyle it, correct it or add fields that are not on the paper form.
import React from "react"
import { Document, Page, Text, View, Image, StyleSheet } from "@react-pdf/renderer"
import { BD_COMPANY_ENTITIES, type BdCompanyEntityCode } from "@/lib/business-development/constants"
import { upper, wholeWords } from "@/lib/pdf/bdIsoFormat"

export type BdClaimPdfData = {
  referenceNo: string
  companyEntity: string
  requesterName: string
  department: string
  personTeamLabel?: string | null
  venue?: string | null
  eventPeriod: string
  totalExpenses: number
  advanceClaimTotal: number
  balanceToClaim: number
  remarks?: string | null
  submittedAt: string
  requesterSignature?: string | null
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
  }>
  logoUrl?: string
}

const BOLD = "Helvetica-Bold"
const INK = "#000000"
const LINE = 0.6
const HEAVY = 1

const ROW_HEIGHT = 8.25
const TEMPLATE_ROWS = 16

const W_DATE = 89.8
const W_DESC = 196.9
const W_ADVANCE = 44
const W_TOTAL = 46.6
const W_OTHERS = 66.4

const EXPENSE_COLUMNS = [
  { id: "ENTERTAINMENT", lines: ["Entertainment", "(RM)"], width: 49.5 },
  { id: "MILEAGE", lines: ["Mileage", "(RM)"], width: 44 },
  { id: "HOTEL", lines: ["Hotel/Accom"], width: 41.8 },
  { id: "SITE_ALLOWANCE", lines: ["Site Allowance"], width: 43.3 },
  { id: "MEAL_ALLOWANCE", lines: ["Meal", "Allowance"], width: 35.9 },
  { id: "TELEPHONE", lines: ["Telephone /", "Subscription"], width: 40.3 },
  { id: "PURCHASE_OF_ITEMS", lines: ["Buy Items"], width: 38.9 },
  { id: "OTHERS_TOLL_PARKING_TAXI", lines: ["Others", "Tolls/Parking/Taxi"], width: W_OTHERS },
]

// The order in which the template lists its groups of expenses.
const ROW_ORDER = [
  "HOTEL",
  "MILEAGE",
  "MEAL_ALLOWANCE",
  "SITE_ALLOWANCE",
  "ENTERTAINMENT",
  "TELEPHONE",
  "PURCHASE_OF_ITEMS",
  "OTHERS_TOLL_PARKING_TAXI",
]

const W_EXPENSES = EXPENSE_COLUMNS.reduce((sum, c) => sum + c.width, 0) + W_ADVANCE
const TABLE_WIDTH = W_DATE + W_DESC + W_EXPENSES + W_TOTAL

const styles = StyleSheet.create({
  page: { paddingTop: 73.4, paddingBottom: 30, paddingLeft: 51, fontSize: 5.2, fontFamily: "Helvetica", color: INK, backgroundColor: "#ffffff" },
  logo: { width: 143.3, height: 37.6, marginLeft: -4.7 },
  company: { fontFamily: BOLD, fontSize: 3.5, marginTop: -6.6, marginLeft: 0.6, marginBottom: -0.8 },
  fieldRow: { flexDirection: "row", alignItems: "flex-end", minHeight: 8.25, fontFamily: BOLD, fontSize: 5.6 },
  fieldLabel: { width: W_DATE, paddingLeft: 1, paddingBottom: 0.8 },
  fieldValue: { width: W_DESC, paddingLeft: 1, paddingBottom: 0.8, borderBottomWidth: LINE, borderBottomColor: INK },
  table: { width: TABLE_WIDTH, marginTop: 2 },
  head: { flexDirection: "row", height: 33.5, borderWidth: HEAVY, borderColor: INK },
  headCell: { alignItems: "center", justifyContent: "center", borderRightWidth: LINE, borderRightColor: INK },
  headText: { fontSize: 5.8, textAlign: "center", lineHeight: 1.45 },
  headBold: { fontSize: 5.8, fontFamily: BOLD },
  row: {
    flexDirection: "row",
    minHeight: ROW_HEIGHT,
    borderLeftWidth: HEAVY,
    borderLeftColor: INK,
    borderRightWidth: HEAVY,
    borderRightColor: INK,
    borderBottomWidth: LINE,
    borderBottomColor: INK,
  },
  cell: { borderRightWidth: LINE, borderRightColor: INK, justifyContent: "center" },
  amount: { textAlign: "right", paddingRight: 2.6 },
  totalText: { fontFamily: BOLD, textAlign: "center" },
  lower: { flexDirection: "row", width: TABLE_WIDTH + 1.5, marginTop: 25 },
  reminderBox: { width: 380, minHeight: 111.5, marginLeft: 1.2, borderWidth: LINE, borderColor: INK, paddingLeft: 1.2, paddingRight: 4, paddingBottom: 3, fontFamily: BOLD, fontSize: 4.5 },
  reminderItem: { marginLeft: 2, marginTop: 6.9 },
  signatures: { width: 314, height: 112, marginLeft: 42.7, position: "relative", fontSize: 4.5, fontFamily: BOLD },
})

function plain(value: number): string {
  return Number(value || 0).toFixed(2)
}

type Row = {
  date?: string
  label?: string
  text?: string
  indent?: boolean
  category?: string
  amount?: number
}

function buildRows(data: BdClaimPdfData): Row[] {
  const rows: Row[] = [
    { date: "DATE:", label: "PERSON:", text: upper(data.personTeamLabel || data.requesterName) },
    { date: data.eventPeriod, label: "PLACE:", text: upper(data.venue) },
  ]

  // An unrecognised category still has to be counted, so it prints under "Others".
  const categoryOf = (c: string) => (ROW_ORDER.includes(c) ? c : "OTHERS_TOLL_PARKING_TAXI")

  for (const category of ROW_ORDER) {
    const group = data.items.filter((item) => categoryOf(item.category) === category)
    if (!group.length) continue
    const isMeal = category === "MEAL_ALLOWANCE"
    rows.push({})
    group.forEach((item, i) => {
      const parts = [upper(item.staffName), upper(item.description), upper(item.timeWindowNote)].filter(
        (part) => part && !(isMeal && part === "MEAL ALLOWANCE"),
      )
      rows.push({
        date: item.expenseDate || undefined,
        label: isMeal && i === 0 ? "MEAL ALLOWANCE" : undefined,
        indent: isMeal,
        text: Array.from(new Set(parts)).join(" "),
        category,
        amount: item.amount,
      })
    })
  }

  rows.push({})
  while (rows.length < TEMPLATE_ROWS) rows.push({})
  return rows
}

function Signature({
  top,
  labels,
  image,
  name,
  date,
}: {
  top: number
  labels: string[]
  image?: string | null
  name?: string | null
  date?: string | null
}) {
  return (
    <>
      <View style={{ position: "absolute", left: 0, top: top - 2.4 }}>
        {labels.map((label) => (
          <Text key={label} style={{ height: 6.25 }}>{label}</Text>
        ))}
      </View>
      {image ? (
        <Image src={image} style={{ position: "absolute", left: 220, top: top - 12, width: 62, height: 17, objectFit: "contain" }} />
      ) : null}
      <View style={{ position: "absolute", left: 157, top, width: 157, borderTopWidth: LINE, borderTopColor: INK, paddingTop: 1.6, paddingLeft: 1 }}>
        {name ? <Text style={{ height: 6 }}>{upper(name)}</Text> : null}
        <Text>{date || ""}</Text>
      </View>
    </>
  )
}

export function BdClaimPdfDocument({ data }: { data: BdClaimPdfData }) {
  const entity =
    BD_COMPANY_ENTITIES[data.companyEntity as BdCompanyEntityCode] || BD_COMPANY_ENTITIES.BOMSB
  const rows = buildRows(data)
  const columnTotal = (id: string) =>
    rows.reduce((sum, row) => sum + (row.category === id ? row.amount || 0 : 0), 0)

  return (
    <Document title={data.referenceNo}>
      <Page size="A4" orientation="landscape" style={styles.page}>
        {data.logoUrl ? <Image src={data.logoUrl} style={styles.logo} /> : <View style={styles.logo} />}
        <Text style={styles.company}>{entity.legalName}</Text>
        {[
          ["NAME :", upper(data.requesterName)],
          ["DEPT :", upper(data.department)],
          ["DATE :", data.submittedAt],
        ].map(([label, value]) => (
          <View key={label} style={styles.fieldRow}>
            <Text style={styles.fieldLabel}>{label}</Text>
            <Text style={styles.fieldValue}>{value || " "}</Text>
          </View>
        ))}

        <View style={styles.table}>
          <View style={styles.head} fixed>
            <View style={[styles.headCell, { width: W_DATE }]}><Text style={styles.headBold}>Date</Text></View>
            <View style={[styles.headCell, { width: W_DESC, borderRightWidth: HEAVY }]}><Text style={styles.headBold}>Description</Text></View>
            <View style={{ width: W_EXPENSES, borderRightWidth: HEAVY, borderRightColor: INK }}>
              <View style={{ height: 8.1, borderBottomWidth: LINE, borderBottomColor: INK, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ fontFamily: BOLD }}>EXPENSES</Text>
              </View>
              <View style={{ flexDirection: "row", flex: 1 }}>
                {EXPENSE_COLUMNS.map((c) => (
                  <View key={c.id} style={[styles.headCell, { width: c.width }]}>
                    {c.lines.map((line) => <Text key={line} style={styles.headText}>{line}</Text>)}
                  </View>
                ))}
                <View style={[styles.headCell, { flex: 1, borderRightWidth: 0 }]}>
                  <Text style={styles.headText}>Advance Claim</Text>
                  <Text style={styles.headText}>Total</Text>
                </View>
              </View>
            </View>
            <View style={[styles.headCell, { flex: 1, borderRightWidth: 0 }]}><Text style={styles.headBold}>TOTAL</Text></View>
          </View>

          {rows.map((row, i) => (
            <View key={i} style={styles.row} wrap={false}>
              <View style={[styles.cell, { width: W_DATE, paddingLeft: 0.8 }]}>
                <Text style={row.date === "DATE:" ? { fontFamily: BOLD } : {}}>{row.date || ""}</Text>
              </View>
              <View style={[styles.cell, { width: W_DESC, paddingLeft: 0.8, flexDirection: "row", alignItems: "center", justifyContent: "flex-start" }]}>
                {row.indent ? (
                  <>
                    <Text style={{ width: 56, fontFamily: BOLD }}>{row.label || ""}</Text>
                    <Text style={{ flex: 1, paddingVertical: 0.6 }} hyphenationCallback={wholeWords}>{row.text || ""}</Text>
                  </>
                ) : (
                  <Text style={{ flex: 1, paddingVertical: 0.6 }} hyphenationCallback={wholeWords}>
                    {row.label ? <Text style={{ fontFamily: BOLD }}>{`${row.label} `}</Text> : null}
                    {row.text || ""}
                  </Text>
                )}
              </View>
              {EXPENSE_COLUMNS.map((c) => (
                <View key={c.id} style={[styles.cell, { width: c.width }]}>
                  <Text style={styles.amount}>{row.category === c.id ? plain(row.amount || 0) : ""}</Text>
                </View>
              ))}
              <View style={[styles.cell, { width: W_ADVANCE }]} />
              <View style={{ flex: 1, justifyContent: "center" }}>
                <Text style={[styles.totalText, { fontSize: 6.2 }]}>{row.amount != null ? plain(row.amount) : ""}</Text>
              </View>
            </View>
          ))}

          <View wrap={false}>
            <View style={[styles.row, { borderBottomWidth: HEAVY }]}>
              <View style={[styles.cell, { width: W_DATE }]} />
              <View style={[styles.cell, { width: W_DESC, alignItems: "flex-end", paddingRight: 1 }]}><Text style={{ fontSize: 7.2 }}>Total</Text></View>
              {EXPENSE_COLUMNS.map((c) => (
                <View key={c.id} style={[styles.cell, { width: c.width }]}><Text style={styles.totalText}>{plain(columnTotal(c.id))}</Text></View>
              ))}
              <View style={[styles.cell, { width: W_ADVANCE }]}><Text style={styles.totalText}>{plain(data.advanceClaimTotal)}</Text></View>
              <View style={{ flex: 1, justifyContent: "center" }}><Text style={styles.totalText}>{plain(data.totalExpenses)}</Text></View>
            </View>
            <View
              style={{
                flexDirection: "row",
                alignSelf: "flex-end",
                width: W_OTHERS + W_ADVANCE + W_TOTAL,
                height: ROW_HEIGHT,
                borderWidth: HEAVY,
                borderTopWidth: 0,
                borderColor: INK,
              }}
            >
              <View style={[styles.cell, { width: W_OTHERS + W_ADVANCE, alignItems: "flex-end", paddingRight: 1 }]}>
                <Text style={{ fontFamily: BOLD }}>Balanced to be claimed</Text>
              </View>
              <View style={{ flex: 1, justifyContent: "center" }}><Text style={styles.totalText}>{plain(data.balanceToClaim)}</Text></View>
            </View>
          </View>
        </View>

        <View style={styles.lower} wrap={false}>
          <View style={styles.reminderBox}>
            <Text style={{ marginTop: 8 }}>Reminder :</Text>
            <Text style={styles.reminderItem}>-   TEV submitted must be attached with  Report</Text>
            <Text style={styles.reminderItem}>-   All TEV must be submitted before 1st every month</Text>
            <Text style={styles.reminderItem}>-   Please glue your receipt on A4 paper</Text>
            <Text style={styles.reminderItem}>-   All claims must be reffered to Human Resources Policy &amp; Procedure Manual</Text>
            <Text style={{ marginTop: 8.4 }}>Notes :</Text>
            <Text style={{ marginTop: 2, fontFamily: "Helvetica" }}>{upper(data.remarks)}</Text>
          </View>
          <View style={styles.signatures}>
            <Signature top={1.5} labels={["Submitted by:", "Date:"]} image={data.requesterSignature} date={data.submittedAt} />
            <Signature top={20.2} labels={["Approved by:", "HOD", "Date:"]} image={data.hodSignature} name={data.hodApproverName} date={data.hodApprovedAt} />
            <Signature top={44.8} labels={["Reviewed by:", "HRA Dept.", "Date:"]} image={data.hrSignature} name={data.hrReviewerName} date={data.hrReviewedAt} />
            <Signature top={69.4} labels={["Approval by:", "Accountant", "Date:"]} image={data.accountantSignature} name={data.accountantName} date={data.accountantApprovedAt} />
            <Signature top={94.2} labels={["Final Approval by:", "GM/MD", "Date:"]} image={data.mdSignature} name={data.mdApproverName} date={data.mdApprovedAt} />
          </View>
        </View>
      </Page>
    </Document>
  )
}
