import { redirect } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { getAccessInfo, hasAnyModule } from "@/lib/access"
import {
  WarehouseExcelImportClient,
  type ImportHistoryItem,
} from "@/components/warehouse/WarehouseExcelImportClient"

export const metadata = {
  title: "Warehouse Excel AI Import",
}

export const dynamic = "force-dynamic"

export default async function WarehouseImportPage() {
  const access = await getAccessInfo()
  if (!access) redirect("/login?callbackUrl=/forms/warehouse/import")

  if (!hasAnyModule(access, ["WAREHOUSE"])) {
    redirect("/forms/warehouse/reports")
  }

  const recentImports = await prisma.warehouseMovementImportBatch.findMany({
    orderBy: { createdAt: "desc" },
    take: 20,
    include: {
      importedBy: {
        select: { name: true },
      },
    },
  })

  const initialHistory: ImportHistoryItem[] = recentImports.map((item) => ({
    id: item.id,
    fileName: item.fileName,
    sheetName: item.sheetName,
    periodMonth: item.periodMonth,
    periodYear: item.periodYear,
    inRowsCount: item.inRowsCount,
    outRowsCount: item.outRowsCount,
    doCreatedCount: item.doCreatedCount,
    gatePassCount: item.gatePassCount,
    openingTopupCount: item.openingTopupCount,
    skippedDuplicates: item.skippedDuplicates,
    status: item.status,
    createdAt: item.createdAt.toISOString(),
    importedByName: item.importedBy?.name || "System",
  }))

  return <WarehouseExcelImportClient initialHistory={initialHistory} />
}
