import { TablePageSkeleton } from "@/components/ui/PageSkeletons"

export default function OrganizationLoading() {
  return <TablePageSkeleton withKpis kpiCount={3} />
}
