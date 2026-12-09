import { TablePageSkeleton } from "@/components/ui/PageSkeletons"

export default function ProductionStockLoading() {
  return <TablePageSkeleton withTabs tabCount={6} withKpis kpiCount={4} />
}
