import React from "react"
import { Document, Page, Text, View, Image, StyleSheet } from "@react-pdf/renderer"

export const SPARE_PART_INVENTORY_DOC_META = {
  documentTypeLabel: "Document Type: Level 4",
  documentTypeValue: "SUPPORTING DOCUMENTATION",
  documentTitleLabel: "Document Title:",
  documentTitleValue: "SPARE PART INVENTORY",
  documentNumberLabel: "Document Number:",
  documentNumberValue: "BOSB-MNT-P-850-001-QR02",
  companyRegLine1: "Co. No.201601013208",
  companyRegLine2: "(1184139-H)",
  departmentTitle: "HEAD OF MAINTENANCE DEPARTMENT",
  companyTitle: "BUBBLES O2 SDN BHD (BOSB)",
  issueNo: "03",
  effectiveDate: "01/07/2026",
} as const

export interface SparePartInventoryPdfRow {
  id: string
  dateStr: string
  partNo: string
  partName: string
  inDate: string
  inQuantity: string
  inBalance: string
  outDate: string
  outQuantity: string
  outBalance: string
  pic: string
}

export interface SparePartInventoryPdfPayload {
  logoUrl?: string
  rows: SparePartInventoryPdfRow[]
  startDate?: string
  endDate?: string
}

const MIN_TABLE_ROWS = 18

const styles = StyleSheet.create({
  page: {
    paddingTop: 22,
    paddingBottom: 24,
    paddingHorizontal: 32,
    fontFamily: "Helvetica",
    fontSize: 8.5,
    color: "#000000",
    backgroundColor: "#ffffff",
  },
  // Document Control Header Box (repeats on every page)
  headerWrapper: {
    width: "100%",
    marginBottom: 18,
  },
  headerBox: {
    width: "100%",
    borderWidth: 1,
    borderColor: "#000000",
    flexDirection: "row",
  },
  headerLeftCol: {
    width: "21%",
    borderRightWidth: 1,
    borderRightColor: "#000000",
    paddingVertical: 6,
    paddingHorizontal: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  logo: {
    height: 28,
    maxWidth: 130,
    objectFit: "contain",
    marginBottom: 5,
  },
  companyRegText: {
    fontSize: 8,
    textAlign: "center",
    lineHeight: 1.25,
  },
  headerRightCol: {
    width: "79%",
    flexDirection: "column",
  },
  headerTopBand: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: "#000000",
  },
  headerTopCell1: {
    width: "35%",
    borderRightWidth: 1,
    borderRightColor: "#000000",
    paddingVertical: 4,
    paddingHorizontal: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTopCell2: {
    width: "31%",
    borderRightWidth: 1,
    borderRightColor: "#000000",
    paddingVertical: 4,
    paddingHorizontal: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTopCell3: {
    width: "34%",
    paddingVertical: 4,
    paddingHorizontal: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  headerLabel: {
    fontSize: 8.5,
    textAlign: "center",
    marginBottom: 1.5,
  },
  headerBoldValue: {
    fontFamily: "Helvetica-Bold",
    fontSize: 8.5,
    textAlign: "center",
  },
  headerBottomBand: {
    flexDirection: "row",
    flexGrow: 1,
  },
  headerDeptCell: {
    width: "52%",
    borderRightWidth: 1,
    borderRightColor: "#000000",
    paddingVertical: 6,
    paddingHorizontal: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  headerDeptText: {
    fontFamily: "Helvetica-Bold",
    fontSize: 8.5,
    textAlign: "center",
    lineHeight: 1.35,
  },
  headerMetaCol: {
    width: "48%",
    flexDirection: "column",
  },
  metaRow: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: "#000000",
    flexGrow: 1,
  },
  metaRowLast: {
    flexDirection: "row",
    flexGrow: 1,
  },
  metaLabelCell: {
    width: "29%",
    borderRightWidth: 1,
    borderRightColor: "#000000",
    paddingVertical: 3,
    paddingHorizontal: 4,
    justifyContent: "center",
  },
  metaValueCell: {
    width: "71%",
    paddingVertical: 3,
    paddingHorizontal: 4,
    justifyContent: "center",
  },
  metaText: {
    fontSize: 8.5,
  },
  // Main 10-column Spare Part Inventory Table
  table: {
    width: "100%",
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: "#000000",
  },
  tableHeader: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: "#000000",
    minHeight: 30,
  },
  tableRow: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: "#000000",
    minHeight: 17,
  },
  // Column geometry (must sum to 100% and match in header + body)
  colDate: {
    width: "9%",
    borderRightWidth: 1,
    borderRightColor: "#000000",
    paddingHorizontal: 3,
    paddingVertical: 3,
    justifyContent: "center",
    alignItems: "center",
  },
  colPartNo: {
    width: "9%",
    borderRightWidth: 1,
    borderRightColor: "#000000",
    paddingHorizontal: 3,
    paddingVertical: 3,
    justifyContent: "center",
    alignItems: "center",
  },
  colPartName: {
    width: "22%",
    borderRightWidth: 1,
    borderRightColor: "#000000",
    paddingHorizontal: 4,
    paddingVertical: 3,
    justifyContent: "center",
  },
  colGroupHeader: {
    width: "24%",
    borderRightWidth: 1,
    borderRightColor: "#000000",
    flexDirection: "column",
  },
  colGroupTop: {
    borderBottomWidth: 1,
    borderBottomColor: "#000000",
    paddingVertical: 2.5,
    alignItems: "center",
    justifyContent: "center",
  },
  colGroupSubRow: {
    flexDirection: "row",
    flexGrow: 1,
  },
  colGroupBody: {
    width: "24%",
    borderRightWidth: 1,
    borderRightColor: "#000000",
    flexDirection: "row",
  },
  colSubCell: {
    flex: 1,
    borderRightWidth: 1,
    borderRightColor: "#000000",
    paddingHorizontal: 2,
    paddingVertical: 3,
    justifyContent: "center",
    alignItems: "center",
  },
  colSubCellLast: {
    flex: 1,
    paddingHorizontal: 2,
    paddingVertical: 3,
    justifyContent: "center",
    alignItems: "center",
  },
  colPic: {
    width: "12%",
    paddingHorizontal: 3,
    paddingVertical: 3,
    justifyContent: "center",
    alignItems: "center",
  },
  thText: {
    fontSize: 8.5,
    textAlign: "center",
  },
  tdTextCenter: {
    fontSize: 8,
    textAlign: "center",
  },
  tdTextLeft: {
    fontSize: 8,
    textAlign: "left",
  },
  // Signature Footer
  signatureRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 32,
    paddingHorizontal: 90,
  },
  signatureBlock: {
    width: 140,
    alignItems: "center",
  },
  signatureLine: {
    width: "100%",
    borderBottomWidth: 1,
    borderBottomColor: "#000000",
    borderBottomStyle: "dotted",
    marginBottom: 4,
    height: 18,
  },
  signatureLabel: {
    fontSize: 8.5,
    textAlign: "center",
  },
})

export function SparePartInventoryDocument({
  payload,
}: {
  payload: SparePartInventoryPdfPayload
}) {
  const { logoUrl, rows } = payload
  const emptyCount = Math.max(0, MIN_TABLE_ROWS - rows.length)
  const emptyRows = Array.from({ length: emptyCount }, (_, idx) => idx)

  return (
    <Document
      title={`${SPARE_PART_INVENTORY_DOC_META.documentNumberValue} - ${SPARE_PART_INVENTORY_DOC_META.documentTitleValue}`}
    >
      <Page size="A4" orientation="landscape" style={styles.page}>
        {/* Official Document Control Header — repeats on every page */}
        <View style={styles.headerWrapper} fixed>
          <View style={styles.headerBox}>
            {/* Left: Logo + Company Reg No */}
            <View style={styles.headerLeftCol}>
              {logoUrl ? (
                // eslint-disable-next-line jsx-a11y/alt-text
                <Image src={logoUrl} style={styles.logo} />
              ) : null}
              <Text style={styles.companyRegText}>
                {SPARE_PART_INVENTORY_DOC_META.companyRegLine1}
              </Text>
              <Text style={styles.companyRegText}>
                {SPARE_PART_INVENTORY_DOC_META.companyRegLine2}
              </Text>
            </View>

            {/* Right: Top 3 cells + Bottom Dept & Page/Issue/Date */}
            <View style={styles.headerRightCol}>
              <View style={styles.headerTopBand}>
                <View style={styles.headerTopCell1}>
                  <Text style={styles.headerLabel}>
                    {SPARE_PART_INVENTORY_DOC_META.documentTypeLabel}
                  </Text>
                  <Text style={styles.headerBoldValue}>
                    {SPARE_PART_INVENTORY_DOC_META.documentTypeValue}
                  </Text>
                </View>
                <View style={styles.headerTopCell2}>
                  <Text style={styles.headerLabel}>
                    {SPARE_PART_INVENTORY_DOC_META.documentTitleLabel}
                  </Text>
                  <Text style={styles.headerBoldValue}>
                    {SPARE_PART_INVENTORY_DOC_META.documentTitleValue}
                  </Text>
                </View>
                <View style={styles.headerTopCell3}>
                  <Text style={styles.headerLabel}>
                    {SPARE_PART_INVENTORY_DOC_META.documentNumberLabel}
                  </Text>
                  <Text style={styles.headerBoldValue}>
                    {SPARE_PART_INVENTORY_DOC_META.documentNumberValue}
                  </Text>
                </View>
              </View>

              <View style={styles.headerBottomBand}>
                <View style={styles.headerDeptCell}>
                  <Text style={styles.headerDeptText}>
                    {SPARE_PART_INVENTORY_DOC_META.departmentTitle}
                  </Text>
                  <Text style={styles.headerDeptText}>
                    {SPARE_PART_INVENTORY_DOC_META.companyTitle}
                  </Text>
                </View>

                <View style={styles.headerMetaCol}>
                  <View style={styles.metaRow}>
                    <View style={styles.metaLabelCell}>
                      <Text style={styles.metaText}>Page:</Text>
                    </View>
                    <View style={styles.metaValueCell}>
                      <Text
                        style={styles.metaText}
                        render={({ pageNumber, totalPages }) =>
                          `${pageNumber} of ${totalPages}`
                        }
                      />
                    </View>
                  </View>

                  <View style={styles.metaRow}>
                    <View style={styles.metaLabelCell}>
                      <Text style={styles.metaText}>Issue:</Text>
                    </View>
                    <View style={styles.metaValueCell}>
                      <Text style={styles.metaText}>
                        {SPARE_PART_INVENTORY_DOC_META.issueNo}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.metaRowLast}>
                    <View style={styles.metaLabelCell}>
                      <Text style={styles.metaText}>Date:</Text>
                    </View>
                    <View style={styles.metaValueCell}>
                      <Text style={styles.metaText}>
                        {SPARE_PART_INVENTORY_DOC_META.effectiveDate}
                      </Text>
                    </View>
                  </View>
                </View>
              </View>
            </View>
          </View>
        </View>

        {/* Main 10-Column Spare Part Inventory Table */}
        <View style={styles.table}>
          {/* Table Header (repeats automatically on page overflow) */}
          <View style={styles.tableHeader} fixed>
            <View style={styles.colDate}>
              <Text style={styles.thText}>Date</Text>
            </View>
            <View style={styles.colPartNo}>
              <Text style={styles.thText}>Part No</Text>
            </View>
            <View style={[styles.colPartName, { alignItems: "center" }]}>
              <Text style={styles.thText}>Part Name</Text>
            </View>
            <View style={styles.colGroupHeader}>
              <View style={styles.colGroupTop}>
                <Text style={styles.thText}>IN</Text>
              </View>
              <View style={styles.colGroupSubRow}>
                <View style={styles.colSubCell}>
                  <Text style={styles.thText}>Date</Text>
                </View>
                <View style={styles.colSubCell}>
                  <Text style={styles.thText}>Quantity</Text>
                </View>
                <View style={styles.colSubCellLast}>
                  <Text style={styles.thText}>Balance</Text>
                </View>
              </View>
            </View>
            <View style={styles.colGroupHeader}>
              <View style={styles.colGroupTop}>
                <Text style={styles.thText}>OUT</Text>
              </View>
              <View style={styles.colGroupSubRow}>
                <View style={styles.colSubCell}>
                  <Text style={styles.thText}>Date</Text>
                </View>
                <View style={styles.colSubCell}>
                  <Text style={styles.thText}>Quantity</Text>
                </View>
                <View style={styles.colSubCellLast}>
                  <Text style={styles.thText}>Balance</Text>
                </View>
              </View>
            </View>
            <View style={styles.colPic}>
              <Text style={styles.thText}>PIC</Text>
            </View>
          </View>

          {/* Data Rows */}
          {rows.map((row) => (
            <View key={row.id} style={styles.tableRow} wrap={false}>
              <View style={styles.colDate}>
                <Text style={styles.tdTextCenter}>{row.dateStr}</Text>
              </View>
              <View style={styles.colPartNo}>
                <Text style={styles.tdTextCenter}>{row.partNo}</Text>
              </View>
              <View style={styles.colPartName}>
                <Text style={styles.tdTextLeft}>{row.partName}</Text>
              </View>
              <View style={styles.colGroupBody}>
                <View style={styles.colSubCell}>
                  <Text style={styles.tdTextCenter}>{row.inDate}</Text>
                </View>
                <View style={styles.colSubCell}>
                  <Text style={styles.tdTextCenter}>{row.inQuantity}</Text>
                </View>
                <View style={styles.colSubCellLast}>
                  <Text style={styles.tdTextCenter}>{row.inBalance}</Text>
                </View>
              </View>
              <View style={styles.colGroupBody}>
                <View style={styles.colSubCell}>
                  <Text style={styles.tdTextCenter}>{row.outDate}</Text>
                </View>
                <View style={styles.colSubCell}>
                  <Text style={styles.tdTextCenter}>{row.outQuantity}</Text>
                </View>
                <View style={styles.colSubCellLast}>
                  <Text style={styles.tdTextCenter}>{row.outBalance}</Text>
                </View>
              </View>
              <View style={styles.colPic}>
                <Text style={styles.tdTextCenter}>{row.pic}</Text>
              </View>
            </View>
          ))}

          {/* Blank Grid Padding Rows to match official paper/Word sheet */}
          {emptyRows.map((idx) => (
            <View key={`empty-${idx}`} style={styles.tableRow} wrap={false}>
              <View style={styles.colDate}>
                <Text style={styles.tdTextCenter}> </Text>
              </View>
              <View style={styles.colPartNo}>
                <Text style={styles.tdTextCenter}> </Text>
              </View>
              <View style={styles.colPartName}>
                <Text style={styles.tdTextLeft}> </Text>
              </View>
              <View style={styles.colGroupBody}>
                <View style={styles.colSubCell}>
                  <Text style={styles.tdTextCenter}> </Text>
                </View>
                <View style={styles.colSubCell}>
                  <Text style={styles.tdTextCenter}> </Text>
                </View>
                <View style={styles.colSubCellLast}>
                  <Text style={styles.tdTextCenter}> </Text>
                </View>
              </View>
              <View style={styles.colGroupBody}>
                <View style={styles.colSubCell}>
                  <Text style={styles.tdTextCenter}> </Text>
                </View>
                <View style={styles.colSubCell}>
                  <Text style={styles.tdTextCenter}> </Text>
                </View>
                <View style={styles.colSubCellLast}>
                  <Text style={styles.tdTextCenter}> </Text>
                </View>
              </View>
              <View style={styles.colPic}>
                <Text style={styles.tdTextCenter}> </Text>
              </View>
            </View>
          ))}
        </View>

        {/* Bottom Signature Block */}
        <View style={styles.signatureRow} wrap={false}>
          <View style={styles.signatureBlock}>
            <View style={styles.signatureLine} />
            <Text style={styles.signatureLabel}>Checked by:</Text>
          </View>
          <View style={styles.signatureBlock}>
            <View style={styles.signatureLine} />
            <Text style={styles.signatureLabel}>Verified by:</Text>
          </View>
        </View>
      </Page>
    </Document>
  )
}
