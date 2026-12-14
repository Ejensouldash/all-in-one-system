import { redirect } from "next/navigation"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import { canManageBdNotifications } from "@/lib/business-development/access"
import { getBdNotificationSettings } from "@/lib/business-development/notifications"
import { BdNotificationSettingsClient } from "./BdNotificationSettingsClient"

export const metadata = {
  title: "Email Notifications — Business Development | Bubbles O2 AIO",
  description:
    "Configure Strict Opt-In email recipients by workflow type and approval stage, manage global switches, and inspect delivery outbox logs.",
}

export default async function BdNotificationsPage() {
  const session = await auth()
  if (!session) {
    redirect("/login?callbackUrl=/business-development/notifications")
  }

  const access = await getAccessInfo()
  if (!access || !canManageBdNotifications(access)) {
    redirect("/business-development")
  }

  let recipients: Array<{
    id: string
    name: string
    email: string
    recordType: string
    stage: string
    isEnabled: boolean
    createdAt: string
    updatedAt: string
  }> = []

  let outboxItems: Array<{
    id: string
    referenceNo: string | null
    recordType: string
    stage: string
    to: string
    subject: string
    status: string
    error: string | null
    attempts: number
    sentAt: string | null
    createdAt: string
  }> = []

  let totalOutboxCount = 0
  let sentOutboxCount = 0
  let failedOutboxCount = 0
  let migrationPending = false

  const [settings, systemUsers] = await Promise.all([
    getBdNotificationSettings(),
    prisma.user
      .findMany({
        select: { id: true, name: true, email: true, role: true },
        orderBy: [{ name: "asc" }],
      })
      .then((rows) =>
        rows
          .filter((u) => Boolean(u.email && u.email.trim()))
          .map((u) => ({
            id: u.id,
            name: u.name || u.email,
            email: u.email.trim().toLowerCase(),
            role: u.role,
          })),
      )
      .catch(() => []),
  ])

  try {
    const [recList, outList, totalCount, sentCount, failedCount] = await Promise.all([
      prisma.bdNotificationRecipient.findMany({
        orderBy: { createdAt: "asc" },
      }),
      prisma.bdNotificationOutbox.findMany({
        take: 10,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          referenceNo: true,
          recordType: true,
          stage: true,
          to: true,
          subject: true,
          status: true,
          error: true,
          attempts: true,
          sentAt: true,
          createdAt: true,
        },
      }),
      prisma.bdNotificationOutbox.count(),
      prisma.bdNotificationOutbox.count({ where: { status: "SENT" } }),
      prisma.bdNotificationOutbox.count({ where: { status: "FAILED" } }),
    ])

    recipients = recList.map((r) => ({
      id: r.id,
      name: r.name,
      email: r.email,
      recordType: r.recordType,
      stage: r.stage,
      isEnabled: r.isEnabled,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    }))

    outboxItems = outList.map((o) => ({
      id: o.id,
      referenceNo: o.referenceNo,
      recordType: o.recordType,
      stage: o.stage,
      to: o.to,
      subject: o.subject,
      status: o.status,
      error: o.error,
      attempts: o.attempts,
      sentAt: o.sentAt ? o.sentAt.toISOString() : null,
      createdAt: o.createdAt.toISOString(),
    }))

    totalOutboxCount = totalCount
    sentOutboxCount = sentCount
    failedOutboxCount = failedCount
  } catch (err) {
    console.error("BdNotificationsPage data load error:", err)
    migrationPending = true
  }

  const totalPages = Math.max(1, Math.ceil(totalOutboxCount / 10))

  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      <div className="mx-auto max-w-7xl px-4 pt-6 sm:px-6 lg:px-8">
        <BdNotificationSettingsClient
          initialRecipients={recipients}
          initialSettings={settings}
          initialOutbox={outboxItems}
          initialTotalCount={totalOutboxCount}
          initialSentCount={sentOutboxCount}
          initialFailedCount={failedOutboxCount}
          initialTotalPages={totalPages}
          systemUsers={systemUsers}
          userName={session.user?.name || "BD Admin"}
          userEmail={session.user?.email || ""}
          migrationPending={migrationPending}
        />
      </div>
    </div>
  )
}
