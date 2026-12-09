import { canManageCorporate, getAccessInfo } from "@/lib/access"
import { CorporateOrganizationsClient } from "@/components/corporate/CorporateOrganizationsClient"

export const dynamic = "force-dynamic"

export default async function CorporateOrganizationsPage() {
  const access = await getAccessInfo()
  const canManage = canManageCorporate(access)

  return <CorporateOrganizationsClient canManage={canManage} />
}
