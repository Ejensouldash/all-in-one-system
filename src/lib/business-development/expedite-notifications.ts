import "server-only"

import { prisma } from "@/lib/prisma"
import { formatMalaysiaDateTime } from "@/lib/dateTime"
import { logBdSystemActivity } from "@/lib/business-development/activity-log"
import {
  getBdNotificationSettings,
  getConfiguredBdStageEmails,
  queueBdEmailNotification,
} from "@/lib/business-development/notifications"
import { EXPEDITE_LATE_HOURS } from "@/lib/business-development/ops-shared"
import { escapeHtml } from "@/lib/business-development/text"

// Emails go only to recipients configured in BD Email Notifications under Record Type "Expedite
// Delivery" (or All) and Stage "SOD Urgent Queue" (or All). With none configured, nothing is sent.

const APP_BASE_URL = (process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || "https://bubbleso2-aio.vercel.app").replace(/\/$/, "")

type ExpediteForEmail = {
  referenceNo: string
  customerName: string
  poNumber: string
  poMonth: string | null
  itemSummary: string | null
  urgencyNote: string | null
  requestedByName: string
  createdAt: Date
}

function expediteEmailHtml(r: ExpediteForEmail, heading: string, intro: string, accent: string) {
  const row = (label: string, value: string) =>
    `<tr><td style="padding:6px 12px 6px 0;color:#64748b;font-size:13px;white-space:nowrap">${label}</td><td style="padding:6px 0;font-size:13px;color:#0f172a;font-weight:600">${value}</td></tr>`
  return `<!DOCTYPE html><html><body style="margin:0;background:#f8fafc;font-family:Arial,Helvetica,sans-serif">
  <div style="max-width:560px;margin:24px auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden">
    <div style="background:${accent};padding:16px 20px;color:#ffffff">
      <div style="font-size:11px;letter-spacing:1px;font-weight:bold">BUBBLES O2 · EXPEDITE DELIVERY</div>
      <div style="font-size:18px;font-weight:bold;margin-top:4px">${heading}</div>
    </div>
    <div style="padding:20px">
      <p style="font-size:14px;color:#334155;margin:0 0 12px">${intro}</p>
      <table style="border-collapse:collapse">
        ${row("Reference", escapeHtml(r.referenceNo))}
        ${row("Customer", escapeHtml(r.customerName))}
        ${row("PO Number", escapeHtml(r.poNumber))}
        ${row("PO Month", escapeHtml(r.poMonth || "-"))}
        ${row("Items", escapeHtml(r.itemSummary || "-"))}
        ${row("Urgency Note", escapeHtml(r.urgencyNote || "-"))}
        ${row("Requested By", escapeHtml(r.requestedByName))}
        ${row("Submitted", escapeHtml(formatMalaysiaDateTime(r.createdAt)))}
      </table>
      <a href="${APP_BASE_URL}/business-development/expedite?view=sod" style="display:inline-block;margin-top:18px;background:#0f172a;color:#ffffff;text-decoration:none;padding:10px 16px;border-radius:8px;font-size:13px;font-weight:bold">Open SOD Urgent Queue</a>
    </div>
  </div></body></html>`
}

async function sendToSod(referenceNo: string, subject: string, html: string): Promise<number> {
  const settings = await getBdNotificationSettings()
  if (!settings.masterEnabled) return 0
  const emails = await getConfiguredBdStageEmails("EXPEDITE", "SOD_URGENT")
  await Promise.allSettled(
    emails.map((to) => queueBdEmailNotification({ referenceNo, recordType: "EXPEDITE", stage: "SOD_URGENT", to, subject, html })),
  )
  return emails.length
}

export async function notifySodNewExpedite(r: ExpediteForEmail) {
  try {
    await sendToSod(
      r.referenceNo,
      `[EXPEDITE] ${r.customerName} — PO ${r.poNumber}`,
      expediteEmailHtml(r, "New Expedite Request", "BD has asked SOD to expedite delivery of the PO below. Please pick one of the 3 official statuses.", "#0d9488"),
    )
  } catch (err) {
    console.warn("[BD Expedite] New request email failed:", err)
  }
}

/**
 * Sends the LATE ALERT for every request SOD has not answered 72 hours after submission. Each request
 * is alerted once. Runs from the reminders cron.
 */
export async function runBdExpediteLateAlerts(now: Date = new Date()) {
  const cutoff = new Date(now.getTime() - EXPEDITE_LATE_HOURS * 3600 * 1000)
  const late = await prisma.bdExpediteRequest.findMany({
    where: { status: "PENDING", lateAlertSentAt: null, createdAt: { lt: cutoff } },
    orderBy: { createdAt: "asc" },
    take: 50,
  })
  let alerted = 0
  for (const r of late) {
    // Claim the request first so two overlapping cron runs never alert twice.
    const claimed = await prisma.bdExpediteRequest.updateMany({
      where: { id: r.id, lateAlertSentAt: null, status: "PENDING" },
      data: { lateAlertSentAt: now },
    })
    if (claimed.count === 0) continue
    const sent = await sendToSod(
      r.referenceNo,
      `[LATE ALERT >3 DAYS] ${r.customerName} — PO ${r.poNumber}`,
      expediteEmailHtml(
        r,
        "LATE ALERT: No SOD response after 3 days",
        "This expedite request has been waiting for an SOD response for more than 72 hours. Please respond as soon as possible.",
        "#e11d48",
      ),
    ).catch(() => 0)
    await logBdSystemActivity({
      module: "EXPEDITE",
      action: "LATE_ALERT",
      referenceId: r.id,
      referenceNo: r.referenceNo,
      details: `${r.customerName} PO ${r.poNumber}: no SOD response after ${EXPEDITE_LATE_HOURS} hours. Alert sent to ${sent} recipient(s).`,
    })
    alerted++
  }
  return { late: late.length, alerted }
}
