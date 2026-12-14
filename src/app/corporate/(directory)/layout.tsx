import { redirect } from "next/navigation"
import { canAccessCorporate, getAccessInfo } from "@/lib/access"

// Guards the executive directory only. Customer Care sits outside this group because its users do not
// need directory access; it has its own check in customer-care/layout.tsx.
export default async function CorporateDirectoryLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const access = await getAccessInfo()
  if (!canAccessCorporate(access)) {
    redirect("/dashboard")
  }

  return <>{children}</>
}
