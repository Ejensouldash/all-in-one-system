import { redirect } from "next/navigation"
import { getEligibleDailyReports } from "@/app/actions/handover"
import { ProductionHandoverForm } from "@/components/forms/ProductionHandoverForm"
import { getAccessInfo, hasAnyModule } from "@/lib/access"

export default async function NewHandoverPage() {
  const access = await getAccessInfo()
  if (!access) redirect("/login")

  if (!hasAnyModule(access, ["HANDOVER"])) {
    redirect("/forms/production")
  }

  const response = await getEligibleDailyReports()
  const eligibleReports = response.success && response.data ? response.data : []

  return (
    <div className="min-h-screen bg-gray-50 p-4 sm:p-8">
      <div className="max-w-5xl mx-auto">
        <ProductionHandoverForm 
          userId={access.userId} 
          userName={access.name || ""} 
          eligibleReports={eligibleReports} 
        />
      </div>
    </div>
  )
}
