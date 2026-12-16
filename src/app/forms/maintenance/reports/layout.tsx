import { redirect } from "next/navigation"
import { getAccessInfo, hasAnyModule, canAccessFms, canEditGmpReports } from "@/lib/access"
import { GmpReportEditProvider } from "@/components/forms/gmp-report-edit/GmpReportEdit"

export default async function ReportsLayout({ children }: { children: React.ReactNode }) {
  const access = await getAccessInfo()
  if (!access) redirect("/login?callbackUrl=/forms/maintenance/reports")

  if (!hasAnyModule(access, ["GMP_REPORTS", "MAINTENANCE_REPORTS"])) {
    if (access.modules.includes("GMP_FORMS") || access.modules.includes("MAINTENANCE_FORMS")) {
      redirect("/forms/maintenance")
    }
    if (access.modules.includes("MAINTENANCE_DASHBOARD") && canAccessFms(access)) {
      redirect("/forms/maintenance/dashboard")
    }
    // /forms re-routes the user to whichever section they DO have access to
    redirect("/forms")
  }

  return <GmpReportEditProvider canEdit={canEditGmpReports(access)}>{children}</GmpReportEditProvider>
}
