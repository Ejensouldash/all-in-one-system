import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import {
  canAccessGmpForms,
  canAccessGmpReports,
  canAccessGmpSummary,
  getAccessInfo,
} from "@/lib/access"
import {
  getSignatureBufferFromR2,
  isValidSignatureVersion,
} from "@/lib/signature-storage"

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const access = await getAccessInfo()
    if (!access) {
      return new NextResponse("Unauthorized", { status: 401 })
    }

    const { id } = await context.params
    if (!id) {
      return new NextResponse("Missing user ID", { status: 400 })
    }

    const canViewOtherSignatures =
      access.userId === id ||
      access.isSuperAdmin ||
      canAccessGmpForms(access) ||
      canAccessGmpReports(access) ||
      canAccessGmpSummary(access) ||
      access.modules.includes("REMINDERS") ||
      access.modules.includes("MAINTENANCE_DASHBOARD")

    if (!canViewOtherSignatures) {
      return new NextResponse("Forbidden", { status: 403 })
    }

    const versionParam = req.nextUrl.searchParams.get("v")
    if (versionParam !== null && !isValidSignatureVersion(versionParam)) {
      return new NextResponse("Invalid signature version parameter", { status: 400 })
    }

    // Verify user exists in database
    const user = await prisma.user.findUnique({
      where: { id },
      select: { id: true, signatureUrl: true },
    })

    if (!user) {
      return new NextResponse("Signature not found", { status: 404 })
    }

    // Legacy unversioned URLs (?t= or no v param) require active User.signatureUrl
    if (versionParam === null && !user.signatureUrl) {
      return new NextResponse("Signature not found", { status: 404 })
    }

    const buffer = await getSignatureBufferFromR2(id, versionParam)
    if (!buffer) {
      return new NextResponse("Signature image not found in storage", { status: 404 })
    }

    const cacheControl = versionParam
      ? "private, max-age=31536000, immutable"
      : "private, max-age=3600, stale-while-revalidate=86400"

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": cacheControl,
      },
    })
  } catch (error: unknown) {
    console.error("Error serving signature:", error)
    return new NextResponse("Internal Server Error", { status: 500 })
  }
}
