import { NextRequest, NextResponse } from "next/server"
import { revalidatePath } from "next/cache"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import { malaysiaDayKey } from "@/lib/dateTime"
import { BD_MODULES, canAccessBdPettyCash } from "@/lib/business-development/access"
import { notifyBdApprovalStage } from "@/lib/business-development/notifications"
import {
  PETTY_CASH_CATEGORIES,
  PETTY_CASH_METHODS,
  parsePettyCashAmount,
  pettyCashCategoryLabel,
} from "@/lib/business-development/petty-cash"
import { lockPettyCash, nextPettyCashRequestNo } from "@/lib/business-development/petty-cash-server"
import { buildBdObjectKey, deleteBdFileFromR2, uploadBdFileToR2 } from "@/lib/business-development/r2-storage"
import { toBdUpper } from "@/lib/business-development/text"

export const runtime = "nodejs"

// The hosting platform refuses larger requests before they reach the app.
const MAX_RECEIPT_BYTES = 4 * 1024 * 1024

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status })

/** Submits a request, or resubmits one that was returned (with `id`; the receipt is then optional). */
export async function POST(request: NextRequest) {
  const access = await getAccessInfo()
  if (!access || !canAccessBdPettyCash(access)) return fail("You do not have access to petty cash.", 403)

  let uploadedKey: string | null = null
  try {
    const form = await request.formData()
    const text = (name: string) => String(form.get(name) ?? "").trim()

    const id = text("id") || null
    const category = PETTY_CASH_CATEGORIES.find((c) => c.id === text("category"))
    const method = PETTY_CASH_METHODS.find((m) => m.id === text("paymentMethod"))
    const amount = parsePettyCashAmount(form.get("amount"))
    const description = toBdUpper(text("description"))
    const day = text("expenseDate")
    const expenseDate = /^\d{4}-\d{2}-\d{2}$/.test(day) ? new Date(`${day}T00:00:00.000Z`) : null
    const entry = form.get("receipt")
    const receipt = entry instanceof File && entry.size > 0 ? entry : null

    if (!category) return fail("Choose an expense category.")
    if (!description) return fail("Enter the purpose or description.")
    if (!expenseDate || Number.isNaN(expenseDate.getTime())) return fail("Enter the date of the expense.")
    if (day > malaysiaDayKey(new Date())) return fail("The date of the expense cannot be in the future.")
    if (!amount) return fail("Enter an amount in RM, for example 50.00.")
    if (!method) return fail("Choose a payment method.")
    if (!receipt && !id) return fail("Attach the receipt.")
    if (receipt) {
      if (receipt.type !== "application/pdf" && !/^image\/(jpeg|png|webp|heic|heif)$/.test(receipt.type)) {
        return fail("The receipt must be a JPG, PNG or PDF file.", 415)
      }
      if (receipt.size > MAX_RECEIPT_BYTES) return fail("The receipt is larger than 4 MB.", 413)
    }

    const existing = id
      ? await prisma.bdPettyCashRequest.findUnique({
          where: { id },
          select: { requesterId: true, status: true, referenceNo: true, receiptR2Key: true },
        })
      : null
    if (id) {
      if (!existing) return fail("Petty cash request not found.", 404)
      if (existing.requesterId !== access.userId) return fail("Only the person who submitted it can edit it.", 403)
      if (existing.status !== "RETURNED_FOR_AMENDMENT") return fail("Only a returned request can be edited.", 409)
    }

    if (receipt) {
      uploadedKey = buildBdObjectKey("petty-cash", access.userId, receipt.name || "receipt.pdf")
      await uploadBdFileToR2(uploadedKey, Buffer.from(await receipt.arrayBuffer()), receipt.type)
    }

    const actorName = access.name || "Staff"
    const fields = {
      category: category.id,
      description,
      expenseDate,
      amount,
      paymentMethod: method.id,
      status: "PENDING_HOD" as const,
      submittedAt: new Date(),
    }
    const receiptFields =
      receipt && uploadedKey
        ? {
            receiptFileName: receipt.name || "receipt.pdf",
            receiptR2Key: uploadedKey,
            receiptMimeType: receipt.type,
            receiptFileSize: receipt.size,
          }
        : null

    const referenceNo = await prisma.$transaction(async (tx) => {
      if (id && existing) {
        const { count } = await tx.bdPettyCashRequest.updateMany({
          where: { id, status: "RETURNED_FOR_AMENDMENT" },
          data: {
            ...fields,
            ...receiptFields,
            decisionNote: null,
            // The figures may have changed, so the earlier approval does not carry over.
            hodApproverId: null,
            hodApproverName: null,
            hodApprovedAt: null,
          },
        })
        if (count === 0) return null
        await tx.bdPettyCashLog.create({
          data: { requestId: id, action: "RESUBMIT", actorId: access.userId, actorName },
        })
        return existing.referenceNo
      }

      if (!receiptFields) return null
      await lockPettyCash(tx)
      const created = await tx.bdPettyCashRequest.create({
        data: {
          ...fields,
          ...receiptFields,
          referenceNo: await nextPettyCashRequestNo(tx),
          requesterId: access.userId,
          requesterName: toBdUpper(access.name) || "BD STAFF",
          department: toBdUpper(access.unitName) || "BUSINESS DEVELOPMENT & SALES",
          logs: { create: { action: "SUBMIT", actorId: access.userId, actorName } },
        },
        select: { referenceNo: true },
      })
      return created.referenceNo
    })

    if (!referenceNo) {
      if (uploadedKey) await deleteBdFileFromR2(uploadedKey).catch(() => {})
      return fail("This request was already resubmitted. Refresh to see its current status.", 409)
    }
    uploadedKey = null // saved: the file now belongs to the record
    if (receiptFields && existing) await deleteBdFileFromR2(existing.receiptR2Key).catch(() => {})

    await notifyBdApprovalStage({
      targetModule: BD_MODULES.approverHod,
      recordType: "PETTY CASH",
      referenceNo,
      requesterName: actorName,
      stageLabel: "Waiting for HOD approval",
      amountRm: amount,
      summaryText: `${pettyCashCategoryLabel(category.id)} - ${description}`,
    })

    revalidatePath("/business-development/petty-cash")
    revalidatePath("/business-development")
    return NextResponse.json({ success: true, referenceNo })
  } catch (error) {
    if (uploadedKey) await deleteBdFileFromR2(uploadedKey).catch(() => {})
    console.error("[BD Petty Cash Submit] Error:", error)
    return fail("The request could not be submitted. Please try again.", 500)
  }
}
