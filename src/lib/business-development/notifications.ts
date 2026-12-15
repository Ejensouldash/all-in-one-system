import "server-only"

import { prisma } from "@/lib/prisma"
import { generateCreditCheckRejectedEmail, sendEmailNotification } from "@/lib/email"
import { formatMalaysiaDateTime } from "@/lib/dateTime"
import { BD_MODULES } from "@/lib/business-development/access"
import {
  BD_NOTIFICATION_SETTING_KEYS,
  type BdNotificationStage,
} from "@/lib/business-development/constants"
import { escapeHtml } from "@/lib/business-development/text"

const APP_BASE_URL = (
  process.env.NEXT_PUBLIC_APP_URL ||
  process.env.APP_URL ||
  "https://bubbleso2-aio.vercel.app"
).replace(/\/$/, "")

const MODULE_TO_STAGE: Record<string, Exclude<BdNotificationStage, "ALL">> = {
  [BD_MODULES.adminCheck]: "ADMIN_CHECK",
  [BD_MODULES.approverHod]: "HOD",
  [BD_MODULES.approverCoo]: "COO",
  [BD_MODULES.approverHr]: "HR",
  [BD_MODULES.approverFinance]: "FINANCE",
  [BD_MODULES.approverMd]: "MD",
  [BD_MODULES.carManage]: "CAR_ADMIN",
}

const RECORD_TYPES = {
  ADVANCE: {
    canonicalType: "ADVANCE" as const,
    title: "Advance Request",
    path: "/business-development/advances",
  },
  CLAIM: {
    canonicalType: "CLAIM" as const,
    title: "Staff Claim / TEV",
    path: "/business-development/claims",
  },
  "PETTY CASH": {
    canonicalType: "PETTY_CASH" as const,
    title: "Petty Cash Reimbursement",
    path: "/business-development/petty-cash",
  },
  PETTY_CASH: {
    canonicalType: "PETTY_CASH" as const,
    title: "Petty Cash Reimbursement",
    path: "/business-development/petty-cash",
  },
  CAR_REQUEST: {
    canonicalType: "CAR_REQUEST" as const,
    title: "Car Request",
    path: "/business-development/cars",
  },
  CREDIT_CHECK: {
    canonicalType: "CREDIT_CHECK" as const,
    title: "PO Credit Check Rejected",
    path: "/forms/sales-ordering",
  },
  EXPEDITE: {
    canonicalType: "EXPEDITE" as const,
    title: "Expedite Delivery Request",
    path: "/business-development/expedite",
  },
} as const

export type BdCanonicalRecordType = "CLAIM" | "ADVANCE" | "PETTY_CASH" | "CAR_REQUEST" | "CREDIT_CHECK" | "EXPEDITE"

export interface BdNotificationSettings {
  masterEnabled: boolean
  notifyRequester: boolean
}

export interface BdOutboxPayload {
  referenceNo?: string | null
  recordType: BdCanonicalRecordType | "TEST"
  stage: string
  to: string
  subject: string
  html: string
}

/**
 * Maps a BD approval module ID or explicit stage identifier to a canonical notification stage.
 */
export function resolveBdNotificationStage(
  targetModule?: string | null,
  stage?: Exclude<BdNotificationStage, "ALL"> | null,
): Exclude<BdNotificationStage, "ALL"> | null {
  if (stage) return stage
  if (!targetModule) return null
  return MODULE_TO_STAGE[targetModule] ?? null
}

/**
 * Reads global BD email notification switches from the Setting table.
 * Defaults:
 * - masterEnabled: true (safe under Strict Opt-In — no stage emails fire until recipients are added)
 * - notifyRequester: false (safe default — prevents requester emails until explicitly enabled)
 */
export async function getBdNotificationSettings(): Promise<BdNotificationSettings> {
  try {
    const rows = await prisma.setting.findMany({
      where: {
        key: {
          in: [
            BD_NOTIFICATION_SETTING_KEYS.masterEnabled,
            BD_NOTIFICATION_SETTING_KEYS.notifyRequester,
          ],
        },
      },
    })

    const map: Record<string, string> = {}
    for (const row of rows) {
      map[row.key] = row.value.trim().toLowerCase()
    }

    return {
      masterEnabled: map[BD_NOTIFICATION_SETTING_KEYS.masterEnabled] !== "false",
      notifyRequester: map[BD_NOTIFICATION_SETTING_KEYS.notifyRequester] === "true",
    }
  } catch (err) {
    console.warn("[BD Notification] Failed to read global settings, failing closed:", err)
    return {
      masterEnabled: false,
      notifyRequester: false,
    }
  }
}

/**
 * Resolves configured, active email recipients for a BD workflow record type and approval stage.
 * STRICT OPT-IN: Never queries User or SUPERADMIN accounts. Returns [] when unconfigured or on error.
 */
export async function getConfiguredBdStageEmails(
  recordType: BdCanonicalRecordType,
  stage: Exclude<BdNotificationStage, "ALL">,
): Promise<string[]> {
  try {
    const recipients = await prisma.bdNotificationRecipient.findMany({
      where: {
        isEnabled: true,
        recordType: { in: ["ALL", recordType] },
        stage: { in: ["ALL", stage] },
      },
      select: { email: true },
    })

    return Array.from(
      new Set(
        recipients
          .map((r) => r.email.trim().toLowerCase())
          .filter(Boolean),
      ),
    )
  } catch (err) {
    console.warn("[BD Notification] Failed to load configured recipients (Strict Opt-In: 0 sent):", err)
    return []
  }
}

/**
 * Backward-compatible Strict Opt-In recipient resolver for BD module callers (e.g., Car Requests).
 * Respects Master Switch and never falls back to User or SUPERADMIN accounts.
 */
export async function getEmailsByBdModule(
  moduleId: string,
  recordType?: BdCanonicalRecordType,
): Promise<string[]> {
  const settings = await getBdNotificationSettings()
  if (!settings.masterEnabled) return []

  const stage = resolveBdNotificationStage(moduleId)
  if (!stage) return []

  const effectiveRecordType: BdCanonicalRecordType =
    recordType || (stage === "CAR_ADMIN" ? "CAR_REQUEST" : "CLAIM")

  return getConfiguredBdStageEmails(effectiveRecordType, stage)
}

/**
 * Persists an email entry to BdNotificationOutbox and immediately attempts delivery via Resend.
 */
export async function queueBdEmailNotification(payload: BdOutboxPayload) {
  const normalizedTo = payload.to.trim().toLowerCase()
  let outboxId: string | null = null

  try {
    const outbox = await prisma.bdNotificationOutbox.create({
      data: {
        referenceNo: payload.referenceNo || null,
        recordType: payload.recordType,
        stage: payload.stage,
        to: normalizedTo,
        subject: payload.subject,
        html: payload.html,
        status: "PENDING",
      },
    })
    outboxId = outbox.id
  } catch (createErr) {
    console.error("[BD Outbox] Failed to create outbox entry:", createErr)
  }

  try {
    const res = await sendEmailNotification({
      to: normalizedTo,
      subject: payload.subject,
      html: payload.html,
    })

    if (res.success) {
      if (outboxId) {
        await prisma.bdNotificationOutbox
          .update({
            where: { id: outboxId },
            data: {
              status: "SENT",
              sentAt: new Date(),
              attempts: 1,
              error: null,
            },
          })
          .catch((e) => console.error("[BD Outbox] Failed to mark SENT:", e))
      }
      return { success: true as const, outboxId }
    }

    const errorMessage = res.error
      ? typeof res.error === "object"
        ? JSON.stringify(res.error)
        : String(res.error)
      : "Email delivery failed."

    if (outboxId) {
      await prisma.bdNotificationOutbox
        .update({
          where: { id: outboxId },
          data: {
            status: "FAILED",
            error: errorMessage,
            attempts: 1,
          },
        })
        .catch((e) => console.error("[BD Outbox] Failed to mark FAILED:", e))
    }

    return { success: false as const, error: errorMessage, outboxId }
  } catch (sendErr: unknown) {
    const errorMessage = sendErr instanceof Error ? sendErr.message : "Delivery exception."
    console.error(`[BD Outbox] Send failed for ${normalizedTo}:`, sendErr)

    if (outboxId) {
      await prisma.bdNotificationOutbox
        .update({
          where: { id: outboxId },
          data: {
            status: "FAILED",
            error: errorMessage,
            attempts: 1,
          },
        })
        .catch((e) => console.error("[BD Outbox] Failed to mark FAILED:", e))
    }

    return { success: false as const, error: errorMessage, outboxId }
  }
}

/**
 * Retries a failed email notification recorded in BdNotificationOutbox.
 */
export async function retryBdOutboxNotification(outboxId: string) {
  const item = await prisma.bdNotificationOutbox.findUnique({
    where: { id: outboxId },
  })

  if (!item) {
    return { success: false, error: "Outbox record not found." }
  }

  try {
    const res = await sendEmailNotification({
      to: item.to,
      subject: item.subject,
      html: item.html,
    })

    if (res.success) {
      await prisma.bdNotificationOutbox.update({
        where: { id: item.id },
        data: {
          status: "SENT",
          sentAt: new Date(),
          error: null,
          attempts: item.attempts + 1,
        },
      })
      return { success: true }
    }

    const errorMessage = res.error
      ? typeof res.error === "object"
        ? JSON.stringify(res.error)
        : String(res.error)
      : "Email provider rejected delivery."

    await prisma.bdNotificationOutbox.update({
      where: { id: item.id },
      data: {
        status: "FAILED",
        error: errorMessage,
        attempts: item.attempts + 1,
      },
    })

    return { success: false, error: errorMessage }
  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : "Failed to retry delivery."
    await prisma.bdNotificationOutbox.update({
      where: { id: item.id },
      data: {
        status: "FAILED",
        error: errorMessage,
        attempts: item.attempts + 1,
      },
    })
    return { success: false, error: errorMessage }
  }
}

/**
 * Dispatches BD Advance, Claim, Petty Cash, or Car Request workflow notifications strictly according
 * to configured BD Email Notification settings (Master Switch, Requester Toggle, and Opt-In Stage Recipients).
 */
export async function notifyBdApprovalStage(params: {
  targetModule?: string
  stage?: Exclude<BdNotificationStage, "ALL">
  recipientEmails?: string[]
  recordType: keyof typeof RECORD_TYPES
  referenceNo: string
  requesterName: string
  stageLabel: string
  amountRm: number
  summaryText: string
  actionNote?: string | null
}) {
  try {
    const settings = await getBdNotificationSettings()
    if (!settings.masterEnabled) {
      return
    }

    const record = RECORD_TYPES[params.recordType]
    const canonicalRecordType = record.canonicalType
    const resolvedStage = resolveBdNotificationStage(params.targetModule, params.stage)
    const emails = new Set<string>()
    let outboxStage = "REQUESTER"

    if (resolvedStage) {
      outboxStage = resolvedStage
      const configuredEmails = await getConfiguredBdStageEmails(canonicalRecordType, resolvedStage)
      configuredEmails.forEach((e) => emails.add(e))
    } else if (params.recipientEmails && params.recipientEmails.length > 0) {
      if (!settings.notifyRequester) {
        return
      }
      outboxStage = "REQUESTER"
      params.recipientEmails
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean)
        .forEach((e) => emails.add(e))
    }

    if (emails.size === 0) return

    const url = `${APP_BASE_URL}${record.path}`

    const safeRef = escapeHtml(params.referenceNo)
    const safeRequester = escapeHtml(params.requesterName)
    const safeStageLabel = escapeHtml(params.stageLabel)
    const safeSummary = escapeHtml(params.summaryText)
    const safeNote = params.actionNote ? escapeHtml(params.actionNote) : null

    const subject = `[BD ${params.recordType}] ${params.referenceNo} — ${params.stageLabel}`
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
        <div style="background: #0f172a; color: #ffffff; padding: 18px 22px;">
          <div style="font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; color: #2dd4bf; font-weight: 700;">
            Bubbles O2 &bull; Business Development System
          </div>
          <h2 style="margin: 6px 0 0 0; font-size: 18px;">${record.title}: ${safeRef}</h2>
        </div>
        <div style="padding: 20px 22px; color: #1e293b; font-size: 14px; line-height: 1.5;">
          <p style="margin-top: 0;"><strong>Status / Action Required:</strong> <span style="color: #0f766e;">${safeStageLabel}</span></p>
          <table style="width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 13px;">
            <tr><td style="padding: 6px 0; color: #64748b; width: 38%;">Requestor</td><td style="padding: 6px 0; font-weight: 700;">${safeRequester}</td></tr>
            <tr><td style="padding: 6px 0; color: #64748b;">Details</td><td style="padding: 6px 0;">${safeSummary}</td></tr>
            <tr><td style="padding: 6px 0; color: #64748b;">Total Amount</td><td style="padding: 6px 0; font-weight: 700; color: #0f172a;">RM ${params.amountRm.toLocaleString("en-MY", { minimumFractionDigits: 2 })}</td></tr>
          </table>
          ${safeNote ? `<div style="background: #f8fafc; border-left: 4px solid #0ea5e9; padding: 10px 12px; margin: 12px 0; font-size: 13px;"><strong>Remarks:</strong> ${safeNote}</div>` : ""}
          <p style="margin: 18px 0;">
            <a href="${url}" style="display: inline-block; background: #0d9488; color: #ffffff; text-decoration: none; padding: 10px 18px; border-radius: 8px; font-weight: 700; font-size: 13px;">Open in BubblesO2 AIO</a>
          </p>
          <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 18px 0;" />
          <p style="font-size: 11px; color: #94a3b8; margin: 0;">Automated notification from BubblesO2 AIO Business Development Module.</p>
        </div>
      </div>
    `

    await Promise.allSettled(
      Array.from(emails).map((to) =>
        queueBdEmailNotification({
          referenceNo: params.referenceNo,
          recordType: canonicalRecordType,
          stage: outboxStage,
          to,
          subject,
          html,
        }),
      ),
    )
  } catch (err) {
    console.warn("[BD Notification] Email dispatch failed:", err)
  }
}

/**
 * Dispatches PO Credit Check Rejected notifications strictly to configured BD recipients
 * (Record Type: CREDIT_CHECK or ALL, Stage: CREDIT_HOLD or ALL). Respects Master Switch
 * and logs every delivery attempt to BdNotificationOutbox. Never queries User or SUPERADMIN.
 */
export async function notifyBdCreditCheckRejected(params: {
  referenceNo: string
  poNumber: string
  customerName: string
  financeRemarks: string
}) {
  try {
    const settings = await getBdNotificationSettings()
    if (!settings.masterEnabled) return

    const emails = await getConfiguredBdStageEmails("CREDIT_CHECK", "CREDIT_HOLD")
    if (emails.length === 0) return

    const subject = `[CREDIT REJECTED] PO ${params.poNumber} - Credit Check Rejected`
    const html = generateCreditCheckRejectedEmail(
      "Team BD",
      escapeHtml(params.poNumber),
      escapeHtml(params.customerName),
      escapeHtml(params.financeRemarks),
    )

    await Promise.allSettled(
      emails.map((to) =>
        queueBdEmailNotification({
          referenceNo: params.referenceNo,
          recordType: "CREDIT_CHECK",
          stage: "CREDIT_HOLD",
          to,
          subject,
          html,
        }),
      ),
    )
  } catch (err) {
    console.warn("[BD Notification] Credit check rejection dispatch failed:", err)
  }
}

/**
 * Generates an English verification test email for the BD Email Notification Settings page.
 */
export function generateBdTestEmailHtml(recipientName: string, recipientEmail: string): string {
  const formattedTime = formatMalaysiaDateTime(new Date())
  const safeName = escapeHtml(recipientName)
  const safeEmail = escapeHtml(recipientEmail)

  return `
    <div style="font-family: Arial, sans-serif; padding: 24px; color: #1e293b; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; background-color: #ffffff;">
      <div style="background-color: #0f172a; padding: 20px 24px; border-radius: 8px 8px 0 0; color: white;">
        <span style="font-size: 11px; text-transform: uppercase; letter-spacing: 1.5px; color: #2dd4bf; font-weight: bold;">Bubbles O2 &bull; Business Development System</span>
        <h2 style="margin: 6px 0 0 0; font-size: 20px; color: #ffffff;">BD Email Notification Test</h2>
      </div>
      <div style="padding: 24px;">
        <p style="font-size: 14px; margin-top: 0;">Hello <strong>${safeName}</strong>,</p>
        <p style="font-size: 13px; color: #475569; line-height: 1.6;">
          This is a verification email from the <strong>Business Development Email Notifications</strong> settings panel. If you received this message, your Resend email delivery configuration is connected and working properly.
        </p>
        <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin: 20px 0; font-size: 13px;">
          <p style="margin: 0 0 8px 0;"><strong>Recipient:</strong> ${safeEmail}</p>
          <p style="margin: 0 0 8px 0;"><strong>Routing Mode:</strong> <span style="color: #0f766e; font-weight: bold;">Strict Opt-In (Configured Recipients Only)</span></p>
          <p style="margin: 0;"><strong>Timestamp (MYT):</strong> ${formattedTime}</p>
        </div>
        <p style="font-size: 13px; color: #64748b;">
          Only active recipients configured for matching BD Record Types and Approval Stages will receive automated workflow alerts.
        </p>
        <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 24px 0 16px 0;" />
        <p style="font-size: 11px; color: #94a3b8; text-align: center; margin: 0;">
          BubblesO2 All-in-One Operating System &bull; Automated Business Development Notification
        </p>
      </div>
    </div>
  `
}
