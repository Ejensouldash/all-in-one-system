import { auth } from "@/auth"
import { redirect } from "next/navigation"
import { RMIRWForm } from "./RMIRWForm"

export const metadata = {
  title: "Raw Material Inspection Report (Warehouse) - SGMP/15/RMIR(W)",
}

export default async function RMIRWPage() {
  const session = await auth()
  if (!session) redirect("/login?callbackUrl=/forms/maintenance/rmir-w")

  const userName = session.user?.name || "Warehouse Officer"

  return (
    <div className="bg-gray-50 min-h-screen pt-8 pb-24">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <RMIRWForm userName={userName} />
      </div>
    </div>
  )
}
