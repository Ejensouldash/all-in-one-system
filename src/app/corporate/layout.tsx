import { redirect } from "next/navigation"
import { canAccessCorporate, getAccessInfo } from "@/lib/access"

export default async function CorporateLayout({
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
