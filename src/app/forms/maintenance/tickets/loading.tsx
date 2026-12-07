import { TablePageSkeleton } from "@/components/ui/PageSkeletons"

export default function MaintenanceTicketsLoading() {
  return <TablePageSkeleton withTabs tabCount={5} withKpis kpiCount={4} />
}
