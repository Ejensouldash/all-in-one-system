import { redirect } from "next/navigation"
import Link from "next/link"
import {
  Users,
  UserCheck,
  PackageSearch,
  FileCheck2,
  Truck,
  Wallet,
  Receipt,
  ArrowRight,
  Coins,
  FolderKanban,
  Clock,
  Info,
  Bell,
  Upload,
  Zap,
  BarChart3,
  FileText,
  FolderOpen,
  Plus,
  AlertTriangle,
} from "lucide-react"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import {
  canAccessBdExpedite,
  canAccessBdKpi,
  canAccessBdPoSubmission,
  canRequestBdExpedite,
  canAccessBdPettyCash,
  canManageBdNotifications,
  canReviewBdPettyCash,
  canViewBdDashboard,
  hasBdRole,
} from "@/lib/business-development/access"
import { pettyCashCategoryLabel, PETTY_CASH_STAGES } from "@/lib/business-development/petty-cash"
import { getStockDays } from "@/lib/business-development/warehouse-snapshot"
import { StockSnapshotCards } from "@/components/business-development/StockSnapshotCards"
import { BD_CLAIM_STAGES, bdAdvanceStages, describeBdStatus } from "@/lib/business-development/constants"
import { SkuStockCards } from "@/components/business-development/SkuStockCards"
import { BdOperationalFlow } from "@/components/business-development/BdOperationalFlow"
import { DeliveryScheduleWidget } from "@/components/business-development/DeliveryScheduleWidget"
import { getMasterListPipelineCounts, getMasterListYears, getOperationalFlow } from "@/lib/business-development/master-list-server"
import { getExpediteSummary, getWeeklyDeliverySchedule } from "@/lib/business-development/ops-server"
import {
  SHAREPOINT_FORMAT_FOLDER,
  SHAREPOINT_ROOT_FOLDER,
  expediteStatusClass,
  expediteStatusLabel,
  sharepointFolderUrl,
} from "@/lib/business-development/ops-shared"
import { malaysiaDayKey } from "@/lib/dateTime"

export const metadata = {
  title: "BD Management Dashboard — Business Development | Bubbles O2 AIO",
}

export default async function BdDashboardPage(props: { searchParams: Promise<{ flowYear?: string }> }) {
  const access = await getAccessInfo()
  if (!access) redirect("/login")
  if (!canViewBdDashboard(access)) redirect("/dashboard")

  const todayKey = malaysiaDayKey(new Date())
  const currentYear = Number(todayKey.slice(0, 4))
  const { flowYear: flowYearParam } = await props.searchParams
  const requestedYear = Number(flowYearParam)
  const flowYear = Number.isInteger(requestedYear) && requestedYear >= 2024 && requestedYear <= currentYear ? requestedYear : currentYear
  const canOpenExpedite = canAccessBdExpedite(access)
  const canOpenPoSubmission = canAccessBdPoSubmission(access)
  const canOpenKpi = canAccessBdKpi(access)

  const canOpenPettyCash = canAccessBdPettyCash(access)
  const canOpenNotifications = canManageBdNotifications(access)
  // Same rule as the petty cash page: staff count their own requests, reviewers count everyone's.
  const visiblePettyCash = canReviewBdPettyCash(access) ? {} : { requesterId: access.userId }
  const myPettyCashStages = [
    ...(hasBdRole(access, "approverHod") ? ["PENDING_HOD" as const] : []),
    ...(hasBdRole(access, "approverFinance") ? ["PENDING_FINANCE" as const] : []),
  ]

  const [
    totalNewCustomerRegs,
    pendingRegistrations,
    outstandingPos,
    pendingSoPos,
    pendingDeliveryPos,
    pendingAdvancesCount,
    pendingClaimsCount,
    recentOrders,
    actionableAdvances,
    actionableClaims,
    pendingPettyCashCount,
    myPendingPettyCash,
    stockDays,
    flow,
    flowYears,
    expediteSummary,
    schedule,
    masterListCounts,
  ] = await Promise.all([
    prisma.customerRegistration.count(),
    prisma.customerRegistration.count({
      where: {
        OR: [{ status: "PENDING" }, { onboardingStatus: { in: ["PENDING", "IN_PROGRESS"] } }],
      },
    }),
    prisma.bdOrderTracking.count({
      where: { status: { not: "FULLY_DELIVERED" } },
    }),
    prisma.bdOrderTracking.count({
      where: { salesOrders: { none: {} }, status: { not: "FULLY_DELIVERED" } },
    }),
    prisma.bdOrderTracking.count({
      where: {
        status: {
          in: [
            "PENDING",
            "IN_PRODUCTION",
            "READY_FOR_COLLECTION",
            "SCHEDULED_FOR_DELIVERY",
            "PARTIALLY_DELIVERED",
          ],
        },
      },
    }),
    prisma.bdAdvanceRequest.count({
      where: { status: { in: ["PENDING_HOD", "PENDING_COO", "PENDING_FINANCE"] } },
    }),
    prisma.bdClaimRequest.count({
      where: {
        status: {
          in: [
            "PENDING_ADMIN_CHECK",
            "PENDING_HOD",
            "PENDING_HR",
            "PENDING_ACCOUNTANT",
            "PENDING_MD",
          ],
        },
      },
    }),
    prisma.bdOrderTracking.findMany({
      orderBy: { updatedAt: "desc" },
      take: 6,
      include: { lines: true, salesOrders: true },
    }),
    prisma.bdAdvanceRequest.findMany({
      where: { status: { in: ["PENDING_HOD", "PENDING_COO", "PENDING_FINANCE"] } },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: {
        id: true,
        referenceNo: true,
        requesterName: true,
        eventName: true,
        destination: true,
        totalAmount: true,
        status: true,
        requiresCooApproval: true,
      },
    }),
    prisma.bdClaimRequest.findMany({
      where: {
        status: {
          in: [
            "PENDING_ADMIN_CHECK",
            "PENDING_HOD",
            "PENDING_HR",
            "PENDING_ACCOUNTANT",
            "PENDING_MD",
          ],
        },
      },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: {
        id: true,
        referenceNo: true,
        requesterName: true,
        eventName: true,
        balanceToClaim: true,
        status: true,
      },
    }),
    canOpenPettyCash
      ? prisma.bdPettyCashRequest.count({
          where: { ...visiblePettyCash, status: { in: ["PENDING_HOD", "PENDING_FINANCE"] } },
        })
      : 0,
    prisma.bdPettyCashRequest.findMany({
      where: { status: { in: myPettyCashStages } },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { id: true, referenceNo: true, requesterName: true, category: true, amount: true, status: true },
    }),
    getStockDays(),
    getOperationalFlow(flowYear),
    getMasterListYears(),
    canOpenExpedite ? getExpediteSummary() : null,
    getWeeklyDeliverySchedule(),
    getMasterListPipelineCounts(),
  ])
  const yearOptions = Array.from(new Set([currentYear, ...flowYears.filter((y) => y <= currentYear)])).sort((a, b) => b - a)

  const myPendingAdvances = actionableAdvances.filter(
    (a) =>
      (a.status === "PENDING_HOD" && hasBdRole(access, "approverHod")) ||
      (a.status === "PENDING_COO" && hasBdRole(access, "approverCoo")) ||
      (a.status === "PENDING_FINANCE" && hasBdRole(access, "approverFinance")),
  )

  const myPendingClaims = actionableClaims.filter(
    (c) =>
      ((c.status === "PENDING_HOD" || c.status === "PENDING_ADMIN_CHECK") && hasBdRole(access, "approverHod")) ||
      (c.status === "PENDING_HR" && hasBdRole(access, "approverHr")) ||
      (c.status === "PENDING_ACCOUNTANT" && hasBdRole(access, "approverFinance")) ||
      (c.status === "PENDING_MD" && hasBdRole(access, "approverMd")),
  )

  const kpiCards = [
    {
      label: "New Customer",
      sub: "Total registrations",
      value: totalNewCustomerRegs,
      href: "/business-development/customers",
      icon: Users,
      accent: "text-teal-400",
    },
    {
      label: "Pending Registration",
      sub: "Awaiting docs / verification",
      value: pendingRegistrations,
      href: "/business-development/customers",
      icon: UserCheck,
      accent: "text-amber-400",
    },
    {
      label: "Outstanding PO",
      sub: masterListCounts ? "Master List rows with no DO yet" : "POs not fully delivered",
      value: masterListCounts ? masterListCounts.outstanding : outstandingPos,
      href: "/business-development/tracking",
      icon: PackageSearch,
      accent: "text-cyan-400",
    },
    {
      label: "Pending SO",
      sub: masterListCounts ? "Master List rows with no SO yet" : "Awaiting linked UBS SO",
      value: masterListCounts ? masterListCounts.pendingSo : pendingSoPos,
      href: "/business-development/tracking",
      icon: FileCheck2,
      accent: "text-sky-400",
    },
    {
      label: "Pending Delivery",
      sub: masterListCounts ? "SO issued, awaiting DO from LNW" : "Awaiting delivery / collection",
      value: masterListCounts ? masterListCounts.pendingDelivery : pendingDeliveryPos,
      href: "/business-development/tracking",
      icon: Truck,
      accent: "text-emerald-400",
    },
    {
      label: "Pending Advance",
      sub: "Awaiting approval / finance",
      value: pendingAdvancesCount,
      href: "/business-development/advances",
      icon: Wallet,
      accent: "text-orange-400",
    },
    {
      label: "Pending Claim",
      sub: "Awaiting review / approval",
      value: pendingClaimsCount,
      href: "/business-development/claims",
      icon: Receipt,
      accent: "text-rose-400",
    },
    ...(canOpenPettyCash
      ? [
          {
            label: "Pending Petty Cash",
            sub: "Awaiting HOD / payment",
            value: pendingPettyCashCount,
            href: "/business-development/petty-cash",
            icon: Coins,
            accent: "text-lime-400",
          },
        ]
      : []),
  ]
  const approvalCount = myPendingAdvances.length + myPendingClaims.length + myPendingPettyCash.length

  return (
    <main className="mx-auto w-full max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8">
      <header className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.24em] text-teal-700">
            Bubbles O2 • Business Development Department
          </p>
          <h1 className="mt-1 text-3xl font-black tracking-tight text-slate-950">
            BD Management Dashboard (BD × SOD × LNW)
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Integrated operational tracking across Business Development, Sales Order Department, and Logistics &amp; Warehouse, plus Customer Filing, Petty Cash, Advance Requests, and Claims/TEV.
          </p>
        </div>
        {canOpenNotifications && (
          <Link
            href="/business-development/notifications"
            className="inline-flex shrink-0 items-center gap-2 self-start rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-black text-slate-900 shadow-xs transition hover:border-teal-300 hover:bg-teal-50/60 hover:text-teal-800 sm:self-auto"
          >
            <Bell className="h-4 w-4 text-teal-600" />
            Email Notifications
          </Link>
        )}
      </header>

      <div className="mb-6">
        <StockSnapshotCards
          days={stockDays}
          action={
            <Link
              href="/business-development/warehouse"
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-sm font-semibold text-teal-700 hover:underline"
            >
              Warehouse Dashboard <ArrowRight className="h-4 w-4" />
            </Link>
          }
        />
        <div className="mt-4">
          <SkuStockCards days={stockDays} />
        </div>
      </div>

      {/* BD x SOD x LNW operational widgets */}
      <div className="mb-6 grid gap-4 lg:grid-cols-3">
        {expediteSummary && (
          <section className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Zap className="h-4 w-4 text-amber-500" /> Expedite Delivery (Special Case)
                </h2>
                <p className="text-[11px] text-slate-500">BD listed · SOD controlled · Live status</p>
              </div>
              <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-700">
                {expediteSummary.pendingCount} pending
              </span>
            </div>
            {expediteSummary.lateCount > 0 && (
              <p className="mt-3 flex items-center gap-1.5 rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold text-rose-700">
                <AlertTriangle className="h-3.5 w-3.5" /> {expediteSummary.lateCount} LATE ALERT (&gt;3 days without SOD response)
              </p>
            )}
            <ul className="mt-3 space-y-2 text-xs">
              {expediteSummary.items.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate font-semibold text-slate-800">
                    {item.customerName} <span className="font-normal text-slate-500">(PO {item.poNumber})</span>
                  </span>
                  <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${item.isLate ? "border-rose-300 bg-rose-100 text-rose-800" : expediteStatusClass(item.status)}`}>
                    {item.isLate ? "LATE" : item.status === "PENDING" ? "Pending SOD" : expediteStatusLabel(item.status).split(" - ")[0]}
                  </span>
                </li>
              ))}
              {expediteSummary.items.length === 0 && (
                <li className="py-3 text-center text-slate-400">No active expedite requests.</li>
              )}
            </ul>
            <div className="mt-auto flex flex-wrap gap-2 pt-4">
              {canRequestBdExpedite(access) && (
                <Link
                  href="/business-development/expedite?view=request"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-950 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Expedite Request
                </Link>
              )}
              <Link
                href="/business-development/expedite"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Open Expedite <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </section>
        )}

        <DeliveryScheduleWidget days={schedule.days} today={todayKey} />

        {canOpenPoSubmission && (
          <section className="flex flex-col rounded-2xl border border-teal-200 bg-gradient-to-br from-teal-50 to-white p-5 shadow-sm">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Upload className="h-4 w-4 text-teal-600" /> Submit Purchase Order (PO)
            </h2>
            <p className="mt-1 text-[11px] text-slate-500">For the BD Team · 6-step guided flow</p>
            <p className="mt-3 rounded-lg bg-white/80 px-2.5 py-2 font-mono text-[10px] leading-relaxed text-slate-600 ring-1 ring-slate-200">
              Documents &gt; {SHAREPOINT_ROOT_FOLDER} &gt; {currentYear} &gt; [MONTH] &gt; [DATE] &gt; [NORMAL ORDER / PETROMART]
            </p>
            <div className="mt-auto flex flex-col gap-2 pt-4">
              <Link
                href="/business-development/submit-po"
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-teal-600 px-3 py-2 text-xs font-bold text-white hover:bg-teal-700"
              >
                <Upload className="h-3.5 w-3.5" /> Submit PO
              </Link>
              <div className="grid grid-cols-2 gap-2">
                <a
                  href={sharepointFolderUrl([SHAREPOINT_ROOT_FOLDER, SHAREPOINT_FORMAT_FOLDER])}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-2 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                >
                  <FileText className="h-3.5 w-3.5 text-rose-600" /> Format PO Manual
                </a>
                <Link
                  href="/business-development/submit-po#recent-files"
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-2 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                >
                  <FolderOpen className="h-3.5 w-3.5" /> View Submitted Files
                </Link>
              </div>
            </div>
          </section>
        )}
      </div>

      {/* Live Operational KPI Cards (Dark Executive Panel matching Proposal Slide 19) */}
      <section className="rounded-3xl bg-slate-950 p-6 text-white shadow-xl">
        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-4">
          {kpiCards.map((card) => {
            const Icon = card.icon
            return (
              <Link
                key={card.label}
                href={card.href}
                className="group rounded-2xl border border-white/10 bg-slate-900/90 p-4 transition hover:border-teal-400/50 hover:bg-slate-800/80"
              >
                <div className="flex items-center justify-between">
                  <span className={`text-3xl font-black tracking-tight ${card.accent}`}>
                    {card.value.toLocaleString("en-MY")}
                  </span>
                  <Icon className="h-5 w-5 text-slate-500 group-hover:text-teal-300 transition" />
                </div>
                <p className="mt-2 text-sm font-black text-white">{card.label}</p>
                <p className="text-[11px] text-slate-400">{card.sub}</p>
              </Link>
            )
          })}

          {/* SOD Clarification Card */}
          <div
            className={`flex flex-col justify-between rounded-2xl border border-amber-400/30 bg-amber-950/30 p-4 text-xs ${
              // With the petty cash card the rows are already full, so the note takes its own.
              canOpenPettyCash ? "col-span-full" : ""
            }`}
          >
            <div className="flex items-center gap-1.5 font-black text-amber-300">
              <Info className="h-4 w-4" /> OUTSTANDING PO &amp; DELIVERY
            </div>
            <p className="mt-1.5 leading-relaxed text-amber-100/90">
              Please check PO &amp; UBS SO/DO Tracking or the SOD System for the latest delivery status. For enquiries, contact SOD or Logistics directly via WhatsApp.
            </p>
          </div>
        </div>

        {/* Quick Access Bar */}
        <div className="mt-6 border-t border-white/10 pt-4">
          <p className="mb-2.5 text-[10px] font-black uppercase tracking-[0.2em] text-teal-300">
            Quick Links
          </p>
          <div className="flex flex-wrap gap-2">
            {canOpenPettyCash && (
              <Link href="/business-development/petty-cash" className="inline-flex items-center gap-1.5 rounded-xl bg-teal-500 px-3.5 py-2 text-xs font-black text-slate-950 hover:bg-teal-400">
                <Coins className="h-3.5 w-3.5" /> Petty Cash
              </Link>
            )}
            <Link href="/business-development/advances" className="inline-flex items-center gap-1.5 rounded-xl bg-teal-500/20 px-3.5 py-2 text-xs font-black text-teal-200 hover:bg-teal-500/30">
              <Wallet className="h-3.5 w-3.5" /> Advance Request
            </Link>
            <Link href="/business-development/claims" className="inline-flex items-center gap-1.5 rounded-xl bg-teal-500/20 px-3.5 py-2 text-xs font-black text-teal-200 hover:bg-teal-500/30">
              <Receipt className="h-3.5 w-3.5" /> Submit Claim
            </Link>
            <Link href="/business-development/customers" className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2 text-xs font-black text-white hover:bg-white/20">
              <FolderKanban className="h-3.5 w-3.5" /> Customer Filing
            </Link>
            <Link href="/business-development/tracking" className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2 text-xs font-black text-white hover:bg-white/20">
              <PackageSearch className="h-3.5 w-3.5" /> PO &amp; SO Tracking
            </Link>
            {canOpenPoSubmission && (
              <Link href="/business-development/submit-po" className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2 text-xs font-black text-white hover:bg-white/20">
                <Upload className="h-3.5 w-3.5" /> Submit PO
              </Link>
            )}
            {canOpenExpedite && (
              <Link href="/business-development/expedite" className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2 text-xs font-black text-white hover:bg-white/20">
                <Zap className="h-3.5 w-3.5" /> Expedite Delivery
              </Link>
            )}
            {canOpenKpi && (
              <Link href="/business-development/kpi" className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2 text-xs font-black text-white hover:bg-white/20">
                <BarChart3 className="h-3.5 w-3.5" /> KPI &amp; Performance
              </Link>
            )}
            {canOpenNotifications && (
              <Link href="/business-development/notifications" className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2 text-xs font-black text-white hover:bg-white/20">
                <Bell className="h-3.5 w-3.5" /> Email Notifications
              </Link>
            )}
          </div>
        </div>
      </section>

      <div className="mt-6">
        <BdOperationalFlow
          flow={flow}
          years={yearOptions}
          currentMonth={flowYear === currentYear ? Number(todayKey.slice(5, 7)) : null}
        />
      </div>

      {/* Bottom 2-Column Operational Queues */}
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        {/* Pending My Approval Queue */}
        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-black text-slate-950">
              <Clock className="h-4 w-4 text-amber-600" />
              Action Required (Pending Your Approval)
            </h2>
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-black text-amber-900">
              {approvalCount}
            </span>
          </div>

          <div className="mt-4 divide-y divide-slate-100 text-xs">
            {myPendingAdvances.map((a) => (
              <Link
                key={a.id}
                href="/business-development/advances"
                className="flex items-center justify-between py-3 hover:bg-slate-50 rounded-xl px-2 transition"
              >
                <div>
                  <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-black text-amber-900">
                    ADVANCE
                  </span>{" "}
                  <span className="font-mono font-black text-slate-900">{a.referenceNo}</span>
                  <p className="mt-0.5 text-slate-500">
                    {a.requesterName} · {a.eventName || a.destination}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-black text-slate-950">RM {a.totalAmount.toFixed(2)}</p>
                  <p className="text-[10px] font-bold text-teal-700">{describeBdStatus(a.status, bdAdvanceStages(a.requiresCooApproval)).label} →</p>
                </div>
              </Link>
            ))}

            {myPendingClaims.map((c) => (
              <Link
                key={c.id}
                href="/business-development/claims"
                className="flex items-center justify-between py-3 hover:bg-slate-50 rounded-xl px-2 transition"
              >
                <div>
                  <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-black text-rose-900">
                    CLAIM / TEV
                  </span>{" "}
                  <span className="font-mono font-black text-slate-900">{c.referenceNo}</span>
                  <p className="mt-0.5 text-slate-500">
                    {c.requesterName} · {c.eventName || "Expense Claim"}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-black text-emerald-700">Bal: RM {c.balanceToClaim.toFixed(2)}</p>
                  <p className="text-[10px] font-bold text-teal-700">{describeBdStatus(c.status, BD_CLAIM_STAGES).label} →</p>
                </div>
              </Link>
            ))}

            {myPendingPettyCash.map((p) => (
              <Link
                key={p.id}
                href="/business-development/petty-cash"
                className="flex items-center justify-between py-3 hover:bg-slate-50 rounded-xl px-2 transition"
              >
                <div>
                  <span className="rounded bg-teal-100 px-1.5 py-0.5 text-[10px] font-black text-teal-900">
                    PETTY CASH
                  </span>{" "}
                  <span className="font-mono font-black text-slate-900">{p.referenceNo}</span>
                  <p className="mt-0.5 text-slate-500">
                    {p.requesterName} · {pettyCashCategoryLabel(p.category)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-black text-slate-950">RM {p.amount.toFixed(2)}</p>
                  <p className="text-[10px] font-bold text-teal-700">{describeBdStatus(p.status, PETTY_CASH_STAGES).label} →</p>
                </div>
              </Link>
            ))}

            {approvalCount === 0 && (
              <p className="py-8 text-center font-semibold text-slate-400">
                No requests currently pending your approval.
              </p>
            )}
          </div>
        </section>

        {/* Recent PO / UBS SO Tracking */}
        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-black text-slate-950">
              <PackageSearch className="h-4 w-4 text-teal-600" />
              Recent Tracked POs &amp; Delivery Balances
            </h2>
            <Link
              href="/business-development/tracking"
              className="inline-flex items-center gap-1 text-xs font-black text-teal-700 hover:underline"
            >
              View All <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="mt-4 divide-y divide-slate-100 text-xs">
            {recentOrders.map((o) => {
              const ord = o.lines.reduce((s, l) => s + l.qtyOrdered, 0)
              const del = o.lines.reduce((s, l) => s + l.qtyDelivered, 0)
              const bal = o.lines.reduce((s, l) => s + l.qtyBalance, 0)
              return (
                <div key={o.id} className="flex items-center justify-between py-3">
                  <div>
                    <p className="font-black text-slate-950">
                      {o.poNumber} · <span className="font-semibold text-slate-600">{o.customerName}</span>
                    </p>
                    <p className="text-[11px] text-slate-400">
                      UBS SO: {o.salesOrders.map((s) => s.soNumber).join(", ") || "Pending"}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold text-slate-800">
                      {del}/{ord} (Bal: <span className="text-amber-700">{bal}</span>)
                    </p>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-black text-slate-700">
                      {o.status.replace(/_/g, " ")}
                    </span>
                  </div>
                </div>
              )
            })}
            {recentOrders.length === 0 && (
              <p className="py-8 text-center font-semibold text-slate-400">
                No PO tracking records yet. Upload a UBS PDF or sync from Sales Ordering.
              </p>
            )}
          </div>
        </section>
      </div>
    </main>
  )
}
