"use server"

import { revalidatePath } from "next/cache"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import { BD_MODULES, hasBdRole } from "@/lib/business-development/access"
import { notifyBdApprovalStage } from "@/lib/business-development/notifications"
import { parsePettyCashAmount, pettyCashCategoryLabel, roundSen } from "@/lib/business-development/petty-cash"
import {
  getPettyCashBalance,
  lockPettyCash,
  nextPettyCashMovementNo,
} from "@/lib/business-development/petty-cash-server"
import { toBdUpper, toBdUpperOrNull } from "@/lib/business-development/text"

type ActionResult = { success: true } | { success: false; error: string }

class PettyCashError extends Error {}

const ALREADY_HANDLED = "This request was already updated. Refresh to see its current status."

function failure(error: unknown): ActionResult {
  if (error instanceof PettyCashError) return { success: false, error: error.message }
  console.error("[BD Petty Cash]", error)
  return { success: false, error: "The change could not be saved. Please try again." }
}

function refreshPages() {
  revalidatePath("/business-development/petty-cash")
  revalidatePath("/business-development")
}

/** HOD approves, Finance pays. Either may return or reject while the request is waiting for them. */
export async function actOnPettyCash(input: {
  requestId: string
  action: "APPROVE" | "REJECT" | "RETURN_FOR_AMENDMENT"
  remarks?: string
}): Promise<ActionResult> {
  const access = await getAccessInfo()
  if (!access) return { success: false, error: "Please sign in again." }

  const request = await prisma.bdPettyCashRequest.findUnique({
    where: { id: input.requestId },
    include: { requester: { select: { email: true } } },
  })
  if (!request) return { success: false, error: "Petty cash request not found." }

  const waitsForHod = request.status === "PENDING_HOD"
  if (!waitsForHod && request.status !== "PENDING_FINANCE") return { success: false, error: ALREADY_HANDLED }
  if (!hasBdRole(access, waitsForHod ? "approverHod" : "approverFinance")) {
    return { success: false, error: `This request is waiting for ${waitsForHod ? "HOD" : "Finance"}.` }
  }

  const note = toBdUpperOrNull(input.remarks)
  if (input.action !== "APPROVE" && !note) return { success: false, error: "Please give a reason." }

  const actorName = access.name || "Reviewer"
  const now = new Date()
  const isPayment = input.action === "APPROVE" && !waitsForHod

  try {
    await prisma.$transaction(async (tx) => {
      if (isPayment) await lockPettyCash(tx)

      // The status is part of the condition: of two people acting together, the second one changes nothing.
      const { count } = await tx.bdPettyCashRequest.updateMany({
        where: { id: request.id, status: request.status },
        data:
          input.action === "REJECT"
            ? { status: "REJECTED", decisionNote: note }
            : input.action === "RETURN_FOR_AMENDMENT"
              ? { status: "RETURNED_FOR_AMENDMENT", decisionNote: note }
              : waitsForHod
                ? {
                    status: "PENDING_FINANCE",
                    hodApproverId: access.userId,
                    hodApproverName: actorName,
                    hodApprovedAt: now,
                  }
                : { status: "PAID", paidById: access.userId, paidByName: actorName, paidAt: now },
      })
      if (count === 0) throw new PettyCashError(ALREADY_HANDLED)

      if (isPayment) {
        const amount = Number(request.amount)
        if (request.paymentMethod === "PETTY_CASH") {
          const balance = await getPettyCashBalance(tx)
          if (balance < amount) {
            throw new PettyCashError(
              `Not enough petty cash: RM ${balance.toFixed(2)} in the box, RM ${amount.toFixed(2)} needed. Top up first.`,
            )
          }
        }
        await tx.bdPettyCashTransaction.create({
          data: {
            referenceNo: request.referenceNo,
            type: "PAYMENT",
            method: request.paymentMethod,
            amount: request.amount.negated(),
            description: request.description,
            requestId: request.id,
            actorId: access.userId,
            actorName,
          },
        })
      }

      await tx.bdPettyCashLog.create({
        data: {
          requestId: request.id,
          action: isPayment ? "PAY" : input.action,
          actorId: access.userId,
          actorName,
          remarks: note,
        },
      })
    })
  } catch (error) {
    return failure(error)
  }

  const toFinance = input.action === "APPROVE" && waitsForHod
  await notifyBdApprovalStage({
    ...(toFinance
      ? { targetModule: BD_MODULES.approverFinance }
      : { recipientEmails: request.requester.email ? [request.requester.email] : [] }),
    recordType: "PETTY CASH",
    referenceNo: request.referenceNo,
    requesterName: request.requesterName,
    stageLabel: toFinance
      ? "Approved by HOD, waiting for payment"
      : isPayment
        ? "Paid"
        : input.action === "REJECT"
          ? "Rejected"
          : "Returned to edit",
    amountRm: Number(request.amount),
    summaryText: `${pettyCashCategoryLabel(request.category)} - ${request.description}`,
    actionNote: note,
  })

  refreshPages()
  return { success: true }
}

/** Finance puts money in the box. */
export async function topUpPettyCash(input: { amount: string; note?: string }): Promise<ActionResult> {
  const access = await getAccessInfo()
  if (!hasBdRole(access, "approverFinance")) return { success: false, error: "Only Finance can top up petty cash." }

  const amount = parsePettyCashAmount(input.amount)
  if (!amount) return { success: false, error: "Enter an amount in RM, for example 1000.00." }

  try {
    await prisma.$transaction(async (tx) => {
      await lockPettyCash(tx)
      await tx.bdPettyCashTransaction.create({
        data: {
          referenceNo: await nextPettyCashMovementNo(tx),
          type: "TOP_UP",
          amount,
          description: toBdUpper(input.note) || "PETTY CASH TOP-UP",
          actorId: access!.userId,
          actorName: access!.name || "Finance",
        },
      })
    })
  } catch (error) {
    return failure(error)
  }
  refreshPages()
  return { success: true }
}

/** Finance counted the cash and it does not match: the difference is recorded, nothing is edited or deleted. */
export async function correctPettyCash(input: { countedCash: string; reason: string }): Promise<ActionResult> {
  const access = await getAccessInfo()
  if (!hasBdRole(access, "approverFinance")) return { success: false, error: "Only Finance can correct the balance." }

  const reason = toBdUpper(input.reason)
  if (!reason) return { success: false, error: "Please give a reason for the correction." }
  const isEmpty = /^0+(\.0{1,2})?$/.test(input.countedCash.trim())
  const counted = isEmpty ? 0 : parsePettyCashAmount(input.countedCash)
  if (counted === null) return { success: false, error: "Enter the cash counted in RM, for example 480.00." }

  try {
    await prisma.$transaction(async (tx) => {
      await lockPettyCash(tx)
      const difference = roundSen(counted - (await getPettyCashBalance(tx)))
      if (difference === 0) throw new PettyCashError("The balance already matches the cash counted.")
      await tx.bdPettyCashTransaction.create({
        data: {
          referenceNo: await nextPettyCashMovementNo(tx),
          type: "ADJUSTMENT",
          amount: difference,
          description: reason,
          actorId: access!.userId,
          actorName: access!.name || "Finance",
        },
      })
    })
  } catch (error) {
    return failure(error)
  }
  refreshPages()
  return { success: true }
}
