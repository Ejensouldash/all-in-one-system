import type { ReactNode } from "react"
import Link from "next/link"
import { redirect } from "next/navigation"
import { ShieldAlert } from "lucide-react"
import { getAccessInfo, canAccessNrho } from "@/lib/access"

// Gate for every /nrho-project page: superadmin or a holder of any NRHO_PROJECT* module.
// Shows a notice instead of redirecting so it can never loop with pages that redirect here.
export default async function NrhoProjectLayout({ children }: { children: ReactNode }) {
  const access = await getAccessInfo()
  if (!access) redirect("/login?callbackUrl=%2Fnrho-project")

  if (!canAccessNrho(access)) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-4">
        <div className="max-w-md w-full bg-white rounded-xl border border-gray-100 shadow-sm p-8 text-center">
          <div className="mx-auto h-12 w-12 rounded-full bg-amber-50 border border-amber-100 flex items-center justify-center">
            <ShieldAlert className="h-6 w-6 text-amber-600" />
          </div>
          <h1 className="mt-4 text-lg font-bold text-gray-900">Tiada akses NRHO Project</h1>
          <p className="mt-2 text-sm text-gray-500">
            NRHO Project Hub hanya untuk pengguna yang diberi akses. Sila hubungi IT jika anda perlukan akses.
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
