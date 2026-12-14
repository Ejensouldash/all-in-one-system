"use server"

import { revalidatePath } from "next/cache"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import { canManageBdNotifications } from "@/lib/business-development/access"
import {
  BD_NOTIFICATION_RECORD_TYPES,
  BD_NOTIFICATION_SETTING_KEYS,
  BD_NOTIFICATION_STAGES,
} from "@/lib/business-development/constants"
import {
  generateBdTestEmailHtml,
  getBdNotificationSettings,
  queueBdEmailNotification,
  retryBdOutboxNotification,
} from "@/lib/business-development/notifications"

const VALID_RECORD_TYPES = new Set<string>(BD_NOTIFICATION_RECORD_TYPES.map((t) => t.id))
const VALID_STAGES = new Set<string>(BD_NOTIFICATION_STAGES.map((s) => s.id))
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

async function requireBdNotificationAdmin() {
  const session = await auth()
  if (!session) return { ok: false as const, error: "Unauthorized access." }

  const access = await getAccessInfo()
  if (!access || !canManageBdNotifications(access)) {
    return {
      ok: false as const,
      error: "Insufficient permissions. Only SuperAdmins, BD Admin Checkers, or BD HODs can manage BD email notifications.",
    }
  }

  return { ok: true as const, session, access }
}

/**
 * Fetch global BD notification switches.
 */
export async function getBdNotificationSettingsAction() {
  const gate = await requireBdNotificationAdmin()
  if (!gate.ok) {
    return { masterEnabled: true, notifyRequester: false }
  }
  return getBdNotificationSettings()
}

/**
 * Update global BD email notification switches (Master Switch & Requester Updates).
 */
export async function updateBdNotificationSettingsAction(input: {
  masterEnabled?: boolean
  notifyRequester?: boolean
}) {
  const gate = await requireBdNotificationAdmin()
  if (!gate.ok) return { success: false, error: gate.error }

  try {
    const ops = []

    if (typeof input.masterEnabled === "boolean") {
      ops.push(
        prisma.setting.upsert({
          where: { key: BD_NOTIFICATION_SETTING_KEYS.masterEnabled },
          create: {
            key: BD_NOTIFICATION_SETTING_KEYS.masterEnabled,
            value: input.masterEnabled ? "true" : "false",
          },
          update: {
            value: input.masterEnabled ? "true" : "false",
          },
        }),
      )
    }

    if (typeof input.notifyRequester === "boolean") {
      ops.push(
        prisma.setting.upsert({
          where: { key: BD_NOTIFICATION_SETTING_KEYS.notifyRequester },
          create: {
            key: BD_NOTIFICATION_SETTING_KEYS.notifyRequester,
            value: input.notifyRequester ? "true" : "false",
          },
          update: {
            value: input.notifyRequester ? "true" : "false",
          },
        }),
      )
    }

    if (ops.length > 0) {
      await prisma.$transaction(ops)
    }

    const updated = await getBdNotificationSettings()
    revalidatePath("/business-development/notifications")
    return { success: true, settings: updated }
  } catch (err: unknown) {
    console.error("updateBdNotificationSettingsAction error:", err)
    const msg = err instanceof Error ? err.message : "Failed to update notification settings."
    return { success: false, error: msg }
  }
}

/**
 * Fetch all configured BD notification recipients.
 */
export async function getBdNotificationRecipients() {
  const gate = await requireBdNotificationAdmin()
  if (!gate.ok) return []

  try {
    return await prisma.bdNotificationRecipient.findMany({
      orderBy: [{ createdAt: "asc" }],
    })
  } catch (err) {
    console.error("getBdNotificationRecipients error:", err)
    return []
  }
}

/**
 * Create a new BD notification recipient rule.
 */
export async function createBdNotificationRecipient(formData: FormData) {
  const gate = await requireBdNotificationAdmin()
  if (!gate.ok) return { success: false, error: gate.error }

  const name = ((formData.get("name") as string) || "").trim()
  const email = ((formData.get("email") as string) || "").trim().toLowerCase()
  const recordTypeRaw = ((formData.get("recordType") as string) || "ALL").trim().toUpperCase()
  const stageRaw = ((formData.get("stage") as string) || "ALL").trim().toUpperCase()
  const isEnabled = formData.get("isEnabled") === "true" || formData.get("isEnabled") === "on"

  if (!name || !email) {
    return { success: false, error: "Recipient name and email address are required." }
  }

  if (!EMAIL_REGEX.test(email)) {
    return { success: false, error: "Please enter a valid email address." }
  }

  const recordType = VALID_RECORD_TYPES.has(recordTypeRaw) ? recordTypeRaw : "ALL"
  const stage = VALID_STAGES.has(stageRaw) ? stageRaw : "ALL"

  try {
    const existing = await prisma.bdNotificationRecipient.findFirst({
      where: {
        email: { equals: email, mode: "insensitive" },
        recordType,
        stage,
      },
    })

    if (existing) {
      return {
        success: false,
        error: "A rule with the same email, record type, and approval stage already exists.",
      }
    }

    const recipient = await prisma.bdNotificationRecipient.create({
      data: {
        name,
        email,
        recordType,
        stage,
        isEnabled,
      },
    })

    revalidatePath("/business-development/notifications")
    return {
      success: true,
      recipient: {
        ...recipient,
        createdAt: recipient.createdAt.toISOString(),
        updatedAt: recipient.updatedAt.toISOString(),
      },
    }
  } catch (err: unknown) {
    console.error("createBdNotificationRecipient error:", err)
    const msg = err instanceof Error ? err.message : "Failed to create recipient."
    return { success: false, error: msg }
  }
}

/**
 * Update an existing BD notification recipient rule.
 */
export async function updateBdNotificationRecipient(id: string, formData: FormData) {
  const gate = await requireBdNotificationAdmin()
  if (!gate.ok) return { success: false, error: gate.error }

  const name = ((formData.get("name") as string) || "").trim()
  const email = ((formData.get("email") as string) || "").trim().toLowerCase()
  const recordTypeRaw = ((formData.get("recordType") as string) || "ALL").trim().toUpperCase()
  const stageRaw = ((formData.get("stage") as string) || "ALL").trim().toUpperCase()
  const isEnabled = formData.get("isEnabled") === "true" || formData.get("isEnabled") === "on"

  if (!name || !email) {
    return { success: false, error: "Recipient name and email address are required." }
  }

  if (!EMAIL_REGEX.test(email)) {
    return { success: false, error: "Please enter a valid email address." }
  }

  const recordType = VALID_RECORD_TYPES.has(recordTypeRaw) ? recordTypeRaw : "ALL"
  const stage = VALID_STAGES.has(stageRaw) ? stageRaw : "ALL"

  try {
    const duplicate = await prisma.bdNotificationRecipient.findFirst({
      where: {
        id: { not: id },
        email: { equals: email, mode: "insensitive" },
        recordType,
        stage,
      },
    })

    if (duplicate) {
      return {
        success: false,
        error: "Another rule with the same email, record type, and approval stage already exists.",
      }
    }

    const recipient = await prisma.bdNotificationRecipient.update({
      where: { id },
      data: {
        name,
        email,
        recordType,
        stage,
        isEnabled,
      },
    })

    revalidatePath("/business-development/notifications")
    return {
      success: true,
      recipient: {
        ...recipient,
        createdAt: recipient.createdAt.toISOString(),
        updatedAt: recipient.updatedAt.toISOString(),
      },
    }
  } catch (err: unknown) {
    console.error("updateBdNotificationRecipient error:", err)
    const msg = err instanceof Error ? err.message : "Failed to update recipient."
    return { success: false, error: msg }
  }
}

/**
 * Toggle a BD notification recipient active/inactive.
 */
export async function toggleBdNotificationRecipient(id: string, isEnabled: boolean) {
  const gate = await requireBdNotificationAdmin()
  if (!gate.ok) return { success: false, error: gate.error }

  try {
    const recipient = await prisma.bdNotificationRecipient.update({
      where: { id },
      data: { isEnabled },
    })

    revalidatePath("/business-development/notifications")
    return {
      success: true,
      recipient: {
        ...recipient,
        createdAt: recipient.createdAt.toISOString(),
        updatedAt: recipient.updatedAt.toISOString(),
      },
    }
  } catch (err: unknown) {
    console.error("toggleBdNotificationRecipient error:", err)
    const msg = err instanceof Error ? err.message : "Failed to update recipient status."
    return { success: false, error: msg }
  }
}

/**
 * Delete a BD notification recipient rule.
 */
export async function deleteBdNotificationRecipient(id: string) {
  const gate = await requireBdNotificationAdmin()
  if (!gate.ok) return { success: false, error: gate.error }

  try {
    await prisma.bdNotificationRecipient.delete({ where: { id } })
    revalidatePath("/business-development/notifications")
    return { success: true }
  } catch (err: unknown) {
    console.error("deleteBdNotificationRecipient error:", err)
    const msg = err instanceof Error ? err.message : "Failed to delete recipient."
    return { success: false, error: msg }
  }
}

/**
 * Fetch paginated BD outbox logs (omitting heavy HTML payload to minimize database egress).
 */
export async function getBdOutboxPaginated(page: number = 1, pageSize: number = 10) {
  const gate = await requireBdNotificationAdmin()
  if (!gate.ok) {
    return {
      items: [],
      totalCount: 0,
      sentCount: 0,
      failedCount: 0,
      totalPages: 1,
      currentPage: 1,
    }
  }

  const safePage = Math.max(1, page)
  const safePageSize = Math.max(1, Math.min(50, pageSize))
  const skip = (safePage - 1) * safePageSize

  try {
    const [items, totalCount, sentCount, failedCount] = await Promise.all([
      prisma.bdNotificationOutbox.findMany({
        skip,
        take: safePageSize,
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

    const totalPages = Math.max(1, Math.ceil(totalCount / safePageSize))

    return {
      items: items.map((item) => ({
        ...item,
        sentAt: item.sentAt ? item.sentAt.toISOString() : null,
        createdAt: item.createdAt.toISOString(),
      })),
      totalCount,
      sentCount,
      failedCount,
      totalPages,
      currentPage: safePage,
    }
  } catch (err) {
    console.error("getBdOutboxPaginated error:", err)
    return {
      items: [],
      totalCount: 0,
      sentCount: 0,
      failedCount: 0,
      totalPages: 1,
      currentPage: safePage,
    }
  }
}

/**
 * Retry delivery of a failed outbox email.
 */
export async function retryBdOutboxEmailAction(outboxId: string) {
  const gate = await requireBdNotificationAdmin()
  if (!gate.ok) return { success: false, error: gate.error }

  const res = await retryBdOutboxNotification(outboxId)
  if (res.success) {
    revalidatePath("/business-development/notifications")
  }
  return res
}

/**
 * Send a test verification email via Resend and log it in BdNotificationOutbox.
 */
export async function sendBdTestEmailAction(email: string, name?: string) {
  const gate = await requireBdNotificationAdmin()
  if (!gate.ok) return { success: false, error: gate.error }

  const targetEmail = (email || "").trim().toLowerCase()
  if (!targetEmail || !EMAIL_REGEX.test(targetEmail)) {
    return { success: false, error: "Please provide a valid destination email address." }
  }

  const recipientName = (name || "").trim() || "BD Approver"
  const subject = "[Test Verification] BubblesO2 BD Email Notifications"
  const html = generateBdTestEmailHtml(recipientName, targetEmail)

  const res = await queueBdEmailNotification({
    referenceNo: "TEST",
    recordType: "TEST",
    stage: "TEST",
    to: targetEmail,
    subject,
    html,
  })

  revalidatePath("/business-development/notifications")

  if (!res.success) {
    return {
      success: false,
      error: res.error || "Failed to send test email via Resend. Please check your API key.",
    }
  }

  return {
    success: true,
    message: `Test email sent successfully to ${targetEmail} via Resend.`,
  }
}
