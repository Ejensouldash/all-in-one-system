import { TablePageSkeleton } from "@/components/ui/PageSkeletons"

export default function PalletTransferLoading() {
  return <TablePageSkeleton withTabs tabCount={5} withKpis kpiCount={4} />
}
