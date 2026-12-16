import { NextRequest, NextResponse } from "next/server"
import { getAccessInfo } from "@/lib/access"
import { canSubmitBdPo, canUploadBdSo } from "@/lib/business-development/access"
import { readPoDocumentWithAi } from "@/lib/business-development/ai-po-reader"
import { computeFileSha256, detectPoDuplicates } from "@/lib/business-development/po-duplicate-detector"
import {
  PO_UPLOAD_MAX_BYTES,
  PO_UPLOAD_MIME,
  buildStandardPoFileName,
  sharepointDateFolder,
  sharepointMonthFolder,
  type PoDocType,
} from "@/lib/business-development/ops-shared"
import { peekNextDailyPoRunningNumber } from "@/lib/business-development/po-submission-storage"
import { malaysiaDayKey } from "@/lib/dateTime"

export const runtime = "nodejs"
export const maxDuration = 60

function parseIsoParts(iso: string): { year: number; month: number; day: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim())
  if (!m) return null
  const year = Number(m[1])
  const month = Number(m[2])
  const day = Number(m[3])
  if (year < 2025 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
  if (day > lastDay) return null
  return { year, month, day }
}

/**
 * Smart AI PO / SO Reading + Multi-Layer Duplicate Check + Daily Running Number Preview.
 * Uses gemini-4-hydrogen with automatic fallback to gemini-3.8-flash.
 */
export async function POST(request: NextRequest) {
  try {
    const access = await getAccessInfo()
    if (!access) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const formData = await request.formData()
    const file = formData.get("file") as File | null
    if (!file) return NextResponse.json({ error: "File is required." }, { status: 400 })

    const requestedType: PoDocType = formData.get("docType") === "SO" ? "SO" : "PO"
    if (requestedType === "PO" && !canSubmitBdPo(access)) {
      return NextResponse.json({ error: "You do not have permission to submit Purchase Orders." }, { status: 403 })
    }
    if (requestedType === "SO" && !canUploadBdSo(access)) {
      return NextResponse.json({ error: "Only SOD can upload Sales Orders." }, { status: 403 })
    }

    const mimeType = file.type || (file.name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "")
    if (!PO_UPLOAD_MIME.has(mimeType)) {
      return NextResponse.json({ error: "Only PDF, PNG, JPG and Excel (XLSX/XLS) files are accepted." }, { status: 415 })
    }
    if (file.size <= 0 || file.size > PO_UPLOAD_MAX_BYTES) {
      return NextResponse.json({ error: "Files must be smaller than 25 MB." }, { status: 413 })
    }

    const buffer = Buffer.from(await file.arrayBuffer())
    const fileHash = computeFileSha256(buffer)

    const ai = await readPoDocumentWithAi({
      buffer,
      mimeType,
      fileName: file.name,
      docType: requestedType,
    })

    const fallbackDateRaw = String(formData.get("fallbackDate") || "").trim()
    const todayIso = malaysiaDayKey(new Date())
    const effectiveDate =
      (parseIsoParts(ai.data.poDate) ? ai.data.poDate : null) ??
      (parseIsoParts(fallbackDateRaw) ? fallbackDateRaw : null) ??
      todayIso
    const dateParts = parseIsoParts(effectiveDate) ?? parseIsoParts(todayIso)!

    const monthFolder = sharepointMonthFolder(dateParts.year, dateParts.month)
    const dateFolder = sharepointDateFolder(dateParts.month, dateParts.day)

    const [duplicates, nextRunningNumber] = await Promise.all([
      detectPoDuplicates({
        docType: requestedType,
        fileHash,
        poNumber: ai.data.poNumber || null,
        customerName: ai.data.companyName || null,
        poDate: ai.data.poDate || effectiveDate,
        totalAmount: ai.data.totalAmount > 0 ? ai.data.totalAmount : null,
      }),
      peekNextDailyPoRunningNumber({
        docType: requestedType,
        poDate: effectiveDate,
        year: dateParts.year,
        monthFolder,
        dateFolder,
      }),
    ])

    const suggestedFileName = buildStandardPoFileName({
      docType: requestedType,
      companyName: ai.data.companyName || ai.data.outletName,
      poDateIso: effectiveDate,
      runningNumber: nextRunningNumber,
      originalFileName: file.name,
    })

    return NextResponse.json({
      success: true,
      model: ai.model,
      fallbackUsed: ai.fallbackUsed,
      fileHash,
      extracted: ai.data,
      effectiveDate,
      suggestedFolder: {
        year: dateParts.year,
        month: dateParts.month,
        day: dateParts.day,
        category: ai.data.suggestedCategory,
        destination: requestedType === "SO" ? "MAIN" : ai.data.suggestedDestination,
      },
      nextRunningNumber,
      suggestedFileName,
      duplicates,
    })
  } catch (error) {
    console.error("[BD Smart PO Analyze] Failed:", error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not analyze this PO file." },
      { status: 500 },
    )
  }
}
