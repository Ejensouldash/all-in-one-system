import { NextRequest, NextResponse } from "next/server"
import { canManageCorporate, getAccessInfo } from "@/lib/access"
import { importManualCorporateExecutives } from "@/lib/corporate/sync-service"

export const dynamic = "force-dynamic"
export const maxDuration = 60

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024 // 10 MB
const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
])

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const access = await getAccessInfo()
  if (!canManageCorporate(access)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }

  const { id } = await context.params
  const contentType = req.headers.get("content-type") || ""

  try {
    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData()
      const file = formData.get("file")
      const rawText = formData.get("rawText")
      const sourceLabel = formData.get("sourceLabel")
      const includeOnlyExecsRaw = formData.get("includeOnlyExecutives")
      const includeOnlyExecutives =
        includeOnlyExecsRaw === null ? undefined : includeOnlyExecsRaw !== "false"

      if (file && file instanceof File && file.size > 0) {
        if (file.size > MAX_UPLOAD_BYTES) {
          return NextResponse.json(
            { error: "File exceeds the 10 MB limit." },
            { status: 400 }
          )
        }
        const mimeType =
          file.type === "image/jpg" ? "image/jpeg" : file.type.toLowerCase()
        if (!ALLOWED_MIME_TYPES.has(mimeType)) {
          return NextResponse.json(
            { error: "Only PDF, PNG, JPG, and WebP files are supported." },
            { status: 400 }
          )
        }
        const buffer = Buffer.from(await file.arrayBuffer())
        const result = await importManualCorporateExecutives({
          organizationId: id,
          triggeredById: access?.userId,
          fileBuffer: buffer,
          fileMimeType: mimeType,
          sourceLabel:
            typeof sourceLabel === "string" && sourceLabel.trim()
              ? sourceLabel.trim()
              : `Uploaded file: ${file.name}`,
          includeOnlyExecutives,
        })
        return NextResponse.json({ result })
      }

      if (typeof rawText === "string" && rawText.trim().length > 10) {
        const result = await importManualCorporateExecutives({
          organizationId: id,
          triggeredById: access?.userId,
          rawText,
          sourceLabel:
            typeof sourceLabel === "string" && sourceLabel.trim()
              ? sourceLabel.trim()
              : "Manual text paste",
          includeOnlyExecutives,
        })
        return NextResponse.json({ result })
      }

      return NextResponse.json(
        { error: "Please provide pasted text or a PDF/image file." },
        { status: 400 }
      )
    }

    const body = await req.json()
    const result = await importManualCorporateExecutives({
      organizationId: id,
      triggeredById: access?.userId,
      rawText: typeof body?.rawText === "string" ? body.rawText : null,
      sourceLabel: typeof body?.sourceLabel === "string" ? body.sourceLabel : null,
      includeOnlyExecutives:
        typeof body?.includeOnlyExecutives === "boolean"
          ? body.includeOnlyExecutives
          : undefined,
    })
    return NextResponse.json({ result })
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Manual import failed." },
      { status: 400 }
    )
  }
}
