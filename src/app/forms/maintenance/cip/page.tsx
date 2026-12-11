import { redirect } from "next/navigation"
import { canAccessGmpForms, getAccessInfo } from "@/lib/access"
import { CIPForm } from "./CIPForm"

export const metadata = {
  title: "CIP Cleaning Record - SGMP/05/CIP",
}

export default async function CIPPage() {
  const access = await getAccessInfo()
  if (!access) redirect("/login?callbackUrl=/forms/maintenance/cip")
  if (!canAccessGmpForms(access)) redirect("/forms/maintenance")

  const userName = access.name || "Production Operator"

  return (
    <div className="bg-gray-50 min-h-screen pt-8 pb-24">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <CIPForm userName={userName} />
      </div>
    </div>
  )
}
