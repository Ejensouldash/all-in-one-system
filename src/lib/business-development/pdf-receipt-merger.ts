import "server-only"

import React from "react"
import { renderToBuffer, type DocumentProps } from "@react-pdf/renderer"
import { PDFDocument } from "pdf-lib"
import sharp from "sharp"
import { readBdFileFromR2 } from "@/lib/business-development/r2-storage"
import {
  BdReceiptAttachmentPages,
  type PdfAttachmentNotice,
  type PdfPhotoReceiptItem,
} from "@/lib/pdf/BdReceiptAttachmentPages"

export type PdfReceiptSource = {
  id: string
  fileName: string
  r2ObjectKey: string
  mimeType: string
  isTngStatement?: boolean
}

export type InMemoryPdfReceipt = {
  fileName: string
  mimeType: string
  buffer: Buffer
  isTngStatement?: boolean
}

async function normalizeImageToJpegDataUrl(buffer: Buffer, mimeType: string): Promise<string> {
  try {
    const out = await sharp(buffer)
      .rotate()
      .resize({ width: 1400, height: 1800, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 82 })
      .toBuffer()
    return `data:image/jpeg;base64,${out.toString("base64")}`
  } catch {
    if (mimeType === "image/png" || mimeType === "image/jpeg") {
      return `data:${mimeType};base64,${buffer.toString("base64")}`
    }
    throw new Error("Unsupported image format")
  }
}

/**
 * Pure-buffer helper (also easy to unit-test without R2):
 * Keeps Page 1+ of basePdfBuffer intact, appends photo receipt pages (2 per A4 page),
 * and merges all uploaded PDF receipt pages right after.
 */
export async function mergeReceiptsBuffersIntoPdf(
  basePdfBuffer: Buffer,
  options: {
    referenceNo: string
    documentLabel: string
    receipts: InMemoryPdfReceipt[]
  },
): Promise<Buffer> {
  if (options.receipts.length === 0) return basePdfBuffer

  const photos: PdfPhotoReceiptItem[] = []
  const pdfItems: Array<{ index: number; fileName: string; buffer: Buffer; isTngStatement?: boolean }> = []
  const notices: PdfAttachmentNotice[] = []

  for (let i = 0; i < options.receipts.length; i++) {
    const item = options.receipts[i]
    const idx = i + 1
    const mime = (item.mimeType || "").toLowerCase()
    const isPdf = mime === "application/pdf" || /\.pdf$/i.test(item.fileName)
    const isImg = mime.startsWith("image/") || /\.(jpe?g|png|webp|heic|heif)$/i.test(item.fileName)

    if (isPdf) {
      pdfItems.push({ index: idx, fileName: item.fileName, buffer: item.buffer, isTngStatement: item.isTngStatement })
    } else if (isImg) {
      try {
        const dataUrl = await normalizeImageToJpegDataUrl(item.buffer, mime)
        photos.push({ index: idx, fileName: item.fileName, dataUrl, isTngStatement: item.isTngStatement })
      } catch {
        notices.push({
          index: idx,
          fileName: item.fileName,
          reason: "Image format could not be embedded; open in AIO",
          isTngStatement: item.isTngStatement,
        })
      }
    } else {
      notices.push({
        index: idx,
        fileName: item.fileName,
        reason: "Non-image / non-PDF attachment; open in AIO",
        isTngStatement: item.isTngStatement,
      })
    }
  }

  const merged = await PDFDocument.create()
  const baseDoc = await PDFDocument.load(basePdfBuffer)
  const basePages = await merged.copyPages(baseDoc, baseDoc.getPageIndices())
  for (const p of basePages) merged.addPage(p)

  // Try merging each uploaded PDF receipt first into a temporary list so any failed PDF is recorded in notices
  const validPdfDocs: PDFDocument[] = []
  for (const pdfItem of pdfItems) {
    try {
      const src = await PDFDocument.load(pdfItem.buffer, { ignoreEncryption: true })
      if (src.getPageCount() === 0) throw new Error("Empty PDF")
      validPdfDocs.push(src)
    } catch {
      notices.push({
        index: pdfItem.index,
        fileName: pdfItem.fileName,
        reason: "Encrypted or protected PDF; open directly in AIO",
        isTngStatement: pdfItem.isTngStatement,
      })
    }
  }

  // Render photo receipt pages (and any notices) via react-pdf and append after ISO form
  if (photos.length > 0 || notices.length > 0) {
    const photoPdfBuffer = await renderToBuffer(
      React.createElement(BdReceiptAttachmentPages, {
        referenceNo: options.referenceNo,
        documentLabel: options.documentLabel,
        photos,
        notices,
      }) as unknown as React.ReactElement<DocumentProps>,
    )
    const photoDoc = await PDFDocument.load(photoPdfBuffer)
    const photoPages = await merged.copyPages(photoDoc, photoDoc.getPageIndices())
    for (const p of photoPages) merged.addPage(p)
  }

  // Append all pages of every valid uploaded PDF receipt (e.g. TNG statements, hotel PDFs)
  for (const src of validPdfDocs) {
    try {
      const pages = await merged.copyPages(src, src.getPageIndices())
      for (const p of pages) merged.addPage(p)
    } catch (err) {
      console.warn("[BD PDF Merger] Failed copying PDF receipt pages:", err)
    }
  }

  const outBytes = await merged.save()
  return Buffer.from(outBytes)
}

/** Loads receipt objects from Cloudflare R2 and appends them to the base ISO PDF. */
export async function appendReceiptsToPdf(
  basePdfBuffer: Buffer,
  options: {
    referenceNo: string
    documentLabel: string
    receipts: PdfReceiptSource[]
  },
): Promise<Buffer> {
  if (!options.receipts || options.receipts.length === 0) return basePdfBuffer

  const loaded: InMemoryPdfReceipt[] = []
  const missingNotices: PdfAttachmentNotice[] = []

  const fetched = await Promise.all(
    options.receipts.map(async (r, i) => {
      try {
        const buffer = await readBdFileFromR2(r.r2ObjectKey)
        return { ok: true as const, index: i + 1, receipt: r, buffer }
      } catch (err) {
        console.warn(`[BD PDF Merger] Could not read receipt ${r.id} from R2:`, err)
        return { ok: false as const, index: i + 1, receipt: r }
      }
    }),
  )

  for (const entry of fetched) {
    if (entry.ok) {
      loaded.push({
        fileName: entry.receipt.fileName,
        mimeType: entry.receipt.mimeType,
        buffer: entry.buffer,
        isTngStatement: entry.receipt.isTngStatement,
      })
    } else {
      missingNotices.push({
        index: entry.index,
        fileName: entry.receipt.fileName,
        reason: "File unavailable in storage",
        isTngStatement: entry.receipt.isTngStatement,
      })
    }
  }

  let result = await mergeReceiptsBuffersIntoPdf(basePdfBuffer, {
    referenceNo: options.referenceNo,
    documentLabel: options.documentLabel,
    receipts: loaded,
  })

  if (missingNotices.length > 0) {
    try {
      const noticePdf = await renderToBuffer(
        React.createElement(BdReceiptAttachmentPages, {
          referenceNo: options.referenceNo,
          documentLabel: options.documentLabel,
          photos: [],
          notices: missingNotices,
        }) as unknown as React.ReactElement<DocumentProps>,
      )
      const combined = await PDFDocument.create()
      const mainDoc = await PDFDocument.load(result)
      for (const p of await combined.copyPages(mainDoc, mainDoc.getPageIndices())) combined.addPage(p)
      const nDoc = await PDFDocument.load(noticePdf)
      for (const p of await combined.copyPages(nDoc, nDoc.getPageIndices())) combined.addPage(p)
      result = Buffer.from(await combined.save())
    } catch {
      // Non-fatal
    }
  }

  return result
}
