import { NextRequest, NextResponse } from "next/server"
import type { BdDocumentCategory } from "@prisma/client"
import { getAccessInfo } from "@/lib/access"
import {
  canAccessBdCustomers,
  canManageBdOrderTracking,
} from "@/lib/business-development/access"
import { extractBdDocumentWithAi, normalizeBdExtractedDocument } from "@/lib/business-development/ai-document-extractor"
import { fileAndLinkBdDocument } from "@/lib/business-development/filing-linker"
import { buildBdObjectKey, uploadBdFileToR2 } from "@/lib/business-development/r2-storage"
import { geminiUserMessage } from "@/lib/ai/gemini"

export const runtime = "nodejs"
export const maxDuration = 60

export async function POST(request: NextRequest) {
  try {
    const access = await getAccessInfo()
    if (!access || (!canAccessBdCustomers(access) && !canManageBdOrderTracking(access))) {
      return NextResponse.json({ error: "You do not have permission to upload BD documents." }, { status: 403 })
    }

    const formData = await request.formData()
    const file = formData.get("file") as File | null
    if (!file) {
      return NextResponse.json({ error: "A PDF or image file is required." }, { status: 400 })
    }

    const overrideCustomerId = (formData.get("customerId") as string | null)?.trim() || null
    const overrideCategoryRaw = (formData.get("category") as string | null)?.trim() || ""
    const overridePoNumber = (formData.get("poNumber") as string | null)?.trim() || null
    const overrideSoNumber = (formData.get("soNumber") as string | null)?.trim() || null
    const overrideDoNumber = (formData.get("doNumber") as string | null)?.trim() || null
    const remarks = (formData.get("remarks") as string | null)?.trim() || null
    const skipAi = formData.get("skipAi") === "true"

    const arrayBuffer = await file.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)
    const mimeType = file.type || "application/pdf"
    const fileName = file.name || "bd-document.pdf"

    // 1. Store original file in Cloudflare R2 so user can always view & download
    const r2Key = buildBdObjectKey("filing", overrideCustomerId || "unmatched", fileName)
    await uploadBdFileToR2(r2Key, buffer, mimeType)

    // 2. Run Gemini AI classification & extraction unless skipped
    let extracted = normalizeBdExtractedDocument(
      {
        category: overrideCategoryRaw || "OTHER",
        title: fileName.replace(/\.[^.]+$/, ""),
        poNumber: overridePoNumber || "",
        soNumber: overrideSoNumber || "",
        doNumber: overrideDoNumber || "",
        remarks: remarks || "",
        confidence: 1,
      },
      fileName,
    )
    let aiModel = "manual"

    if (!skipAi) {
      try {
        const aiResult = await extractBdDocumentWithAi(buffer, mimeType, fileName)
        extracted = aiResult.data
        aiModel = aiResult.model
      } catch (aiErr) {
        console.warn("[BD Smart Upload] AI extraction fallback:", aiErr)
        extracted = normalizeBdExtractedDocument(
          {
            category: overrideCategoryRaw || "OTHER",
            title: fileName.replace(/\.[^.]+$/, ""),
            poNumber: overridePoNumber || "",
            soNumber: overrideSoNumber || "",
            doNumber: overrideDoNumber || "",
            remarks: remarks || "",
            warnings: [geminiUserMessage(aiErr, "AI could not read this document; the file was archived for manual review.")],
            confidence: 0,
          },
          fileName,
        )
        aiModel = "fallback-error"
      }
    }

    // 3. Auto-file into Customer Master Folder & auto-link PO <-> SO <-> DO
    const filed = await fileAndLinkBdDocument({
      extracted,
      fileName,
      r2ObjectKey: r2Key,
      mimeType,
      fileSize: buffer.length,
      aiModel,
      uploadedById: access.userId,
      overrideCustomerId,
      overrideCategory: (overrideCategoryRaw || undefined) as BdDocumentCategory | undefined,
      overridePoNumber,
      overrideSoNumber,
      overrideDoNumber,
      remarks,
    })

    return NextResponse.json({
      success: true,
      document: filed.document,
      linkedOrderId: filed.linkedOrderId,
      matchedCustomerId: filed.matchedCustomerId,
      matchedCustomerName: filed.matchedCustomerName,
      extracted,
      aiModel,
    })
  } catch (error: unknown) {
    console.error("[BD Smart Upload] Error:", error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to upload document." },
      { status: 500 },
    )
  }
}
