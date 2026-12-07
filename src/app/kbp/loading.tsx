import { TablePageSkeleton } from "@/components/ui/PageSkeletons"

export default function KbpLoading() {
  return <TablePageSkeleton withTabs tabCount={2} withKpis kpiCount={4} />
}
