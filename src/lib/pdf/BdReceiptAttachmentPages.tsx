/* eslint-disable jsx-a11y/alt-text */
import React from "react"
import { Document, Page, Text, View, Image, StyleSheet } from "@react-pdf/renderer"

export type PdfPhotoReceiptItem = {
  index: number
  fileName: string
  dataUrl: string
  isTngStatement?: boolean
}

export type PdfAttachmentNotice = {
  index: number
  fileName: string
  reason: string
  isTngStatement?: boolean
}

const styles = StyleSheet.create({
  page: {
    paddingTop: 28,
    paddingBottom: 26,
    paddingHorizontal: 32,
    fontFamily: "Helvetica",
    fontSize: 8.5,
    color: "#0f172a",
    backgroundColor: "#ffffff",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    borderBottomWidth: 1,
    borderBottomColor: "#cbd5e1",
    paddingBottom: 6,
    marginBottom: 12,
  },
  title: {
    fontFamily: "Helvetica-Bold",
    fontSize: 10.5,
    color: "#0f172a",
  },
  subtitle: {
    fontSize: 8,
    color: "#475569",
    marginTop: 2,
  },
  pageMeta: {
    fontSize: 8,
    color: "#64748b",
  },
  card: {
    borderWidth: 0.8,
    borderColor: "#cbd5e1",
    borderRadius: 4,
    padding: 8,
    marginBottom: 12,
    height: 350,
    flexDirection: "column",
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
    paddingBottom: 4,
    borderBottomWidth: 0.6,
    borderBottomColor: "#e2e8f0",
  },
  cardTitle: {
    fontFamily: "Helvetica-Bold",
    fontSize: 8.5,
    color: "#0f172a",
    maxWidth: 420,
  },
  tngBadge: {
    fontFamily: "Helvetica-Bold",
    fontSize: 7,
    color: "#92400e",
    backgroundColor: "#fef3c7",
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 3,
  },
  imageBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#f8fafc",
    padding: 4,
  },
  image: {
    maxWidth: "100%",
    maxHeight: 306,
    objectFit: "contain",
  },
  noticeBox: {
    borderWidth: 0.8,
    borderColor: "#cbd5e1",
    borderRadius: 4,
    padding: 10,
    backgroundColor: "#f8fafc",
  },
  noticeHeading: {
    fontFamily: "Helvetica-Bold",
    fontSize: 9,
    marginBottom: 6,
    color: "#0f172a",
  },
  noticeRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 4,
    borderBottomWidth: 0.5,
    borderBottomColor: "#e2e8f0",
  },
  noticeName: {
    fontFamily: "Helvetica-Bold",
    fontSize: 8,
    color: "#1e293b",
    width: "55%",
  },
  noticeReason: {
    fontSize: 8,
    color: "#475569",
    width: "43%",
    textAlign: "right",
  },
})

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

export function BdReceiptAttachmentPages({
  referenceNo,
  documentLabel,
  photos,
  notices,
}: {
  referenceNo: string
  documentLabel: string
  photos: PdfPhotoReceiptItem[]
  notices: PdfAttachmentNotice[]
}) {
  const photoPages = chunk(photos, 2)

  return (
    <Document>
      {photoPages.map((pair, pageIdx) => (
        <Page key={`photo-page-${pageIdx}`} size="A4" orientation="portrait" style={styles.page}>
          <View style={styles.header}>
            <View>
              <Text style={styles.title}>SUPPORTING RECEIPTS &amp; DOCUMENTS — {referenceNo}</Text>
              <Text style={styles.subtitle}>{documentLabel} · Digital Evidence Pack (Bubbles O2 AIO)</Text>
            </View>
            <Text style={styles.pageMeta}>
              Receipt Sheet {pageIdx + 1} of {photoPages.length}
            </Text>
          </View>

          {pair.map((photo) => (
            <View key={photo.index} style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={styles.cardTitle}>
                  #{photo.index} — {photo.fileName}
                </Text>
                {photo.isTngStatement && <Text style={styles.tngBadge}>TNG STATEMENT</Text>}
              </View>
              <View style={styles.imageBox}>
                <Image src={photo.dataUrl} style={styles.image} />
              </View>
            </View>
          ))}
        </Page>
      ))}

      {notices.length > 0 && (
        <Page size="A4" orientation="portrait" style={styles.page}>
          <View style={styles.header}>
            <View>
              <Text style={styles.title}>ADDITIONAL ATTACHMENTS INDEX — {referenceNo}</Text>
              <Text style={styles.subtitle}>{documentLabel} · Files archived in Bubbles O2 AIO</Text>
            </View>
          </View>
          <View style={styles.noticeBox}>
            <Text style={styles.noticeHeading}>
              The following uploaded file(s) could not be embedded automatically and remain downloadable in AIO:
            </Text>
            {notices.map((n) => (
              <View key={n.index} style={styles.noticeRow}>
                <Text style={styles.noticeName}>
                  #{n.index} — {n.fileName}
                  {n.isTngStatement ? " [TNG]" : ""}
                </Text>
                <Text style={styles.noticeReason}>{n.reason}</Text>
              </View>
            ))}
          </View>
        </Page>
      )}
    </Document>
  )
}
