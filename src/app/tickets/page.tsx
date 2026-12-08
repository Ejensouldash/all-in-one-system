import { Suspense } from "react"
import { prisma } from "@/lib/prisma"
import { redirect } from "next/navigation"
import { NewTicketButton } from "./NewTicketButton"
import { TicketTable } from "@/components/tickets/TicketTable"
import { SearchInput } from "@/components/ui/SearchInput"
import { Pagination } from "@/components/ui/Pagination"
import { TableBlockSkeleton } from "@/components/ui/PageSkeletons"
import { getAccessInfo, hasAnyModule } from "@/lib/access"

const ITEMS_PER_PAGE = 50

async function AsyncTicketsList({
  userId,
  unitId,
  isSuperAdmin,
  query,
  currentPage,
}: {
  userId: string
  unitId: string | null
  isSuperAdmin: boolean
  query: string
  currentPage: number
}) {
  const baseWhere = isSuperAdmin
    ? {}
    : { OR: [{ createdById: userId }, { unitId }] }

  const ticketNumberMatch = query.match(/\d+/)
  const searchTicketNumber = ticketNumberMatch ? parseInt(ticketNumberMatch[0], 10) : null

  const searchWhere = query ? {
    OR: [
      { title: { contains: query, mode: "insensitive" } },
      { requesterName: { contains: query, mode: "insensitive" } },
      ...(searchTicketNumber ? [{ ticketNumber: searchTicketNumber }] : [])
    ]
  } : {}

  const whereClause = { ...baseWhere, ...searchWhere }

  const [totalTickets, tickets] = await Promise.all([
    prisma.ticket.count({ where: whereClause as any }),
    prisma.ticket.findMany({
      where: whereClause as any,
      include: {
        createdBy: { select: { id: true, name: true, email: true } },
        linkedAsset: {
          select: {
            id: true,
            brand: true,
            model: true,
            serialNumber: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: ITEMS_PER_PAGE,
      skip: (currentPage - 1) * ITEMS_PER_PAGE
    }),
  ])

  const totalPages = Math.ceil(totalTickets / ITEMS_PER_PAGE)

  return (
    <>
      <TicketTable tickets={tickets} isSuperAdmin={isSuperAdmin} />
      <Pagination totalPages={totalPages} />
    </>
  )
}

export default async function TicketsPage(props: { searchParams?: Promise<{ query?: string; page?: string }> }) {
  const [searchParams, access] = await Promise.all([
    props.searchParams,
    getAccessInfo(),
  ])

  if (!access) redirect("/login")
  if (!hasAnyModule(access, ["TICKETS"])) redirect("/dashboard")

  const query = searchParams?.query || ""
  const currentPage = Number(searchParams?.page) || 1
  const isSuperAdmin = access.isSuperAdmin

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">IT Tickets</h1>
          <p className="text-gray-500 mt-1">
            {isSuperAdmin ? "Manage all company IT requests." : "Track your department's IT requests."}
          </p>
        </div>
        <div className="flex flex-col sm:flex-row gap-3 w-full sm:w-auto">
          <div className="w-full sm:w-64">
            <SearchInput placeholder="Search tickets..." />
          </div>
          <NewTicketButton />
        </div>
      </div>

      <Suspense key={`${query}-${currentPage}`} fallback={<div className="animate-pulse"><TableBlockSkeleton rows={8} /></div>}>
        <AsyncTicketsList
          userId={access.userId}
          unitId={access.unitId}
          isSuperAdmin={isSuperAdmin}
          query={query}
          currentPage={currentPage}
        />
      </Suspense>
    </div>
  )
}
