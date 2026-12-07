import { redirect } from "next/navigation"
import { canAccessAssets, getAccessInfo } from "@/lib/access"

export default async function AssetsLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const access = await getAccessInfo()
  if (!access) redirect("/login")
  if (!canAccessAssets(access)) redirect("/dashboard")

  return <>{children}</>
}
