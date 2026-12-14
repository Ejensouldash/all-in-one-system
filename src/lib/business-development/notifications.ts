import "server-only"

import { prisma } from "@/lib/prisma"
import { sendEmailNotification } from "@/lib/email"
import { escapeHtml } from "@/lib/business-development/text"

const APP_BASE_URL = (
  process.env.NEXT_PUBLIC_APP_URL ||
  process.env.APP_URL ||
  "https://bubbleso2-aio.vercel.app"
).replace(/\/$/, "")

export async function getEmailsByBdModule(moduleId: string): Promise<string[]> {
  const users = await prisma.user.findMany({
    where: {
      OR: [{ modules: { has: moduleId } }, { role: "SUPERADMIN" }],
    },
    select: { email: true },
  })
  return Array.from(new Set(users.map((u) => u.email).filter(Boolean)))
}

const RECORD_TYPES = {
  ADVANCE: { title: "Advance Request", path: "/business-development/advances" },
  CLAIM: { title: "Staff Claim / TEV", path: "/business-development/claims" },
  "PETTY CASH": { title: "Petty Cash Reimbursement", path: "/business-development/petty-cash" },
} as const

export async function notifyBdApprovalStage(params: {
  targetModule?: string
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
    const emails = new Set<string>(params.recipientEmails || [])
    if (params.targetModule) {
      const moduleEmails = await getEmailsByBdModule(params.targetModule)
      moduleEmails.forEach((e) => emails.add(e))
    }

    if (emails.size === 0) return

    const record = RECORD_TYPES[params.recordType]
    const url = `${APP_BASE_URL}${record.path}`

    const subject = `[BD ${params.recordType}] ${params.referenceNo} — ${params.stageLabel}`
    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
        <div style="background: #0f172a; color: #ffffff; padding: 18px 22px;">
          <div style="font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase; color: #2dd4bf; font-weight: 700;">
            Bubbles O2 • Business Development System
          </div>
          <h2 style="margin: 6px 0 0 0; font-size: 18px;">${record.title}: ${params.referenceNo}</h2>
        </div>
        <div style="padding: 20px 22px; color: #1e293b; font-size: 14px; line-height: 1.5;">
          <p style="margin-top: 0;"><strong>Status / Action Required:</strong> <span style="color: #0f766e;">${params.stageLabel}</span></p>
          <table style="width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 13px;">
            <tr><td style="padding: 6px 0; color: #64748b; width: 38%;">Requestor</td><td style="padding: 6px 0; font-weight: 700;">${escapeHtml(params.requesterName)}</td></tr>
            <tr><td style="padding: 6px 0; color: #64748b;">Details</td><td style="padding: 6px 0;">${escapeHtml(params.summaryText)}</td></tr>
            <tr><td style="padding: 6px 0; color: #64748b;">Total Amount</td><td style="padding: 6px 0; font-weight: 700; color: #0f172a;">RM ${params.amountRm.toLocaleString("en-MY", { minimumFractionDigits: 2 })}</td></tr>
          </table>
          ${params.actionNote ? `<div style="background: #f8fafc; border-left: 4px solid #0ea5e9; padding: 10px 12px; margin: 12px 0; font-size: 13px;"><strong>Remarks:</strong> ${escapeHtml(params.actionNote)}</div>` : ""}
          <p style="margin: 18px 0;">
            <a href="${url}" style="display: inline-block; background: #0d9488; color: #ffffff; text-decoration: none; padding: 10px 18px; border-radius: 8px; font-weight: 700; font-size: 13px;">Open in BubblesO2 AIO</a>
          </p>
          <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 18px 0;" />
          <p style="font-size: 11px; color: #94a3b8; margin: 0;">Automated notification from BubblesO2 AIO Business Development Module.</p>
        </div>
      </div>
    `

    await Promise.allSettled(
      Array.from(emails).map((to) => sendEmailNotification({ to, subject, html })),
    )
  } catch (err) {
    console.warn("[BD Notification] Email dispatch failed:", err)
  }
}
