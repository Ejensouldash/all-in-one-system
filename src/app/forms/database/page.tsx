import { Suspense } from "react"
import { getAccessInfo, hasAnyModule } from "@/lib/access"
import { prisma } from "@/lib/prisma"
import { redirect } from "next/navigation"
import { FormsTabs } from "@/components/forms/FormsTabs"
import { DatabaseManagerClient } from "@/components/forms/DatabaseManagerClient"
import { TableBlockSkeleton } from "@/components/ui/PageSkeletons"
import { AlertTriangle, Database } from "lucide-react"

const PAGE_SIZE = 50

async function AsyncDatabaseManager({
  tab,
  page,
  q,
}: {
  tab: "REPORTS" | "DO"
  page: number
  q: string
}) {
  const skip = (page - 1) * PAGE_SIZE

  const reportWhere = q
    ? {
        OR: [
          { preparedBy: { contains: q, mode: "insensitive" as const } },
          { line: { contains: q, mode: "insensitive" as const } },
          { shift: { contains: q, mode: "insensitive" as const } },
        ],
      }
    : {}

  const doWhere = q
    ? {
        OR: [
          { doNumber: { contains: q, mode: "insensitive" as const } },
          { receiverName: { contains: q, mode: "insensitive" as const } },
        ],
      }
    : {}

  const [totalReports, totalTransferIns, dailyReports, transferIns] = await Promise.all([
    prisma.dailyReport.count({ where: reportWhere }),
    prisma.transferIn.count({ where: doWhere }),
    tab === "REPORTS"
      ? prisma.dailyReport.findMany({
          where: reportWhere,
          orderBy: { createdAt: "desc" },
          skip,
          take: PAGE_SIZE,
          select: {
            id: true,
            date: true,
            shift: true,
            line: true,
            preparedBy: true,
            status: true,
          },
        })
      : Promise.resolve([]),
    tab === "DO"
      ? prisma.transferIn.findMany({
          where: doWhere,
          orderBy: { createdAt: "desc" },
          skip,
          take: PAGE_SIZE,
          select: {
            id: true,
            receiveDate: true,
            receiveTime: true,
            doNumber: true,
            receiverName: true,
            _count: { select: { items: true } },
          },
        })
      : Promise.resolve([]),
  ])

  const formattedTransferIns = transferIns.map((t) => ({
    id: t.id,
    receiveDate: t.receiveDate,
    receiveTime: t.receiveTime,
    doNumber: t.doNumber,
    receiverName: t.receiverName,
    itemCount: t._count.items,
  }))

  return (
    <DatabaseManagerClient
      dailyReports={dailyReports}
      transferIns={formattedTransferIns}
      activeTab={tab}
      currentPage={page}
      pageSize={PAGE_SIZE}
      totalReports={totalReports}
      totalTransferIns={totalTransferIns}
      initialQuery={q}
    />
  )
}

export default async function FormsDatabasePage(props: {
  searchParams?: Promise<{ tab?: string; page?: string; q?: string }>
}) {
  const [access, resolvedParams] = await Promise.all([
    getAccessInfo(),
    props.searchParams,
  ])
  if (!access) redirect("/login")

  const role = access.isSuperAdmin ? "SUPERADMIN" : access.role
  const hasDatabaseAccess = hasAnyModule(access, ["DATABASE_MANAGER"])

  if (!hasDatabaseAccess) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-8">
        <FormsTabs
          role={role}
          hasDatabaseAccess={hasDatabaseAccess}
        />
        <div className="bg-red-50 border border-red-200 rounded-xl p-12 text-center flex flex-col items-center">
          <AlertTriangle className="h-16 w-16 text-red-500 mb-4" />
          <h2 className="text-2xl font-black text-red-800 tracking-tight">Access Restricted</h2>
          <p className="text-red-600 mt-2 font-medium">The Database Manager is strictly restricted to Superadmin users only due to irreversible deletion capabilities.</p>
        </div>
      </div>
    )
  }

  const tab: "REPORTS" | "DO" = resolvedParams?.tab === "DO" ? "DO" : "REPORTS"
  const page = Math.max(1, parseInt(resolvedParams?.page || "1", 10) || 1)
  const q = resolvedParams?.q?.trim() || ""

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-8 animate-in fade-in duration-300 pb-12">
      <FormsTabs
        role={role}
        hasDatabaseAccess={hasDatabaseAccess}
      />

      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-black uppercase tracking-tight text-gray-900 flex items-center">
            <Database className="w-6 h-6 mr-3 text-red-600" />
            Database Manager
          </h1>
          <p className="text-sm text-gray-500 mt-1 font-medium">Bulk select and delete raw records from the database.</p>
        </div>
      </div>

      <Suspense key={`${tab}-${page}-${q}`} fallback={<div className="animate-pulse"><TableBlockSkeleton rows={8} /></div>}>
        <AsyncDatabaseManager tab={tab} page={page} q={q} />
      </Suspense>
    </div>
  )
}
