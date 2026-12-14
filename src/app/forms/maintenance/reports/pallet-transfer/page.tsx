import { redirect } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { getAccessInfo, hasAnyModule } from "@/lib/access"
import { PalletTransferReportClient } from "./PalletTransferReportClient"

export const metadata = {
  title: "Pallet Transfer Ledger Report",
}

export default async function PalletTransferReportPage() {
  const access = await getAccessInfo()
  if (!access) redirect("/login?callbackUrl=/forms/maintenance/reports/pallet-transfer")

  if (!hasAnyModule(access, ["GMP_REPORTS", "MAINTENANCE_REPORTS", "PALLET_LEDGER", "WAREHOUSE"])) {
    redirect("/dashboard")
  }

  const transfers = await prisma.palletTransfer.findMany({
    include: {
      fromCustodian: { select: { name: true } },
      toCustodian: { select: { name: true } },
      lines: {
        include: { palletType: { select: { name: true, code: true } } },
      },
    },
    orderBy: { occurredAt: "desc" },
  })

  const records = transfers.map((t) => ({
    id: t.id,
    date: t.occurredAt.toISOString(),
    transferNo: t.transferNo,
    movementType: t.movementType,
    fromCustodian: t.fromCustodian?.name || "-",
    toCustodian: t.toCustodian?.name || "-",
    palletSummary: t.lines.map((l) => `${l.palletType?.name || l.palletType?.code || "Pallet"} x ${l.quantity}`).join(", ") || "-",
    totalPallets: t.lines.reduce((s, l) => s + (Number(l.quantity) || 0), 0),
    transportCompany: t.transportCompany || "-",
    driverName: t.driverName || "-",
    vehicleNo: t.vehicleNo || "-",
    status: t.status,
    remarks: t.remarks || "-",
  }))

  return <PalletTransferReportClient records={records} />
}
