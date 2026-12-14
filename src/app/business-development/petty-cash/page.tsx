import { redirect } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import { formatMalaysiaDate, formatMalaysiaDateTime, malaysiaDayKey, malaysiaDayStart } from "@/lib/dateTime"
import { canAccessBdPettyCash, canReviewBdPettyCash, hasBdRole } from "@/lib/business-development/access"
import { pettyCashCategoryLabel, summarisePettyCashMonth } from "@/lib/business-development/petty-cash"
import { getPettyCashBalance } from "@/lib/business-development/petty-cash-server"
import { PettyCashClient } from "./PettyCashClient"

export const metadata = {
  title: "Petty Cash Reimbursement — Business Development | Bubbles O2 AIO",
}

export default async function PettyCashPage() {
  const access = await getAccessInfo()
  if (!access) redirect("/login")
  if (!canAccessBdPettyCash(access)) redirect("/dashboard")

  const isReviewer = canReviewBdPettyCash(access)
  const mine = isReviewer ? {} : { requesterId: access.userId }
  const today = malaysiaDayKey(new Date())
  const monthStart = malaysiaDayStart(`${today.slice(0, 7)}-01`)

  const [requests, requestsThisMonth, balance, monthTotals, transactions] = await Promise.all([
    prisma.bdPettyCashRequest.findMany({
      where: mine,
      orderBy: { createdAt: "desc" },
      take: 150,
      select: {
        id: true,
        referenceNo: true,
        requesterId: true,
        requesterName: true,
        department: true,
        category: true,
        description: true,
        expenseDate: true,
        amount: true,
        paymentMethod: true,
        status: true,
        decisionNote: true,
        receiptFileName: true,
        submittedAt: true,
        logs: {
          orderBy: { createdAt: "asc" },
          select: { id: true, action: true, actorName: true, remarks: true, createdAt: true },
        },
      },
    }),
    prisma.bdPettyCashRequest.count({ where: { ...mine, createdAt: { gte: monthStart } } }),
    getPettyCashBalance(prisma),
    prisma.bdPettyCashTransaction.groupBy({
      by: ["type", "method"],
      where: { createdAt: { gte: monthStart } },
      _sum: { amount: true },
    }),
    prisma.bdPettyCashTransaction.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
      select: {
        id: true,
        referenceNo: true,
        type: true,
        method: true,
        amount: true,
        description: true,
        createdAt: true,
        request: { select: { requesterId: true, category: true } },
      },
    }),
  ])

  return (
    <main className="mx-auto w-full max-w-[1200px] px-4 py-6 sm:px-6 lg:px-8">
      <PettyCashClient
        today={today}
        requestsThisMonth={requestsThisMonth}
        flow={summarisePettyCashMonth(
          balance,
          monthTotals.map((t) => ({ type: t.type, method: t.method, amount: Number(t._sum.amount ?? 0) })),
        )}
        requests={requests.map((r) => ({
          ...r,
          expenseDate: r.expenseDate.toISOString().slice(0, 10),
          amount: Number(r.amount),
          submittedAt: formatMalaysiaDate(r.submittedAt),
          logs: r.logs.map((l) => ({
            id: l.id,
            action: l.action,
            actorName: l.actorName,
            remarks: l.remarks,
            at: formatMalaysiaDateTime(l.createdAt, false),
          })),
        }))}
        transactions={transactions.map((t) => ({
          id: t.id,
          date: formatMalaysiaDate(t.createdAt),
          referenceNo: t.referenceNo,
          type: t.type,
          method: t.method,
          amount: Number(t.amount),
          // A colleague's payment shows its category only; what they wrote stays between them and the reviewers.
          description:
            t.request && !isReviewer && t.request.requesterId !== access.userId
              ? pettyCashCategoryLabel(t.request.category)
              : t.description,
        }))}
        currentUser={{
          id: access.userId,
          isHod: hasBdRole(access, "approverHod"),
          isFinance: hasBdRole(access, "approverFinance"),
          isReviewer,
        }}
      />
    </main>
  )
}
