import type { ReactNode } from "react"
import Link from "next/link"
import { redirect } from "next/navigation"
import { ShieldAlert } from "lucide-react"
import { getAccessInfo, canAccessFms } from "@/lib/access"

/**
 * Server-side gate for every Facilities Maintenance (FMS) route segment.
 * Renders an access notice instead of redirecting, so a user who still holds an older
 * MAINTENANCE_* module can never bounce between FMS and the pages that redirect into it.
 */
export async function FmsAccessGate({
  children,
  callbackUrl,
}: {
  children: ReactNode
  callbackUrl: string
}) {
  const access = await getAccessInfo()
  if (!access) redirect(`/login?callbackUrl=${encodeURIComponent(callbackUrl)}`)

  if (!canAccessFms(access)) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-4">
        <div className="max-w-md w-full bg-white rounded-xl border border-gray-100 shadow-sm p-8 text-center">
          <div className="mx-auto h-12 w-12 rounded-full bg-amber-50 border border-amber-100 flex items-center justify-center">
            <ShieldAlert className="h-6 w-6 text-amber-600" />
          </div>
          <h1 className="mt-4 text-lg font-bold text-gray-900">Tiada akses FMS</h1>
          <p className="mt-2 text-sm text-gray-500">
            Modul Facilities Maintenance (FMS) hanya untuk pengguna yang diberi akses. Sila hubungi IT jika anda perlukan akses.
          </p>
          <p className="mt-2 text-xs text-gray-400">
            Untuk lapor kerosakan, imbas QR FMS Work Request di kilang.
          </p>
          <Link
            href="/dashboard"
            className="mt-6 inline-flex items-center justify-center rounded-lg bg-gray-900 px-4 py-2 text-sm font-semibold text-white hover:bg-gray-800"
          >
            Kembali ke Dashboard
          </Link>
        </div>
      </div>
    )
  }

  return <>{children}</>
}
