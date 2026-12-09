import { ContentOnlySkeleton } from "@/components/ui/PageSkeletons"

export default function WarehouseLoading() {
  return <ContentOnlySkeleton withKpis kpiCount={4} />
}
