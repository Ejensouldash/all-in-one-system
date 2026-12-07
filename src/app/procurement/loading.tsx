import { TablePageSkeleton } from "@/components/ui/PageSkeletons"

export default function ProcurementLoading() {
  return <TablePageSkeleton withTabs tabCount={4} withKpis kpiCount={4} />
}
