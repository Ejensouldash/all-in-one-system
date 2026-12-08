import { NextResponse } from "next/server"
import { getAccessInfo, hasAnyModule } from "@/lib/access"
import { prisma } from "@/lib/prisma"
import { readR2Object } from "@/lib/sales-ordering/r2"

export const runtime = "nodejs"

export async function GET(request: Request) {
  const access = await getAccessInfo()
  if (!access || !hasAnyModule(access, ["PRODUCT_HOLD_RELEASE"])) {
    return NextResponse.json({ error: "Access denied." }, { status: 403 })
  }

  const { searchParams } = new URL(request.url)
  const documentId = searchParams.get("documentId")
  const download = searchParams.get("download") === "true"

  if (!documentId) {
    return NextResponse.json({ error: "documentId is required." }, { status: 400 })
  }

  try {
    const doc = await prisma.productCoaDocument.findUnique({
      where: { id: documentId },
      select: { fileName: true, r2ObjectKey: true, mimeType: true },
    })

    if (!doc) {
      return NextResponse.json({ error: "COA document not found." }, { status: 404 })
    }

    const buffer = await readR2Object(doc.r2ObjectKey)
    const safeFileName = doc.fileName.replace(/["\r\n]/g, "")

    return new Response(buffer, {
      headers: {
        "Content-Type": doc.mimeType || "application/pdf",
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${safeFileName}"`,
        "Cache-Control": "private, max-age=3600",
      },
    })
  } catch (error) {
    console.error("GET /api/production/product-hold-release/coa/pdf error:", error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to retrieve COA PDF." },
      { status: 500 },
    )
  }
}
