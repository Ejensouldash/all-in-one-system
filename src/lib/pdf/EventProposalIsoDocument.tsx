import React from "react"
import { Document, Page, Text, View, Image, StyleSheet } from "@react-pdf/renderer"
import type {
  ProposalImageItem,
  ProposalChecklistItem,
  ProposalMerchandiseItem,
  ProposalAssetItem,
  ProposalDesignItem,
  ProposalCoreTeamMember,
  ProposalAdditionalManpower,
  ProposalBudgetItem,
  ProposalAttachmentItem,
  ProposalStatus,
} from "@/app/actions/marketing-event-proposal"

export interface EventProposalPdfData {
  documentNo: string
  issueNo: string
  proposalDate: string
  preparedBy: string

  // Requisition Info
  requestNumber: string
  eventName: string
  eventType: string
  organizer: string
  eventDates: string
  department: string
  requesterName: string
  picContactName: string
  picContactNumber: string
  requirements: string[]

  // 1. Overview
  eventSummary: string
  objectives: string
  targetAudience: string
  expectedCrowd: string
  tentativeSchedule: string

  // 2. Booth Setup & Location
  venueName: string
  venueAddress: string
  hallZone: string
  boothNumber: string
  boothSize: string
  setupDateTime: string
  teardownDateTime: string
  utilitiesRequired: string[]
  boothNotes: string
  boothLayoutImages: ProposalImageItem[]

  // 3. Checklist
  checklistItems: ProposalChecklistItem[]

  // 4. Merchandise & Assets
  merchandiseItems: ProposalMerchandiseItem[]
  assetItems: ProposalAssetItem[]

  // 5. Design & Collaterals
  designItems: ProposalDesignItem[]
  designReferenceImages: ProposalImageItem[]

  // 6. Manpower
  coreTeam: ProposalCoreTeamMember[]
  needsAdditionalManpower: boolean
  additionalManpowerCount: number
  additionalManpowerList: ProposalAdditionalManpower[]
  manpowerNotes: string

  // 7. Estimated Budget
  budgetItems: ProposalBudgetItem[]
  totalEstimatedBudget: number

  // 8. Others
  otherNotes: string
  safetyAndRiskNotes: string
  otherAttachments: ProposalAttachmentItem[]

  // 9. Workflow
  status: ProposalStatus
  submittedBy?: string | null
  submittedAt?: string | null
  approvedBy?: string | null
  approvedAt?: string | null
  approvalRemarks?: string | null
  approvalSignatureUrl?: string | null
  rejectedBy?: string | null
  rejectedAt?: string | null
  rejectionReason?: string | null

  logoDataUri?: string | null
}

const C = {
  ink: "#0f172a",
  navy: "#0a2540",
  body: "#334155",
  muted: "#64748b",
  faint: "#94a3b8",
  line: "#e2e8f0",
  lineLight: "#f1f5f9",
  brand: "#0d9488", // Bubbles O2 Teal
  brandDark: "#0f766e",
  brandSoft: "#f0fdfa",
  brandBorder: "#ccfbf1",
  cyan: "#0284c7",
  cyanSoft: "#f0f9ff",
  emerald: "#059669",
  emeraldSoft: "#ecfdf5",
  emeraldBorder: "#a7f3d0",
  amber: "#d97706",
  amberSoft: "#fffbeb",
  amberBorder: "#fde68a",
  rose: "#e11d48",
  roseSoft: "#fff1f2",
  roseBorder: "#fecdd3",
  white: "#ffffff",
  cardBg: "#f8fafc",
}

const s = StyleSheet.create({
  page: {
    paddingTop: 68,
    paddingBottom: 46,
    paddingHorizontal: 36,
    fontSize: 8.4,
    color: C.body,
    fontFamily: "Helvetica",
    backgroundColor: C.white,
  },

  // Running ISO Header
  isoHeaderContainer: {
    position: "absolute",
    top: 14,
    left: 36,
    right: 36,
    borderWidth: 1,
    borderColor: "#cbd5e1",
    flexDirection: "row",
    height: 46,
    backgroundColor: C.white,
  },
  isoHeaderColLeft: {
    width: "26%",
    padding: 3,
    borderRightWidth: 1,
    borderRightColor: "#cbd5e1",
    justifyContent: "center",
    alignItems: "center",
  },
  isoHeaderLogo: {
    maxHeight: 26,
    maxWidth: 90,
    objectFit: "contain",
  },
  isoHeaderCoText: {
    fontSize: 5.5,
    color: C.muted,
    textAlign: "center",
    marginTop: 1,
  },
  isoHeaderColCenter: {
    width: "48%",
    padding: 3,
    borderRightWidth: 1,
    borderRightColor: "#cbd5e1",
    justifyContent: "center",
  },
  isoHeaderTitleLabel: {
    fontSize: 6,
    color: C.muted,
    textTransform: "uppercase",
  },
  isoHeaderTitleVal: {
    fontSize: 8.5,
    fontFamily: "Helvetica-Bold",
    color: C.ink,
    marginTop: 1,
  },
  isoHeaderDeptVal: {
    fontSize: 6,
    color: C.brandDark,
    fontFamily: "Helvetica-Bold",
    marginTop: 1,
  },
  isoHeaderColRight: {
    width: "26%",
    padding: 3,
    justifyContent: "space-between",
  },
  isoHeaderRightRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    fontSize: 5.8,
    color: C.muted,
  },
  isoHeaderRightVal: {
    fontFamily: "Helvetica-Bold",
    color: C.ink,
  },

  // Running Footer
  footer: {
    position: "absolute",
    bottom: 16,
    left: 36,
    right: 36,
    borderTopWidth: 1,
    borderTopColor: C.line,
    paddingTop: 6,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    fontSize: 6.8,
    color: C.muted,
  },

  // Hero Banner
  heroBanner: {
    backgroundColor: C.cardBg,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: C.brandBorder,
    padding: 12,
    marginBottom: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  heroDocNo: {
    fontSize: 7.4,
    fontFamily: "Helvetica-Bold",
    color: C.brandDark,
    letterSpacing: 0.4,
  },
  heroTitle: {
    fontSize: 15,
    fontFamily: "Helvetica-Bold",
    color: C.ink,
    marginTop: 2,
  },
  heroSub: {
    fontSize: 7.6,
    color: C.muted,
    marginTop: 3,
  },
  statusBadge: {
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
    alignItems: "center",
  },
  statusBadgeText: {
    fontSize: 7.8,
    fontFamily: "Helvetica-Bold",
  },

  // Section Card
  secCard: {
    marginBottom: 10,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 5,
    overflow: "hidden",
  },
  secHeader: {
    backgroundColor: C.brandSoft,
    borderBottomWidth: 1,
    borderBottomColor: C.brandBorder,
    paddingVertical: 4.5,
    paddingHorizontal: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  secHeaderTitle: {
    fontSize: 8.8,
    fontFamily: "Helvetica-Bold",
    color: C.brandDark,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  secHeaderSub: {
    fontSize: 6.8,
    color: C.muted,
  },
  secBody: {
    padding: 8,
  },

  // Key Value Grid
  kvRow: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: C.lineLight,
    paddingVertical: 3.5,
  },
  kvLabel: {
    width: "30%",
    fontSize: 7.4,
    fontFamily: "Helvetica-Bold",
    color: C.muted,
  },
  kvValue: {
    width: "70%",
    fontSize: 8,
    color: C.ink,
    lineHeight: 1.35,
  },

  // Two-column compact KV box
  twoColRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 6,
  },
  miniInfoBox: {
    flex: 1,
    backgroundColor: C.cardBg,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 4,
    padding: 6,
  },
  miniLabel: {
    fontSize: 6.5,
    fontFamily: "Helvetica-Bold",
    color: C.muted,
    textTransform: "uppercase",
    marginBottom: 2,
  },
  miniValue: {
    fontSize: 8.2,
    fontFamily: "Helvetica-Bold",
    color: C.ink,
  },

  // Text block
  subHeading: {
    fontSize: 7.6,
    fontFamily: "Helvetica-Bold",
    color: C.navy,
    textTransform: "uppercase",
    marginTop: 6,
    marginBottom: 3,
  },
  paragraphBox: {
    backgroundColor: C.cardBg,
    borderWidth: 1,
    borderColor: C.lineLight,
    borderRadius: 4,
    padding: 6,
    fontSize: 8,
    color: C.body,
    lineHeight: 1.4,
  },

  // Table Styling
  table: {
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 4,
    overflow: "hidden",
    marginTop: 4,
  },
  tableHeader: {
    flexDirection: "row",
    backgroundColor: "#f1f5f9",
    borderBottomWidth: 1,
    borderBottomColor: C.line,
    paddingVertical: 4.5,
    paddingHorizontal: 6,
  },
  tableHeaderCol: {
    fontSize: 6.8,
    fontFamily: "Helvetica-Bold",
    color: C.muted,
    textTransform: "uppercase",
  },
  tableRow: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: C.lineLight,
    paddingVertical: 4,
    paddingHorizontal: 6,
    alignItems: "flex-start",
  },
  tableRowStriped: {
    backgroundColor: "#fafbfc",
  },
  tableTotalRow: {
    flexDirection: "row",
    backgroundColor: C.brandSoft,
    borderTopWidth: 1,
    borderTopColor: C.brandBorder,
    paddingVertical: 5,
    paddingHorizontal: 6,
    alignItems: "center",
  },
  cellText: {
    fontSize: 7.6,
    color: C.ink,
    lineHeight: 1.3,
  },
  cellMuted: {
    fontSize: 7,
    color: C.muted,
    lineHeight: 1.25,
  },

  // Pills
  pillGroup: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 4,
    marginTop: 2,
  },
  pill: {
    backgroundColor: C.brandSoft,
    borderWidth: 1,
    borderColor: C.brandBorder,
    borderRadius: 3,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  pillText: {
    fontSize: 6.8,
    fontFamily: "Helvetica-Bold",
    color: C.brandDark,
  },

  // Images grid
  imageGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 6,
  },
  imageCard: {
    width: "48%",
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 4,
    padding: 5,
    backgroundColor: C.cardBg,
    alignItems: "center",
  },
  cardImg: {
    width: "100%",
    height: 125,
    objectFit: "contain",
    borderRadius: 2,
  },
  imageCaption: {
    fontSize: 7,
    fontFamily: "Helvetica-Bold",
    color: C.ink,
    textAlign: "center",
    marginTop: 3,
  },
  imageSubCaption: {
    fontSize: 6.4,
    color: C.muted,
    textAlign: "center",
    marginTop: 1,
  },

  // Alert callout
  calloutAmber: {
    backgroundColor: C.amberSoft,
    borderWidth: 1,
    borderColor: C.amberBorder,
    borderRadius: 4,
    padding: 6,
    marginTop: 6,
  },
  calloutRose: {
    backgroundColor: C.roseSoft,
    borderWidth: 1,
    borderColor: C.roseBorder,
    borderRadius: 4,
    padding: 6,
    marginTop: 6,
  },
  calloutEmerald: {
    backgroundColor: C.emeraldSoft,
    borderWidth: 1,
    borderColor: C.emeraldBorder,
    borderRadius: 4,
    padding: 6,
    marginTop: 6,
  },

  // Sign-off section
  signContainer: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 10,
    marginTop: 6,
  },
  signBox: {
    flex: 1,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 4,
    padding: 8,
    backgroundColor: C.cardBg,
  },
  signTitle: {
    fontSize: 7,
    fontFamily: "Helvetica-Bold",
    color: C.muted,
    textTransform: "uppercase",
    marginBottom: 4,
  },
  signName: {
    fontSize: 9,
    fontFamily: "Helvetica-Bold",
    color: C.ink,
    marginTop: 14,
  },
  signDate: {
    fontSize: 7,
    color: C.muted,
    marginTop: 2,
  },
  emptyText: {
    fontSize: 7.5,
    color: C.faint,
    fontStyle: "italic",
    paddingVertical: 4,
  },
})

function formatCurrency(val: number): string {
  return `RM ${(Number(val) || 0).toLocaleString("en-MY", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

function IsoRunningHeader({
  logoDataUri,
  issueNo,
}: {
  logoDataUri?: string | null
  issueNo: string
}) {
  return (
    <View style={s.isoHeaderContainer} fixed>
      <View style={s.isoHeaderColLeft}>
        {logoDataUri ? (
          <Image src={logoDataUri} style={s.isoHeaderLogo} />
        ) : (
          <Text style={{ fontSize: 9, fontFamily: "Helvetica-Bold", color: C.brandDark }}>
            BUBBLES O2
          </Text>
        )}
        <Text style={s.isoHeaderCoText}>Co. No. 201401003259 (1079333-K)</Text>
      </View>
      <View style={s.isoHeaderColCenter}>
        <Text style={s.isoHeaderTitleLabel}>Doc Type: Level 4 Supporting Documentation</Text>
        <Text style={s.isoHeaderTitleVal}>EVENT PROPOSAL</Text>
        <Text style={s.isoHeaderDeptVal}>BUBBLES O2 MARKETING SDN BHD (BOMSB)</Text>
      </View>
      <View style={s.isoHeaderColRight}>
        <View style={s.isoHeaderRightRow}>
          <Text>Doc No:</Text>
          <Text style={s.isoHeaderRightVal}>BOMSB-MKT-A-850-001-PR01</Text>
        </View>
        <View style={s.isoHeaderRightRow}>
          <Text>Issue / Rev:</Text>
          <Text style={s.isoHeaderRightVal}>{issueNo || "01"}</Text>
        </View>
        <View style={s.isoHeaderRightRow}>
          <Text>Page:</Text>
          <Text
            style={s.isoHeaderRightVal}
            render={({ pageNumber, totalPages }) => `${pageNumber} of ${totalPages}`}
          />
        </View>
      </View>
    </View>
  )
}

function IsoRunningFooter({ documentNo }: { documentNo: string }) {
  return (
    <View style={s.footer} fixed>
      <Text>REF: {documentNo} • STRICTLY CONFIDENTIAL &amp; PROPRIETARY</Text>
      <Text render={({ pageNumber, totalPages }) => `PAGE ${pageNumber} OF ${totalPages}`} />
    </View>
  )
}

function getStatusBadgeStyle(status: ProposalStatus) {
  switch (status) {
    case "APPROVED":
      return {
        label: "VERIFIED & APPROVED",
        bg: C.emeraldSoft,
        border: C.emeraldBorder,
        text: C.emerald,
      }
    case "SUBMITTED":
      return {
        label: "PENDING APPROVAL",
        bg: C.amberSoft,
        border: C.amberBorder,
        text: C.amber,
      }
    case "REJECTED":
      return {
        label: "REVISION REQUIRED",
        bg: C.roseSoft,
        border: C.roseBorder,
        text: C.rose,
      }
    default:
      return {
        label: "OFFICIAL DRAFT",
        bg: C.brandSoft,
        border: C.brandBorder,
        text: C.brandDark,
      }
  }
}

export function EventProposalIsoDocument({ data }: { data: EventProposalPdfData }) {
  const badge = getStatusBadgeStyle(data.status)

  return (
    <Document
      title={`BubblesO2_EventProposal_${data.documentNo}`}
      author="Bubbles O2 Marketing Sdn Bhd"
    >
      <Page size="A4" style={s.page} wrap>
        <IsoRunningHeader logoDataUri={data.logoDataUri} issueNo={data.issueNo} />
        <IsoRunningFooter documentNo={data.documentNo} />

        {/* Hero Document Banner */}
        <View style={s.heroBanner}>
          <View style={{ width: "68%" }}>
            <Text style={s.heroDocNo}>
              PROPOSAL NO: {data.documentNo} • REQ: {data.requestNumber}
            </Text>
            <Text style={s.heroTitle}>{data.eventName}</Text>
            <Text style={s.heroSub}>
              Prepared by: {data.preparedBy} • Proposal Date: {data.proposalDate}
            </Text>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <View
              style={[
                s.statusBadge,
                { backgroundColor: badge.bg, borderColor: badge.border },
              ]}
            >
              <Text style={[s.statusBadgeText, { color: badge.text }]}>{badge.label}</Text>
            </View>
            <Text style={{ fontSize: 6.5, color: C.muted, marginTop: 4 }}>
              ISO 9001:2015 Compliant
            </Text>
          </View>
        </View>

        {/* SECTION 1: EVENT OVERVIEW & OBJECTIVES */}
        <View style={s.secCard}>
          <View style={s.secHeader}>
            <Text style={s.secHeaderTitle}>1.0 Event Overview &amp; Objectives</Text>
            <Text style={s.secHeaderSub}>{data.eventType}</Text>
          </View>
          <View style={s.secBody}>
            <View style={s.kvRow}>
              <Text style={s.kvLabel}>Event Name</Text>
              <Text style={[s.kvValue, { fontFamily: "Helvetica-Bold" }]}>{data.eventName}</Text>
            </View>
            <View style={s.kvRow}>
              <Text style={s.kvLabel}>Organizer / Host</Text>
              <Text style={s.kvValue}>{data.organizer}</Text>
            </View>
            <View style={s.kvRow}>
              <Text style={s.kvLabel}>Event Dates</Text>
              <Text style={s.kvValue}>{data.eventDates}</Text>
            </View>
            <View style={s.kvRow}>
              <Text style={s.kvLabel}>Requester &amp; Department</Text>
              <Text style={s.kvValue}>
                {data.requesterName} ({data.department})
              </Text>
            </View>
            <View style={s.kvRow}>
              <Text style={s.kvLabel}>On-Site PIC Contact</Text>
              <Text style={s.kvValue}>
                {data.picContactName} ({data.picContactNumber})
              </Text>
            </View>
            <View style={s.kvRow}>
              <Text style={s.kvLabel}>Target Audience / Crowd</Text>
              <Text style={s.kvValue}>
                {[data.targetAudience, data.expectedCrowd ? `Est. ${data.expectedCrowd}` : ""]
                  .filter(Boolean)
                  .join(" • ") || "-"}
              </Text>
            </View>
            {data.requirements.length > 0 && (
              <View style={[s.kvRow, { borderBottomWidth: 0 }]}>
                <Text style={s.kvLabel}>Support Scope</Text>
                <View style={[s.pillGroup, { width: "70%" }]}>
                  {data.requirements.map((req, i) => (
                    <View key={i} style={s.pill}>
                      <Text style={s.pillText}>{req}</Text>
                    </View>
                  ))}
                </View>
              </View>
            )}

            {data.eventSummary ? (
              <>
                <Text style={s.subHeading}>Event Summary</Text>
                <View style={s.paragraphBox}>
                  <Text>{data.eventSummary}</Text>
                </View>
              </>
            ) : null}

            {data.objectives ? (
              <>
                <Text style={s.subHeading}>Objectives &amp; Strategic Goals</Text>
                <View style={s.paragraphBox}>
                  <Text>{data.objectives}</Text>
                </View>
              </>
            ) : null}

            {data.tentativeSchedule ? (
              <>
                <Text style={s.subHeading}>Tentative Schedule / Program Flow</Text>
                <View style={s.paragraphBox}>
                  <Text>{data.tentativeSchedule}</Text>
                </View>
              </>
            ) : null}
          </View>
        </View>

        {/* SECTION 2: BOOTH SETUP & LOCATION DETAILS */}
        <View style={s.secCard}>
          <View style={s.secHeader}>
            <Text style={s.secHeaderTitle}>2.0 Booth Setup &amp; Location Details</Text>
            <Text style={s.secHeaderSub}>
              {data.boothNumber ? `Booth ${data.boothNumber}` : "Site & Logistics"}
            </Text>
          </View>
          <View style={s.secBody}>
            <View style={s.twoColRow}>
              <View style={s.miniInfoBox}>
                <Text style={s.miniLabel}>Venue Name</Text>
                <Text style={s.miniValue}>{data.venueName || "Not specified"}</Text>
              </View>
              <View style={s.miniInfoBox}>
                <Text style={s.miniLabel}>Hall / Zone &amp; Booth No.</Text>
                <Text style={s.miniValue}>
                  {[data.hallZone, data.boothNumber ? `Booth ${data.boothNumber}` : ""]
                    .filter(Boolean)
                    .join(" — ") || "TBA"}
                </Text>
              </View>
            </View>

            <View style={s.kvRow}>
              <Text style={s.kvLabel}>Venue Address</Text>
              <Text style={s.kvValue}>{data.venueAddress || "-"}</Text>
            </View>
            <View style={s.kvRow}>
              <Text style={s.kvLabel}>Booth Size / Dimensions</Text>
              <Text style={s.kvValue}>{data.boothSize || "-"}</Text>
            </View>
            <View style={s.kvRow}>
              <Text style={s.kvLabel}>Setup Date &amp; Time</Text>
              <Text style={s.kvValue}>{data.setupDateTime || "-"}</Text>
            </View>
            <View style={s.kvRow}>
              <Text style={s.kvLabel}>Teardown Date &amp; Time</Text>
              <Text style={s.kvValue}>{data.teardownDateTime || "-"}</Text>
            </View>
            <View style={[s.kvRow, { borderBottomWidth: 0 }]}>
              <Text style={s.kvLabel}>Utilities Required</Text>
              <View style={[s.pillGroup, { width: "70%" }]}>
                {data.utilitiesRequired.length > 0 ? (
                  data.utilitiesRequired.map((u, idx) => (
                    <View key={idx} style={s.pill}>
                      <Text style={s.pillText}>{u}</Text>
                    </View>
                  ))
                ) : (
                  <Text style={s.emptyText}>None specified</Text>
                )}
              </View>
            </View>

            {data.boothNotes ? (
              <>
                <Text style={s.subHeading}>Booth Setup Instructions &amp; Notes</Text>
                <View style={s.paragraphBox}>
                  <Text>{data.boothNotes}</Text>
                </View>
              </>
            ) : null}

            {data.boothLayoutImages.length > 0 && (
              <View wrap={false}>
                <Text style={s.subHeading}>Booth Floorplan &amp; Location Visuals</Text>
                <View style={s.imageGrid}>
                  {data.boothLayoutImages.map((img, idx) => (
                    <View key={img.id || idx} style={s.imageCard}>
                      {img.imageUrl ? <Image src={img.imageUrl} style={s.cardImg} /> : null}
                      <Text style={s.imageCaption}>{img.title || `Layout ${idx + 1}`}</Text>
                      {img.caption ? <Text style={s.imageSubCaption}>{img.caption}</Text> : null}
                    </View>
                  ))}
                </View>
              </View>
            )}
          </View>
        </View>

        {/* SECTION 3: PACKING & PRE-EVENT CHECKLIST */}
        <View style={s.secCard}>
          <View style={s.secHeader}>
            <Text style={s.secHeaderTitle}>3.0 Pre-Event &amp; Packing Checklist</Text>
            <Text style={s.secHeaderSub}>{data.checklistItems.length} item(s)</Text>
          </View>
          <View style={s.secBody}>
            {data.checklistItems.length === 0 ? (
              <Text style={s.emptyText}>No checklist items recorded.</Text>
            ) : (
              <View style={s.table}>
                <View style={s.tableHeader}>
                  <Text style={[s.tableHeaderCol, { width: "6%" }]}>#</Text>
                  <Text style={[s.tableHeaderCol, { width: "30%" }]}>Item to Bring</Text>
                  <Text style={[s.tableHeaderCol, { width: "16%" }]}>Category</Text>
                  <Text style={[s.tableHeaderCol, { width: "12%", textAlign: "center" }]}>Qty</Text>
                  <Text style={[s.tableHeaderCol, { width: "16%" }]}>PIC</Text>
                  <Text style={[s.tableHeaderCol, { width: "10%", textAlign: "center" }]}>Status</Text>
                  <Text style={[s.tableHeaderCol, { width: "10%" }]}>Remarks</Text>
                </View>
                {data.checklistItems.map((item, idx) => (
                  <View
                    key={item.id || idx}
                    style={[s.tableRow, idx % 2 === 1 ? s.tableRowStriped : {}]}
                    wrap={false}
                  >
                    <Text style={[s.cellMuted, { width: "6%" }]}>{idx + 1}</Text>
                    <Text style={[s.cellText, { width: "30%", fontFamily: "Helvetica-Bold" }]}>
                      {item.itemName}
                    </Text>
                    <Text style={[s.cellMuted, { width: "16%" }]}>{item.category}</Text>
                    <Text style={[s.cellText, { width: "12%", textAlign: "center" }]}>
                      {item.quantity} {item.unit}
                    </Text>
                    <Text style={[s.cellText, { width: "16%" }]}>{item.pic || "-"}</Text>
                    <Text
                      style={[
                        s.cellText,
                        {
                          width: "10%",
                          textAlign: "center",
                          color: item.isPacked ? C.emerald : C.amber,
                          fontFamily: "Helvetica-Bold",
                        },
                      ]}
                    >
                      {item.isPacked ? "READY" : "TODO"}
                    </Text>
                    <Text style={[s.cellMuted, { width: "10%" }]}>{item.remarks || "-"}</Text>
                  </View>
                ))}
              </View>
            )}
          </View>
        </View>

        {/* SECTION 4: MERCHANDISE & ASSET ALLOCATION */}
        <View style={s.secCard}>
          <View style={s.secHeader}>
            <Text style={s.secHeaderTitle}>4.0 Merchandise &amp; Asset Allocation</Text>
            <Text style={s.secHeaderSub}>
              {data.merchandiseItems.length} Merchandise • {data.assetItems.length} Assets
            </Text>
          </View>
          <View style={s.secBody}>
            <Text style={[s.subHeading, { marginTop: 0 }]}>4.1 Merchandise Required</Text>
            {data.merchandiseItems.length === 0 ? (
              <Text style={s.emptyText}>No merchandise items requested.</Text>
            ) : (
              <View style={s.table}>
                <View style={s.tableHeader}>
                  <Text style={[s.tableHeaderCol, { width: "6%" }]}>#</Text>
                  <Text style={[s.tableHeaderCol, { width: "38%" }]}>Merchandise Item</Text>
                  <Text style={[s.tableHeaderCol, { width: "14%" }]}>Source</Text>
                  <Text style={[s.tableHeaderCol, { width: "14%", textAlign: "center" }]}>Qty</Text>
                  <Text style={[s.tableHeaderCol, { width: "28%" }]}>Purpose / Notes</Text>
                </View>
                {data.merchandiseItems.map((m, idx) => (
                  <View
                    key={m.id || idx}
                    style={[s.tableRow, idx % 2 === 1 ? s.tableRowStriped : {}]}
                    wrap={false}
                  >
                    <Text style={[s.cellMuted, { width: "6%" }]}>{idx + 1}</Text>
                    <View style={{ width: "38%" }}>
                      <Text style={[s.cellText, { fontFamily: "Helvetica-Bold" }]}>{m.name}</Text>
                      {m.variantName ? (
                        <Text style={s.cellMuted}>Variant: {m.variantName}</Text>
                      ) : null}
                    </View>
                    <Text style={[s.cellMuted, { width: "14%" }]}>
                      {m.source === "CATALOG" ? "Inventory" : "Custom"}
                    </Text>
                    <Text
                      style={[
                        s.cellText,
                        { width: "14%", textAlign: "center", fontFamily: "Helvetica-Bold" },
                      ]}
                    >
                      {m.quantity} {m.unit}
                    </Text>
                    <Text style={[s.cellMuted, { width: "28%" }]}>{m.purpose || "-"}</Text>
                  </View>
                ))}
              </View>
            )}

            <Text style={[s.subHeading, { marginTop: 10 }]}>4.2 Event Assets Required</Text>
            {data.assetItems.length === 0 ? (
              <Text style={s.emptyText}>No event assets requested.</Text>
            ) : (
              <View style={s.table}>
                <View style={s.tableHeader}>
                  <Text style={[s.tableHeaderCol, { width: "6%" }]}>#</Text>
                  <Text style={[s.tableHeaderCol, { width: "36%" }]}>Asset Name &amp; Code</Text>
                  <Text style={[s.tableHeaderCol, { width: "14%" }]}>Condition</Text>
                  <Text style={[s.tableHeaderCol, { width: "14%", textAlign: "center" }]}>Qty</Text>
                  <Text style={[s.tableHeaderCol, { width: "30%" }]}>Usage Notes</Text>
                </View>
                {data.assetItems.map((a, idx) => (
                  <View
                    key={a.id || idx}
                    style={[s.tableRow, idx % 2 === 1 ? s.tableRowStriped : {}]}
                    wrap={false}
                  >
                    <Text style={[s.cellMuted, { width: "6%" }]}>{idx + 1}</Text>
                    <View style={{ width: "36%" }}>
                      <Text style={[s.cellText, { fontFamily: "Helvetica-Bold" }]}>{a.name}</Text>
                      {a.assetCode ? <Text style={s.cellMuted}>Code: {a.assetCode}</Text> : null}
                    </View>
                    <Text style={[s.cellMuted, { width: "14%" }]}>
                      {a.condition || (a.source === "CATALOG" ? "Good" : "Custom")}
                    </Text>
                    <Text
                      style={[
                        s.cellText,
                        { width: "14%", textAlign: "center", fontFamily: "Helvetica-Bold" },
                      ]}
                    >
                      {a.quantity} {a.unit}
                    </Text>
                    <Text style={[s.cellMuted, { width: "30%" }]}>{a.notes || "-"}</Text>
                  </View>
                ))}
              </View>
            )}
          </View>
        </View>

        {/* SECTION 5: DESIGN & COLLATERALS */}
        <View style={s.secCard}>
          <View style={s.secHeader}>
            <Text style={s.secHeaderTitle}>5.0 Design &amp; Collaterals Requirements</Text>
            <Text style={s.secHeaderSub}>{data.designItems.length} deliverable(s)</Text>
          </View>
          <View style={s.secBody}>
            {data.designItems.length === 0 ? (
              <Text style={s.emptyText}>No design deliverables listed.</Text>
            ) : (
              <View style={s.table}>
                <View style={s.tableHeader}>
                  <Text style={[s.tableHeaderCol, { width: "16%" }]}>Type</Text>
                  <Text style={[s.tableHeaderCol, { width: "28%" }]}>Title / Deliverable</Text>
                  <Text style={[s.tableHeaderCol, { width: "16%" }]}>Size / Specs</Text>
                  <Text style={[s.tableHeaderCol, { width: "12%", textAlign: "center" }]}>Qty / Print</Text>
                  <Text style={[s.tableHeaderCol, { width: "14%" }]}>Deadline</Text>
                  <Text style={[s.tableHeaderCol, { width: "14%" }]}>Status / Ref</Text>
                </View>
                {data.designItems.map((d, idx) => (
                  <View
                    key={d.id || idx}
                    style={[s.tableRow, idx % 2 === 1 ? s.tableRowStriped : {}]}
                    wrap={false}
                  >
                    <Text style={[s.cellText, { width: "16%", fontFamily: "Helvetica-Bold" }]}>
                      {d.designType}
                    </Text>
                    <View style={{ width: "28%" }}>
                      <Text style={s.cellText}>{d.title}</Text>
                      {d.notes ? <Text style={s.cellMuted}>{d.notes}</Text> : null}
                    </View>
                    <Text style={[s.cellMuted, { width: "16%" }]}>{d.sizeSpecs || "-"}</Text>
                    <Text style={[s.cellText, { width: "12%", textAlign: "center" }]}>
                      {d.quantity} ({d.needPrinting ? "Print" : "Digital"})
                    </Text>
                    <Text style={[s.cellMuted, { width: "14%" }]}>{d.deadline || "-"}</Text>
                    <View style={{ width: "14%" }}>
                      <Text style={[s.cellText, { fontFamily: "Helvetica-Bold" }]}>
                        {d.status || "PENDING"}
                      </Text>
                      {d.requestNumber ? (
                        <Text style={s.cellMuted}>{d.requestNumber}</Text>
                      ) : null}
                    </View>
                  </View>
                ))}
              </View>
            )}

            {data.designReferenceImages.length > 0 && (
              <View wrap={false}>
                <Text style={s.subHeading}>Design References &amp; Mockups</Text>
                <View style={s.imageGrid}>
                  {data.designReferenceImages.map((img, idx) => (
                    <View key={img.id || idx} style={s.imageCard}>
                      {img.imageUrl ? <Image src={img.imageUrl} style={s.cardImg} /> : null}
                      <Text style={s.imageCaption}>{img.title || `Reference ${idx + 1}`}</Text>
                      {img.caption ? <Text style={s.imageSubCaption}>{img.caption}</Text> : null}
                    </View>
                  ))}
                </View>
              </View>
            )}
          </View>
        </View>

        {/* SECTION 6: MANPOWER & ADDITIONAL STAFFING */}
        <View style={s.secCard}>
          <View style={s.secHeader}>
            <Text style={s.secHeaderTitle}>6.0 Manpower &amp; Staffing Plan</Text>
            <Text style={s.secHeaderSub}>
              {data.coreTeam.length} Core
              {data.needsAdditionalManpower
                ? ` • +${data.additionalManpowerCount} Additional Requested`
                : ""}
            </Text>
          </View>
          <View style={s.secBody}>
            <Text style={[s.subHeading, { marginTop: 0 }]}>6.1 Core Team Assigned</Text>
            {data.coreTeam.length === 0 ? (
              <Text style={s.emptyText}>No core team members listed.</Text>
            ) : (
              <View style={s.table}>
                <View style={s.tableHeader}>
                  <Text style={[s.tableHeaderCol, { width: "32%" }]}>Staff Name</Text>
                  <Text style={[s.tableHeaderCol, { width: "24%" }]}>Department</Text>
                  <Text style={[s.tableHeaderCol, { width: "24%" }]}>Role / Responsibility</Text>
                  <Text style={[s.tableHeaderCol, { width: "20%" }]}>Contact</Text>
                </View>
                {data.coreTeam.map((member, idx) => (
                  <View
                    key={member.id || idx}
                    style={[s.tableRow, idx % 2 === 1 ? s.tableRowStriped : {}]}
                    wrap={false}
                  >
                    <Text style={[s.cellText, { width: "32%", fontFamily: "Helvetica-Bold" }]}>
                      {member.name}
                    </Text>
                    <Text style={[s.cellMuted, { width: "24%" }]}>{member.department}</Text>
                    <Text style={[s.cellText, { width: "24%" }]}>{member.role}</Text>
                    <Text style={[s.cellMuted, { width: "20%" }]}>{member.contact || "-"}</Text>
                  </View>
                ))}
              </View>
            )}

            <Text style={[s.subHeading, { marginTop: 10 }]}>
              6.2 Additional Manpower Requirement
            </Text>
            {!data.needsAdditionalManpower ? (
              <Text style={s.emptyText}>
                No additional manpower requested outside core team.
              </Text>
            ) : (
              <>
                <View style={s.calloutAmber}>
                  <Text style={{ fontSize: 8, fontFamily: "Helvetica-Bold", color: C.amber }}>
                    ADDITIONAL MANPOWER REQUESTED: {data.additionalManpowerCount} PAX
                  </Text>
                </View>
                {data.additionalManpowerList.length > 0 && (
                  <View style={s.table}>
                    <View style={s.tableHeader}>
                      <Text style={[s.tableHeaderCol, { width: "22%" }]}>Department</Text>
                      <Text style={[s.tableHeaderCol, { width: "24%" }]}>Role Needed</Text>
                      <Text style={[s.tableHeaderCol, { width: "10%", textAlign: "center" }]}>Pax</Text>
                      <Text style={[s.tableHeaderCol, { width: "20%" }]}>Shift / Dates</Text>
                      <Text style={[s.tableHeaderCol, { width: "24%" }]}>Justification</Text>
                    </View>
                    {data.additionalManpowerList.map((mp, idx) => (
                      <View
                        key={mp.id || idx}
                        style={[s.tableRow, idx % 2 === 1 ? s.tableRowStriped : {}]}
                        wrap={false}
                      >
                        <Text style={[s.cellText, { width: "22%", fontFamily: "Helvetica-Bold" }]}>
                          {mp.department}
                        </Text>
                        <Text style={[s.cellText, { width: "24%" }]}>{mp.role}</Text>
                        <Text
                          style={[
                            s.cellText,
                            { width: "10%", textAlign: "center", fontFamily: "Helvetica-Bold" },
                          ]}
                        >
                          {mp.headcount}
                        </Text>
                        <Text style={[s.cellMuted, { width: "20%" }]}>{mp.shiftOrDates || "-"}</Text>
                        <Text style={[s.cellMuted, { width: "24%" }]}>{mp.justification || "-"}</Text>
                      </View>
                    ))}
                  </View>
                )}
              </>
            )}

            {data.manpowerNotes ? (
              <>
                <Text style={s.subHeading}>Manpower &amp; Briefing Notes</Text>
                <View style={s.paragraphBox}>
                  <Text>{data.manpowerNotes}</Text>
                </View>
              </>
            ) : null}
          </View>
        </View>

        {/* SECTION 7: ESTIMATED BUDGET (OPTIONAL) */}
        {data.budgetItems.length > 0 && (
          <View style={s.secCard}>
            <View style={s.secHeader}>
              <Text style={s.secHeaderTitle}>7.0 Estimated Budget Breakdown</Text>
              <Text style={s.secHeaderSub}>
                Total: {formatCurrency(data.totalEstimatedBudget)}
              </Text>
            </View>
            <View style={s.secBody}>
              <View style={s.table}>
                <View style={s.tableHeader}>
                  <Text style={[s.tableHeaderCol, { width: "20%" }]}>Category</Text>
                  <Text style={[s.tableHeaderCol, { width: "38%" }]}>Description</Text>
                  <Text style={[s.tableHeaderCol, { width: "22%" }]}>Remarks</Text>
                  <Text style={[s.tableHeaderCol, { width: "20%", textAlign: "right" }]}>
                    Est. Amount (RM)
                  </Text>
                </View>
                {data.budgetItems.map((b, idx) => (
                  <View
                    key={b.id || idx}
                    style={[s.tableRow, idx % 2 === 1 ? s.tableRowStriped : {}]}
                    wrap={false}
                  >
                    <Text style={[s.cellText, { width: "20%", fontFamily: "Helvetica-Bold" }]}>
                      {b.category}
                    </Text>
                    <Text style={[s.cellText, { width: "38%" }]}>{b.description}</Text>
                    <Text style={[s.cellMuted, { width: "22%" }]}>{b.remarks || "-"}</Text>
                    <Text
                      style={[
                        s.cellText,
                        { width: "20%", textAlign: "right", fontFamily: "Helvetica-Bold" },
                      ]}
                    >
                      {formatCurrency(b.estimatedAmount)}
                    </Text>
                  </View>
                ))}
                <View style={s.tableTotalRow}>
                  <Text
                    style={{
                      width: "80%",
                      fontSize: 8.5,
                      fontFamily: "Helvetica-Bold",
                      color: C.brandDark,
                    }}
                  >
                    TOTAL ESTIMATED BUDGET
                  </Text>
                  <Text
                    style={{
                      width: "20%",
                      fontSize: 9,
                      fontFamily: "Helvetica-Bold",
                      color: C.brandDark,
                      textAlign: "right",
                    }}
                  >
                    {formatCurrency(data.totalEstimatedBudget)}
                  </Text>
                </View>
              </View>
            </View>
          </View>
        )}

        {/* SECTION 8: OTHERS, SAFETY & ATTACHMENTS */}
        {(data.otherNotes || data.safetyAndRiskNotes || data.otherAttachments.length > 0) && (
          <View style={s.secCard}>
            <View style={s.secHeader}>
              <Text style={s.secHeaderTitle}>
                {data.budgetItems.length > 0 ? "8.0" : "7.0"} Others, Safety &amp; Supporting Documents
              </Text>
            </View>
            <View style={s.secBody}>
              {data.otherNotes ? (
                <>
                  <Text style={[s.subHeading, { marginTop: 0 }]}>Additional Notes &amp; Arrangements</Text>
                  <View style={s.paragraphBox}>
                    <Text>{data.otherNotes}</Text>
                  </View>
                </>
              ) : null}

              {data.safetyAndRiskNotes ? (
                <>
                  <Text style={s.subHeading}>Safety, Logistics &amp; Contingency Notes</Text>
                  <View style={s.paragraphBox}>
                    <Text>{data.safetyAndRiskNotes}</Text>
                  </View>
                </>
              ) : null}

              {data.otherAttachments.length > 0 && (
                <>
                  <Text style={s.subHeading}>Attached Supporting Files</Text>
                  <View style={s.pillGroup}>
                    {data.otherAttachments.map((att, idx) => (
                      <View key={att.id || idx} style={s.pill}>
                        <Text style={s.pillText}>{att.name}</Text>
                      </View>
                    ))}
                  </View>
                </>
              )}
            </View>
          </View>
        )}

        {/* AUTHORIZATION & APPROVAL SIGN-OFF */}
        <View style={s.secCard} wrap={false}>
          <View style={s.secHeader}>
            <Text style={s.secHeaderTitle}>Proposal Authorization &amp; Sign-Off</Text>
            <Text style={s.secHeaderSub}>Status: {badge.label}</Text>
          </View>
          <View style={s.secBody}>
            {data.status === "APPROVED" && data.approvalRemarks ? (
              <View style={[s.calloutEmerald, { marginTop: 0, marginBottom: 8 }]}>
                <Text style={{ fontSize: 7.2, fontFamily: "Helvetica-Bold", color: C.emerald }}>
                  APPROVAL REMARKS
                </Text>
                <Text style={{ fontSize: 8, color: C.ink, marginTop: 2 }}>
                  {data.approvalRemarks}
                </Text>
              </View>
            ) : null}

            {(data.status === "REJECTED" || (data.status === "DRAFT" && Boolean(data.rejectionReason))) &&
            data.rejectionReason ? (
              <View style={[s.calloutRose, { marginTop: 0, marginBottom: 8 }]}>
                <Text style={{ fontSize: 7.2, fontFamily: "Helvetica-Bold", color: C.rose }}>
                  REVISION REMARKS ({data.rejectedBy || "HOD"})
                </Text>
                <Text style={{ fontSize: 8, color: C.ink, marginTop: 2 }}>
                  {data.rejectionReason}
                </Text>
              </View>
            ) : null}

            <View style={s.signContainer}>
              <View style={s.signBox}>
                <Text style={s.signTitle}>Prepared &amp; Submitted By</Text>
                <Text style={s.signName}>{data.submittedBy || data.preparedBy}</Text>
                <Text style={s.signDate}>
                  {data.submittedAt
                    ? `Submitted: ${data.submittedAt}`
                    : `Draft Date: ${data.proposalDate}`}
                </Text>
              </View>

              <View style={s.signBox}>
                <Text style={s.signTitle}>Approved By (HOD)</Text>
                {data.status === "APPROVED" && data.approvalSignatureUrl ? (
                  <Image
                    src={data.approvalSignatureUrl}
                    style={{ height: 34, maxWidth: 130, objectFit: "contain", marginBottom: 4 }}
                  />
                ) : null}
                <Text style={s.signName}>
                  {data.status === "APPROVED" && data.approvedBy
                    ? data.approvedBy
                    : "Pending HOD Approval"}
                </Text>
                <Text style={s.signDate}>
                  {data.status === "APPROVED" && data.approvedAt
                    ? `Approved: ${data.approvedAt}`
                    : "Awaiting HOD Sign-Off"}
                </Text>
              </View>
            </View>
          </View>
        </View>
      </Page>
    </Document>
  )
}
