import { TablePageSkeleton } from "@/components/ui/PageSkeletons"

export default function MarketingLoading() {
  return <TablePageSkeleton withTabs tabCount={6} withKpis kpiCount={4} />
}
