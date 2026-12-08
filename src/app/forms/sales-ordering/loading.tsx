import { ContentOnlySkeleton } from "@/components/ui/PageSkeletons"

export default function SalesOrderingLoading() {
  return <ContentOnlySkeleton withKpis kpiCount={4} />
}
