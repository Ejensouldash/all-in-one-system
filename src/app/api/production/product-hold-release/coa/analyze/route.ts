import { randomUUID } from "crypto"
import { NextResponse } from "next/server"
import { getAccessInfo, hasAnyModule } from "@/lib/access"
import { extractCoaPdf } from "@/lib/production/coaExtractor"
import { getProductHoldReleaseData } from "@/lib/production/productHoldRelease"
import { deleteR2Object, putR2Object, safePdfName } from "@/lib/sales-ordering/r2"

export const runtime = "nodejs"
export const maxDuration = 120

const MAX_PDF_SIZE = 25 * 1024 * 1024 // 25 MB

export async function POST(request: Request) {
  const access = await getAccessInfo()
  if (!access || !hasAnyModule(access, ["PRODUCT_HOLD_RELEASE"])) {
    return NextResponse.json({ error: "Access denied. PRODUCT_HOLD_RELEASE module is required." }, { status: 403 })
  }

  let uploadedR2Key: string | null = null

  try {
    const formData = await request.formData()
    const file = formData.get("file") as File | null

    if (!file) {
      return NextResponse.json({ error: "Please select a PDF file to upload." }, { status: 400 })
    }

    if (file.size === 0) {
      return NextResponse.json({ error: "The uploaded PDF file is empty." }, { status: 400 })
    }

    if (file.size > MAX_PDF_SIZE) {
      return NextResponse.json({ error: "PDF file exceeds the 25 MB size limit." }, { status: 400 })
    }

    const buffer = Buffer.from(await file.arrayBuffer())
    const header = buffer.subarray(0, 5).toString("ascii")
    if (header !== "%PDF-") {
      return NextResponse.json({ error: "Invalid file format. Only PDF documents are supported." }, { status: 400 })
    }

    const safeName = safePdfName(file.name || "lab-coa-report.pdf")
    const r2ObjectKey = `product-coa/${randomUUID()}-${safeName}`

    // Upload to Cloudflare R2 and extract via Gemini AI in parallel with loading current rows for matching
    await putR2Object(r2ObjectKey, buffer, "application/pdf")
    uploadedR2Key = r2ObjectKey

    const [{ extracted, rawJson, model }, ledger] = await Promise.all([
      extractCoaPdf(buffer),
      getProductHoldReleaseData({ sheet: "ALL", sort: "desc" }),
    ])

    if (!extracted.samples.length) {
      await deleteR2Object(r2ObjectKey).catch(() => {})
      return NextResponse.json(
        { error: "AI could not detect any lab test samples in this PDF. Please verify the document and try again." },
        { status: 422 },
      )
    }

    // Match each extracted sample against live Daily KAR rows by batchNo + bottleSize
    const sampleMatches = extracted.samples.map((sample, index) => {
      const normalizedBatch = sample.batchNo.trim().toUpperCase()
      const matchedRows = ledger.allRows.filter((row) => {
        if (row.batchNo.trim().toUpperCase() !== normalizedBatch) return false
        if (sample.bottleSize === "UNKNOWN") return true
        return row.bottleSize === sample.bottleSize
      })

      return {
        sampleIndex: index,
        sample,
        matchedRowKeys: matchedRows.map((r) => r.rowKey),
        matchedRows: matchedRows.map((r) => ({
          rowKey: r.rowKey,
          productionDate: r.productionDate,
          dateDisplay: r.dateDisplay,
          sku: r.sku,
          bottleSize: r.bottleSize,
          batchNo: r.batchNo,
          allocationType: r.allocationType,
          quantity: r.quantity,
          decisionLabel: r.decisionLabel,
        })),
      }
    })

    // Provide lightweight row catalog for manual matching if any sample wasn't auto-matched
    const availableRows = ledger.allRows.map((r) => ({
      rowKey: r.rowKey,
      productionDate: r.productionDate,
      dateDisplay: r.dateDisplay,
      sku: r.sku,
      bottleSize: r.bottleSize,
      batchNo: r.batchNo,
      allocationType: r.allocationType,
      quantity: r.quantity,
      decisionLabel: r.decisionLabel,
    }))

    return NextResponse.json({
      success: true,
      tempUpload: {
        r2ObjectKey,
        fileName: file.name || safeName,
        fileSizeBytes: file.size,
        mimeType: "application/pdf",
      },
      aiModel: model,
      extracted,
      rawAiJson: rawJson,
      sampleMatches,
      availableRows,
    })
  } catch (error) {
    if (uploadedR2Key) {
      await deleteR2Object(uploadedR2Key).catch(() => {})
    }
    console.error("POST /api/production/product-hold-release/coa/analyze error:", error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to analyze COA PDF." },
      { status: 500 },
    )
  }
}
