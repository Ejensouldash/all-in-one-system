import { NextResponse } from "next/server"
import { getAccessInfo, hasAnyModule } from "@/lib/access"
import { getProductHoldReleaseData } from "@/lib/production/productHoldRelease"
import {
  parsePositiveReleaseWorkbooks,
  type WorkbookFileInput,
} from "@/lib/production/positiveReleaseExcelParser"

export const runtime = "nodejs"
export const maxDuration = 60

const MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024 // 20 MB per file

export async function POST(request: Request) {
  const access = await getAccessInfo()
  if (!access || !hasAnyModule(access, ["PRODUCT_HOLD_RELEASE"])) {
    return NextResponse.json(
      { error: "Access denied. PRODUCT_HOLD_RELEASE module is required." },
      { status: 403 },
    )
  }

  try {
    const formData = await request.formData()
    const uploadedFiles: File[] = []

    for (const entry of formData.getAll("files")) {
      if (entry instanceof File && entry.size > 0) {
        uploadedFiles.push(entry)
      }
    }
    const singleFile = formData.get("file")
    if (uploadedFiles.length === 0 && singleFile instanceof File && singleFile.size > 0) {
      uploadedFiles.push(singleFile)
    }

    if (uploadedFiles.length === 0) {
      return NextResponse.json(
        { error: "Please select at least one Excel (.xlsx) file to upload." },
        { status: 400 },
      )
    }

    const workbooks: WorkbookFileInput[] = []
    for (const file of uploadedFiles) {
      const fileName = file.name || "positive-release.xlsx"
      if (!/\.xlsx$/i.test(fileName)) {
        return NextResponse.json(
          { error: `Unsupported file "${fileName}". Please upload .xlsx Excel workbooks.` },
          { status: 400 },
        )
      }
      if (file.size > MAX_FILE_SIZE_BYTES) {
        return NextResponse.json(
          { error: `File "${fileName}" exceeds the 20 MB limit.` },
          { status: 400 },
        )
      }
      const buffer = Buffer.from(await file.arrayBuffer())
      if (buffer.length === 0) {
        return NextResponse.json(
          { error: `File "${fileName}" is empty.` },
          { status: 400 },
        )
      }
      workbooks.push({ fileName, buffer })
    }

    const existingData = await getProductHoldReleaseData({ sheet: "ALL", sort: "asc" })
    const parsed = await parsePositiveReleaseWorkbooks({
      files: workbooks,
      existingRows: existingData.allRows,
    })

    if (parsed.rows.length === 0) {
      return NextResponse.json(
        {
          error:
            "No valid Positive Release rows could be extracted from the uploaded workbook(s). Please verify the sheet headers (DATE, SKU, BATCH NUMBER, QUANTITY).",
          warnings: parsed.globalWarnings,
        },
        { status: 400 },
      )
    }

    return NextResponse.json(parsed)
  } catch (error) {
    console.error("POST /api/production/product-hold-release/import/parse error:", error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to parse Excel workbook." },
      { status: 500 },
    )
  }
}
