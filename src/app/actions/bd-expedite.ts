"use server"

import { revalidatePath } from "next/cache"
import { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import { canDecideBdExpedite, canRequestBdExpedite, hasBdRole } from "@/lib/business-development/access"
import { logBdActivity, nextBdReference } from "@/lib/business-development/activity-log"
import { getActiveMasterListImport, describeRowItems } from "@/lib/business-development/master-list-server"
import { notifySodNewExpedite } from "@/lib/business-development/expedite-notifications"
import { EXPEDITE_DECISIONS, expediteStatusLabel } from "@/lib/business-development/ops-shared"
import { toBdUpperOrNull } from "@/lib/business-development/text"
import { malaysiaDayKey } from "@/lib/dateTime"

const NOTE_MAX = 500

function refresh() {
  revalidatePath("/business-development/expedite")
  revalidatePath("/business-development")
}

/** BD lists one undelivered PO row for SOD to expedite. */
export async function createExpediteRequest(input: { rowId: string; urgencyNote?: string }) {
  const access = await getAccessInfo()
  if (!access || !canRequestBdExpedite(access)) return { success: false as const, error: "You do not have permission to request an expedite." }

  const active = await getActiveMasterListImport()
  if (!active) return { success: false as const, error: "No Master List has been imported yet." }
  const row = await prisma.bdMasterListRow.findFirst({ where: { id: input.rowId, importId: active.id } })
  if (!row) return { success: false as const, error: "This PO is no longer in the latest Master List. Please search again." }
  if (row.doNumber) return { success: false as const, error: "This PO already has a DO and is treated as delivered." }
  if (row.rowFlag === "CANCEL") return { success: false as const, error: "This PO is cancelled in the Master List." }

  const existing = await prisma.bdExpediteRequest.findFirst({
    where: { rowKey: row.rowKey, status: { not: "CANCELLED" } },
    select: { referenceNo: true },
  })
  if (existing) return { success: false as const, error: `This PO is already in the SOD Urgent List (${existing.referenceNo}).` }

  const urgencyNote = toBdUpperOrNull((input.urgencyNote || "").slice(0, NOTE_MAX))
  const year = Number(malaysiaDayKey(new Date()).slice(0, 4))

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const created = await prisma.$transaction(async (tx) => {
        const referenceNo = await nextBdReference(tx, "EXP", year)
        const request = await tx.bdExpediteRequest.create({
          data: {
            referenceNo,
            rowKey: row.rowKey,
            customerCode: row.customerCode,
            customerName: row.stationName ? `${row.customerName} (${row.stationName})` : row.customerName,
            poNumber: row.poNumber || row.soNumber || "N/A",
            poDate: row.poDate,
            poMonth: row.monthKey,
            soNumber: row.soNumber,
            itemSummary: describeRowItems(row) || null,
            urgencyNote,
            requestedById: access.userId,
            requestedByName: access.name || "Unknown User",
          },
        })
        await logBdActivity(
          access,
          {
            module: "EXPEDITE",
            action: "REQUEST_SUBMITTED",
            referenceId: request.id,
            referenceNo,
            newValue: "PENDING",
            details: `Added ${request.customerName} (PO ${request.poNumber}) to the SOD Urgent List${urgencyNote ? `: "${urgencyNote}"` : ""}`,
          },
          tx,
        )
        return request
      })
      await notifySodNewExpedite(created)
      refresh()
      return { success: true as const, referenceNo: created.referenceNo }
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002" && attempt < 2) continue
      console.error("[BD Expedite] Create failed:", e)
      return { success: false as const, error: "Could not create the expedite request. Please try again." }
    }
  }
  return { success: false as const, error: "Could not create the expedite request. Please try again." }
}

async function loadOwnPending(id: string) {
  const access = await getAccessInfo()
  if (!access || !canRequestBdExpedite(access)) return { error: "You do not have permission to change this request." } as const
  const request = await prisma.bdExpediteRequest.findUnique({ where: { id } })
  if (!request) return { error: "Request not found." } as const
  if (request.requestedById !== access.userId && !hasBdRole(access, "adminCheck")) {
    return { error: "Only the BD user who listed this PO can change it." } as const
  }
  if (request.status !== "PENDING") {
    return { error: "SOD has already answered this request, so it can no longer be edited or withdrawn." } as const
  }
  return { access, request } as const
}

/** BD edits the urgency note while SOD has not answered yet. */
export async function updateExpediteNote(input: { id: string; urgencyNote: string }) {
  const loaded = await loadOwnPending(input.id)
  if ("error" in loaded) return { success: false as const, error: loaded.error }
  const { access, request } = loaded
  const urgencyNote = toBdUpperOrNull(input.urgencyNote.slice(0, NOTE_MAX))
  if ((urgencyNote || null) === (request.urgencyNote || null)) return { success: true as const }

  await prisma.$transaction(async (tx) => {
    await tx.bdExpediteRequest.update({ where: { id: request.id }, data: { urgencyNote } })
    await logBdActivity(
      access,
      {
        module: "EXPEDITE",
        action: "NOTE_EDITED",
        referenceId: request.id,
        referenceNo: request.referenceNo,
        previousValue: request.urgencyNote,
        newValue: urgencyNote,
        details: `Edited urgency note for ${request.customerName} (PO ${request.poNumber})`,
      },
      tx,
    )
  })
  refresh()
  return { success: true as const }
}

/** BD withdraws a request SOD has not answered yet. */
export async function cancelExpediteRequest(input: { id: string }) {
  const loaded = await loadOwnPending(input.id)
  if ("error" in loaded) return { success: false as const, error: loaded.error }
  const { access, request } = loaded

  await prisma.$transaction(async (tx) => {
    const updated = await tx.bdExpediteRequest.updateMany({
      where: { id: request.id, status: "PENDING" },
      data: { status: "CANCELLED", cancelledAt: new Date() },
    })
    if (updated.count === 0) throw new Error("STATUS_CHANGED")
    await logBdActivity(
      access,
      {
        module: "EXPEDITE",
        action: "REQUEST_CANCELLED",
        referenceId: request.id,
        referenceNo: request.referenceNo,
        previousValue: "PENDING",
        newValue: "CANCELLED",
        details: `Withdrew ${request.customerName} (PO ${request.poNumber}) from the SOD Urgent List`,
      },
      tx,
    )
  }).catch((e) => {
    if (e instanceof Error && e.message === "STATUS_CHANGED") return
    throw e
  })
  refresh()
  return { success: true as const }
}

/** SOD sets one of the three official statuses. Any other value is refused. */
export async function decideExpediteRequest(input: { id: string; decision: string }) {
  const access = await getAccessInfo()
  if (!access || !canDecideBdExpedite(access)) return { success: false as const, error: "Only SOD can set the expedite status." }
  const decision = EXPEDITE_DECISIONS.find((d) => d.id === input.decision)
  if (!decision) return { success: false as const, error: "SOD can only pick one of the 3 official statuses." }

  const request = await prisma.bdExpediteRequest.findUnique({ where: { id: input.id } })
  if (!request) return { success: false as const, error: "Request not found." }
  if (request.status === "CANCELLED") return { success: false as const, error: "BD has withdrawn this request." }
  if (request.status === decision.id) return { success: true as const }

  await prisma.$transaction(async (tx) => {
    await tx.bdExpediteRequest.update({
      where: { id: request.id },
      data: {
        status: decision.id,
        decidedById: access.userId,
        decidedByName: access.name || "Unknown User",
        decidedAt: new Date(),
      },
    })
    await logBdActivity(
      access,
      {
        module: "EXPEDITE",
        action: "SOD_STATUS_UPDATED",
        referenceId: request.id,
        referenceNo: request.referenceNo,
        previousValue: request.status,
        newValue: decision.id,
        details: `Updated ${request.customerName} (PO ${request.poNumber}) → ${expediteStatusLabel(decision.id)}`,
      },
      tx,
    )
  })
  refresh()
  return { success: true as const }
}
