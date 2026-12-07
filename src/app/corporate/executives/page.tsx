import { canManageCorporate, getAccessInfo } from "@/lib/access"
import { CorporateExecutivesClient } from "@/components/corporate/CorporateExecutivesClient"

export const dynamic = "force-dynamic"

export default async function CorporateExecutivesPage() {
  const access = await getAccessInfo()
  const canManage = canManageCorporate(access)

  return <CorporateExecutivesClient canManage={canManage} />
}
