import type { ReactNode } from "react"
import { getActiveGmpStaffData } from "@/lib/gmpStaffServer"
import { GmpStaffProvider } from "@/components/ui/GmpStaffProvider"

export default async function MaintenanceFormsLayout({
  children,
}: {
  children: ReactNode
}) {
  const { staffNames, initialsByUpper } = await getActiveGmpStaffData()

  return (
    <GmpStaffProvider staffNames={staffNames} initialsByUpper={initialsByUpper}>
      {children}
    </GmpStaffProvider>
  )
}
