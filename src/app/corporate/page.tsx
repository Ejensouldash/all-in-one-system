import { redirect } from "next/navigation"
import { canAccessCorporate, canViewCustomerCare, getAccessInfo } from "@/lib/access"

export default async function CorporateIndexPage() {
  const access = await getAccessInfo()
  if (canAccessCorporate(access)) redirect("/corporate/executives")
  if (canViewCustomerCare(access)) redirect("/corporate/customer-care")
  redirect("/dashboard")
}
