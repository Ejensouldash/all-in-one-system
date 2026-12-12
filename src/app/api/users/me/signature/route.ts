import { NextResponse } from "next/server"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"

export const dynamic = "force-dynamic"

const USER_SIGNATURE_SELECT = {
  id: true,
  name: true,
  email: true,
  signatureUrl: true,
  signatureUpdatedAt: true,
} as const

/**
 * Returns the currently authenticated user's live digital signature metadata.
 * Uses a dynamic GET route instead of a Server Action so long-lived browser tabs
 * never fail with stale deployment Action IDs and non-GET middleware guards never block it.
 */
export async function GET() {
  try {
    const session = await auth()
    if (!session?.user?.id && !session?.user?.email) {
      return NextResponse.json(
        { success: false, error: "Not authenticated" },
        { status: 401, headers: { "Cache-Control": "no-store, max-age=0" } }
      )
    }

    let user = session.user.id
      ? await prisma.user.findUnique({
          where: { id: session.user.id },
          select: USER_SIGNATURE_SELECT,
        })
      : null

    if (!user && session.user.email) {
      user = await prisma.user.findUnique({
        where: { email: session.user.email },
        select: USER_SIGNATURE_SELECT,
      })
    }

    if (!user) {
      return NextResponse.json(
        { success: false, error: "User record not found" },
        { status: 404, headers: { "Cache-Control": "no-store, max-age=0" } }
      )
    }

    return NextResponse.json(
      { success: true, data: user },
      { status: 200, headers: { "Cache-Control": "no-store, max-age=0" } }
    )
  } catch (error: unknown) {
    console.error("Error fetching current user signature:", error)
    const message = error instanceof Error ? error.message : "Failed to load signature"
    return NextResponse.json(
      { success: false, error: message },
      { status: 500, headers: { "Cache-Control": "no-store, max-age=0" } }
    )
  }
}
