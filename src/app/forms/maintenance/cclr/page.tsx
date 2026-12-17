import { auth } from "@/auth"
import { redirect } from "next/navigation"
import { CCLRForm } from "./CCLRForm"

export const metadata = {
  title: "Chemical Control List Record - SGMP/17/CCLR",
}

export const dynamic = "force-dynamic"

export default async function CCLRPage() {
  const session = await auth()
  if (!session) redirect("/login?callbackUrl=/forms/maintenance/cclr")

  const userName = session.user?.name || "Production Officer"

  return (
    <div className="bg-gray-50 min-h-screen pt-8 pb-24">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <CCLRForm userName={userName} />
      </div>
    </div>
  )
}
