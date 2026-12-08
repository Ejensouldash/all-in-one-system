"use server"

import { revalidatePath } from "next/cache"
import { prisma } from "@/lib/prisma"
import type { BdDocumentCategory, BdOrderStatus, BdQuotationStatus } from "@prisma/client"
import { getAccessInfo } from "@/lib/access"
import {
  BD_MODULES,
  canAccessBdAdvances,
  canAccessBdClaims,
  canAccessBdCustomers,
  canAccessBdQuotations,
  canManageBdOrderTracking,
  hasBdRole,
} from "@/lib/business-development/access"
import {
  computeClaimReconciliation,
  normalizeBdSku,
} from "@/lib/business-development/constants"
import { recalculateBdOrderTracking } from "@/lib/business-development/filing-linker"
import { notifyBdApprovalStage } from "@/lib/business-development/notifications"
import { buildBdObjectKey, uploadBdFileToR2 } from "@/lib/business-development/r2-storage"
import {
  renderBdAdvancePdfById,
  renderBdClaimPdfById,
  renderBdQuotationPdfById,
} from "@/lib/business-development/pdf-generator"

function parseDateOrNull(value?: string | null): Date | null {
  if (!value || !value.trim()) return null
  const d = new Date(`${value.slice(0, 10)}T00:00:00.000Z`)
  return Number.isNaN(d.getTime()) ? null : d
}

// =========================================================================
// 1. CUSTOMER ONBOARDING & MASTER FOLDER ACTIONS
// =========================================================================

export async function updateCustomerRegistrationTracking(input: {
  registrationId: string
  assignedPicId?: string | null
  assignedPicName?: string | null
  onboardingStatus?: string
  documentStatus?: string
  bdRemarks?: string | null
}) {
  const access = await getAccessInfo()
  if (!canAccessBdCustomers(access)) {
    return { success: false, error: "You do not have permission to update customer registrations." }
  }

  let resolvedPicName = input.assignedPicName?.trim() || null
  if (input.assignedPicId) {
    const picUser = await prisma.user.findUnique({
      where: { id: input.assignedPicId },
      select: { name: true },
    })
    if (picUser) resolvedPicName = picUser.name
  }

  await prisma.customerRegistration.update({
    where: { id: input.registrationId },
    data: {
      assignedPicId: input.assignedPicId === "" ? null : input.assignedPicId,
      assignedPicName: resolvedPicName,
      ...(input.onboardingStatus ? { onboardingStatus: input.onboardingStatus } : {}),
      ...(input.documentStatus ? { documentStatus: input.documentStatus } : {}),
      ...(input.bdRemarks !== undefined ? { bdRemarks: input.bdRemarks } : {}),
    },
  })

  revalidatePath("/business-development/customers")
  revalidatePath("/business-development")
  return { success: true }
}

export async function assignBdDocumentMetadata(input: {
  documentId: string
  customerId?: string | null
  category?: BdDocumentCategory
  title?: string
  documentNumber?: string | null
  paymentTerms?: string | null
  remarks?: string | null
}) {
  const access = await getAccessInfo()
  if (!canAccessBdCustomers(access) && !canManageBdOrderTracking(access)) {
    return { success: false, error: "You do not have permission to update customer documents." }
  }

  await prisma.bdCustomerDocument.update({
    where: { id: input.documentId },
    data: {
      ...(input.customerId !== undefined ? { customerId: input.customerId || null } : {}),
      ...(input.category ? { category: input.category } : {}),
      ...(input.title ? { title: input.title.trim() } : {}),
      ...(input.documentNumber !== undefined ? { documentNumber: input.documentNumber?.trim() || null } : {}),
      ...(input.paymentTerms !== undefined ? { paymentTerms: input.paymentTerms?.trim() || null } : {}),
      ...(input.remarks !== undefined ? { remarks: input.remarks?.trim() || null } : {}),
    },
  })

  revalidatePath("/business-development/customers")
  revalidatePath("/business-development/tracking")
  return { success: true }
}

export async function deleteBdCustomerDocument(documentId: string) {
  const access = await getAccessInfo()
  if (!canManageBdOrderTracking(access) && !hasBdRole(access, "customersFiling")) {
    return { success: false, error: "You do not have permission to delete documents." }
  }

  await prisma.bdCustomerDocument.delete({ where: { id: documentId } })
  revalidatePath("/business-development/customers")
  revalidatePath("/business-development/tracking")
  return { success: true }
}

// =========================================================================
// 2. HISTORICAL PO & LINKED UBS SO / DO TRACKING ACTIONS
// =========================================================================

export async function createManualBdOrderTracking(input: {
  customerId?: string | null
  customerName: string
  poNumber: string
  poDate?: string | null
  paymentTerms?: string | null
  soNumber?: string | null
  soDate?: string | null
  status?: BdOrderStatus
  bdRemarks?: string | null
  lines: Array<{ sku: string; description: string; uom?: string; qtyOrdered: number; unitPrice?: number }>
}) {
  const access = await getAccessInfo()
  if (!access || !canManageBdOrderTracking(access)) {
    return { success: false, error: "You do not have permission to create PO Tracking records." }
  }

  const poNumber = input.poNumber.trim()
  if (!poNumber) return { success: false, error: "PO Number is required." }

  let customerName = input.customerName.trim()
  if (input.customerId) {
    const cust = await prisma.customer.findUnique({
      where: { id: input.customerId },
      select: { legalName: true },
    })
    if (cust) customerName = cust.legalName
  }
  if (!customerName) return { success: false, error: "Customer name is required." }

  const validLines = (input.lines || [])
    .filter((l) => (l.description || l.sku) && Number(l.qtyOrdered) > 0)
    .map((l) => {
      const qty = Math.max(0, Number(l.qtyOrdered) || 0)
      return {
        sku: normalizeBdSku(l.sku, l.description),
        description: (l.description || l.sku).trim(),
        uom: l.uom || "CTN",
        qtyOrdered: qty,
        qtyDelivered: 0,
        qtyBalance: qty,
        unitPrice: l.unitPrice ? Number(l.unitPrice) : null,
      }
    })

  const order = await prisma.bdOrderTracking.create({
    data: {
      customerId: input.customerId || null,
      customerName,
      poNumber,
      poDate: parseDateOrNull(input.poDate),
      paymentTerms: input.paymentTerms?.trim() || null,
      status: input.status || "PENDING",
      isHistorical: true,
      bdRemarks: input.bdRemarks?.trim() || null,
      createdById: access.userId,
      lines: validLines.length ? { create: validLines } : undefined,
      salesOrders: input.soNumber?.trim()
        ? {
            create: {
              soNumber: input.soNumber.trim(),
              soDate: parseDateOrNull(input.soDate),
            },
          }
        : undefined,
    },
  })

  revalidatePath("/business-development/tracking")
  revalidatePath("/business-development")
  return { success: true, id: order.id }
}

export async function updateBdOrderTrackingStatus(input: {
  orderId: string
  status?: BdOrderStatus
  bdRemarks?: string | null
  logisticsRemarks?: string | null
  lineUpdates?: Array<{ lineId: string; qtyDelivered: number }>
}) {
  const access = await getAccessInfo()
  if (!access) return { success: false, error: "Unauthorized" }

  const canManageStatus = canManageBdOrderTracking(access)
  const updateData: Record<string, unknown> = {}
  if (input.bdRemarks !== undefined) updateData.bdRemarks = input.bdRemarks?.trim() || null
  if (canManageStatus && input.logisticsRemarks !== undefined) {
    updateData.logisticsRemarks = input.logisticsRemarks?.trim() || null
  }
  if (canManageStatus && input.status) {
    updateData.status = input.status
  }

  if (canManageStatus && input.lineUpdates?.length) {
    for (const lu of input.lineUpdates) {
      const existing = await prisma.bdOrderTrackingLine.findUnique({ where: { id: lu.lineId } })
      if (!existing) continue
      const qtyDelivered = Math.max(0, Number(lu.qtyDelivered) || 0)
      const qtyBalance = Math.max(0, Number((existing.qtyOrdered - qtyDelivered).toFixed(3)))
      await prisma.bdOrderTrackingLine.update({
        where: { id: lu.lineId },
        data: { qtyDelivered, qtyBalance },
      })
    }
  }

  if (Object.keys(updateData).length > 0) {
    await prisma.bdOrderTracking.update({
      where: { id: input.orderId },
      data: updateData,
    })
  }

  revalidatePath("/business-development/tracking")
  revalidatePath("/business-development")
  return { success: true }
}

export async function addManualDeliveryToOrder(input: {
  orderId: string
  doNumber: string
  doDate?: string | null
  linkedSoId?: string | null
  remarks?: string | null
  items: Array<{ sku: string; description: string; qtyDelivered: number; uom?: string }>
}) {
  const access = await getAccessInfo()
  if (!access || !canManageBdOrderTracking(access)) {
    return { success: false, error: "You do not have permission to log Delivery Orders." }
  }

  const doNumber = input.doNumber.trim()
  if (!doNumber) return { success: false, error: "DO Number is required." }

  const normalizedItems = input.items
    .filter((i) => Number(i.qtyDelivered) > 0)
    .map((i) => ({
      sku: normalizeBdSku(i.sku, i.description),
      description: i.description || i.sku,
      uom: i.uom || "CTN",
      qtyDelivered: Math.max(0, Number(i.qtyDelivered) || 0),
    }))

  const totalQty = normalizedItems.reduce((sum, i) => sum + i.qtyDelivered, 0)

  await prisma.bdLinkedDeliveryOrder.create({
    data: {
      orderId: input.orderId,
      linkedSoId: input.linkedSoId || null,
      doNumber,
      doDate: parseDateOrNull(input.doDate),
      itemsJson: normalizedItems as unknown as object,
      totalQty,
      remarks: input.remarks?.trim() || null,
    },
  })

  await recalculateBdOrderTracking(input.orderId)
  revalidatePath("/business-development/tracking")
  revalidatePath("/business-development")
  return { success: true }
}

export async function syncSalesIntakeToBdTracking(salesIntakeId: string) {
  const access = await getAccessInfo()
  if (!access || !canManageBdOrderTracking(access)) {
    return { success: false, error: "Unauthorized" }
  }

  const intake = await prisma.salesDocumentIntake.findUnique({
    where: { id: salesIntakeId },
    include: { matchedCustomer: true, salesOrder: { include: { items: true } } },
  })
  if (!intake) return { success: false, error: "Sales Ordering intake record not found." }

  const raw = (intake.extractedData && typeof intake.extractedData === "object"
    ? intake.extractedData
    : {}) as Record<string, unknown>
  const poNumber =
    intake.salesOrder?.poNumber ||
    String(raw.poNumber || raw.documentNumber || intake.fileName.replace(/\.pdf$/i, "")).trim()
  const customerName =
    intake.matchedCustomer?.legalName || String(raw.customerName || "Customer PO").trim()

  const existing = await prisma.bdOrderTracking.findFirst({
    where: { OR: [{ salesIntakeId: intake.id }, { poNumber: { equals: poNumber, mode: "insensitive" } }] },
  })
  if (existing) {
    return { success: true, id: existing.id, alreadySynced: true }
  }

  const rawLines = Array.isArray(raw.lines) ? (raw.lines as Array<Record<string, unknown>>) : []
  const lines =
    intake.salesOrder?.items.length
      ? intake.salesOrder.items
          .filter((i) => !i.isServiceCharge)
          .map((i) => ({
            sku: normalizeBdSku(i.sku || i.itemCodeSnapshot, i.descriptionSnapshot),
            description: i.descriptionSnapshot,
            uom: i.uom || "CTN",
            qtyOrdered: Number(i.qtyOrdered),
            qtyDelivered: Number(i.qtyDelivered),
            qtyBalance: Math.max(0, Number(i.qtyOrdered) - Number(i.qtyDelivered)),
            unitPrice: Number(i.unitPrice),
          }))
      : rawLines.map((l) => {
          const qty = Math.max(0, Number(l.quantity) || 0)
          return {
            sku: normalizeBdSku(String(l.sku || l.itemCode || ""), String(l.description || "")),
            description: String(l.description || l.sku || "Item"),
            uom: String(l.uom || "CTN"),
            qtyOrdered: qty,
            qtyDelivered: 0,
            qtyBalance: qty,
            unitPrice: Number(l.unitPrice) || null,
          }
        })

  const created = await prisma.bdOrderTracking.create({
    data: {
      customerId: intake.matchedCustomerId || intake.salesOrder?.customerId || null,
      customerName,
      poNumber,
      poDate: intake.salesOrder?.orderDate || parseDateOrNull(String(raw.documentDate || "")),
      salesIntakeId: intake.id,
      paymentTerms: intake.salesOrder?.paymentTermsSnapshot || String(raw.paymentTermsRaw || "") || null,
      status: "PENDING",
      isHistorical: false,
      createdById: access.userId,
      lines: lines.length ? { create: lines } : undefined,
      salesOrders: intake.salesOrder?.sageSalesOrderNo
        ? {
            create: {
              soNumber: intake.salesOrder.sageSalesOrderNo,
              soDate: intake.salesOrder.orderDate,
              totalAmount: Number(intake.salesOrder.grandTotal),
            },
          }
        : undefined,
    },
  })

  revalidatePath("/business-development/tracking")
  revalidatePath("/business-development")
  return { success: true, id: created.id }
}

// =========================================================================
// 3. ADVANCE REQUEST WORKFLOW (HOD -> CONDITIONAL COO -> FINANCE)
// =========================================================================

async function generateAdvanceRefNo(): Promise<string> {
  const year = new Date().getFullYear()
  const prefix = `ADV-${year}-`
  const count = await prisma.bdAdvanceRequest.count({
    where: { referenceNo: { startsWith: prefix } },
  })
  for (let i = 1; i <= 20; i++) {
    const candidate = `${prefix}${String(count + i).padStart(4, "0")}`
    const exists = await prisma.bdAdvanceRequest.findUnique({ where: { referenceNo: candidate } })
    if (!exists) return candidate
  }
  return `${prefix}${Date.now().toString().slice(-4)}`
}

export async function createOrResubmitBdAdvance(input: {
  id?: string
  companyEntity?: string
  submissionMode: "INDIVIDUAL" | "TEAM_EVENT"
  staffNo?: string
  icNo?: string
  phone?: string
  position?: string
  division?: string
  department?: string
  deptCode?: string
  eventName?: string
  destination: string
  activityDateFrom: string
  activityDateTo: string
  personLabel?: string
  accommodationAmount?: number
  mealAllowanceTotal?: number
  tollParkingAmount?: number
  petrolDieselAmount?: number
  sampleAllocationAmount?: number
  otherAmount?: number
  remarks?: string
  customerId?: string | null
  participants?: Array<{
    staffName: string
    dailyRate: number
    daysCount: number
    remarks?: string
  }>
}) {
  const access = await getAccessInfo()
  if (!access || !canAccessBdAdvances(access)) {
    return { success: false, error: "You do not have permission to submit Advance Requests." }
  }

  const dateFrom = parseDateOrNull(input.activityDateFrom)
  const dateTo = parseDateOrNull(input.activityDateTo) || dateFrom
  if (!dateFrom || !dateTo) return { success: false, error: "Invalid activity dates." }
  if (!input.destination?.trim()) return { success: false, error: "Destination / venue is required." }

  const participants =
    input.submissionMode === "TEAM_EVENT" && input.participants?.length
      ? input.participants
          .filter((p) => p.staffName.trim())
          .map((p, idx) => {
            const rate = Math.max(0, Number(p.dailyRate) || 0)
            const days = Math.max(0, Number(p.daysCount) || 0)
            return {
              staffName: p.staffName.trim(),
              dailyRate: rate,
              daysCount: days,
              amount: Number((rate * days).toFixed(2)),
              remarks: p.remarks?.trim() || null,
              sortOrder: idx,
            }
          })
      : []

  const mealAllowanceTotal =
    participants.length > 0
      ? Number(participants.reduce((s, p) => s + p.amount, 0).toFixed(2))
      : Math.max(0, Number(input.mealAllowanceTotal) || 0)

  const accommodationAmount = Math.max(0, Number(input.accommodationAmount) || 0)
  const tollParkingAmount = Math.max(0, Number(input.tollParkingAmount) || 0)
  const petrolDieselAmount = Math.max(0, Number(input.petrolDieselAmount) || 0)
  const sampleAllocationAmount = Math.max(0, Number(input.sampleAllocationAmount) || 0)
  const otherAmount = Math.max(0, Number(input.otherAmount) || 0)
  const totalAmount = Number(
    (
      accommodationAmount +
      mealAllowanceTotal +
      tollParkingAmount +
      petrolDieselAmount +
      sampleAllocationAmount +
      otherAmount
    ).toFixed(2),
  )

  if (totalAmount <= 0) {
    return { success: false, error: "Total advance request amount must be greater than RM 0.00." }
  }

  const requiresCooApproval = sampleAllocationAmount > 0

  let recordId = input.id
  let referenceNo = ""

  if (recordId) {
    const existing = await prisma.bdAdvanceRequest.findUnique({ where: { id: recordId } })
    if (!existing) return { success: false, error: "Advance request not found." }
    if (existing.requesterId !== access.userId && !access.isSuperAdmin) {
      return { success: false, error: "Only the original requestor can amend this request." }
    }
    referenceNo = existing.referenceNo
    await prisma.$transaction([
      prisma.bdAdvanceParticipant.deleteMany({ where: { advanceId: recordId } }),
      prisma.bdAdvanceRequest.update({
        where: { id: recordId },
        data: {
          companyEntity: input.companyEntity || "BOMSB",
          submissionMode: input.submissionMode,
          staffNo: input.staffNo?.trim() || null,
          icNo: input.icNo?.trim() || null,
          phone: input.phone?.trim() || null,
          position: input.position?.trim() || null,
          division: input.division?.trim() || "BUSINESS DEVELOPMENT",
          department: input.department?.trim() || "BUSINESS DEVELOPMENT",
          deptCode: input.deptCode?.trim() || "BUSINESS DEVELOPMENT",
          eventName: input.eventName?.trim() || null,
          destination: input.destination.trim(),
          activityDateFrom: dateFrom,
          activityDateTo: dateTo,
          personLabel:
            input.personLabel?.trim() ||
            (input.submissionMode === "TEAM_EVENT" ? `ALL BD TEAM (${participants.length} Staff)` : access.name || "Staff"),
          accommodationAmount,
          mealAllowanceTotal,
          tollParkingAmount,
          petrolDieselAmount,
          sampleAllocationAmount,
          otherAmount,
          totalAmount,
          requiresCooApproval,
          remarks: input.remarks?.trim() || null,
          customerId: input.customerId || null,
          status: "PENDING_HOD",
          amendmentNotes: null,
          requesterSignature: access.signatureUrl || existing.requesterSignature,
          participants: participants.length ? { create: participants } : undefined,
          approvalLogs: {
            create: {
              stage: "AMENDED",
              action: "RESUBMIT",
              actorId: access.userId,
              actorName: access.name || "Staff",
              remarks: "Amended and resubmitted for HOD approval",
            },
          },
        },
      }),
    ])
  } else {
    referenceNo = await generateAdvanceRefNo()
    const created = await prisma.bdAdvanceRequest.create({
      data: {
        referenceNo,
        companyEntity: input.companyEntity || "BOMSB",
        submissionMode: input.submissionMode,
        requesterId: access.userId,
        requesterName: access.name || "BD Staff",
        staffNo: input.staffNo?.trim() || null,
        icNo: input.icNo?.trim() || null,
        phone: input.phone?.trim() || null,
        position: input.position?.trim() || null,
        division: input.division?.trim() || "BUSINESS DEVELOPMENT",
        department: input.department?.trim() || access.unitName || "BUSINESS DEVELOPMENT",
        deptCode: input.deptCode?.trim() || "BUSINESS DEVELOPMENT",
        eventName: input.eventName?.trim() || null,
        destination: input.destination.trim(),
        activityDateFrom: dateFrom,
        activityDateTo: dateTo,
        personLabel:
          input.personLabel?.trim() ||
          (input.submissionMode === "TEAM_EVENT" ? `ALL BD TEAM (${participants.length} Staff)` : access.name || "Staff"),
        accommodationAmount,
        mealAllowanceTotal,
        tollParkingAmount,
        petrolDieselAmount,
        sampleAllocationAmount,
        otherAmount,
        totalAmount,
        requiresCooApproval,
        remarks: input.remarks?.trim() || null,
        customerId: input.customerId || null,
        status: "PENDING_HOD",
        requesterSignature: access.signatureUrl,
        participants: participants.length ? { create: participants } : undefined,
        approvalLogs: {
          create: {
            stage: "SUBMITTED",
            action: "SUBMIT",
            actorId: access.userId,
            actorName: access.name || "Staff",
            remarks: requiresCooApproval
              ? "Submitted with Sample Purchase Allocation (COO approval required after HOD)"
              : "Submitted for HOD approval",
          },
        },
      },
    })
    recordId = created.id
  }

  await notifyBdApprovalStage({
    targetModule: BD_MODULES.approverHod,
    recordType: "ADVANCE",
    referenceNo,
    requesterName: access.name || "BD Staff",
    stageLabel: "Pending HOD Approval",
    amountRm: totalAmount,
    summaryText: `${input.eventName ? `${input.eventName} — ` : ""}${input.destination} (${input.activityDateFrom} to ${input.activityDateTo})`,
  })

  revalidatePath("/business-development/advances")
  revalidatePath("/business-development")
  return { success: true, id: recordId, referenceNo }
}

export async function actOnBdAdvance(input: {
  advanceId: string
  action: "APPROVE" | "REJECT" | "RETURN_FOR_AMENDMENT"
  remarks?: string
}) {
  const access = await getAccessInfo()
  if (!access) return { success: false, error: "Unauthorized" }

  const adv = await prisma.bdAdvanceRequest.findUnique({
    where: { id: input.advanceId },
    include: { requester: { select: { email: true } } },
  })
  if (!adv) return { success: false, error: "Advance Request not found." }

  const note = input.remarks?.trim() || null
  const actorName = access.name || "Approver"

  if (input.action === "REJECT" || input.action === "RETURN_FOR_AMENDMENT") {
    const allowedReject =
      (adv.status === "PENDING_HOD" && hasBdRole(access, "approverHod")) ||
      (adv.status === "PENDING_COO" && hasBdRole(access, "approverCoo")) ||
      (adv.status === "PENDING_FINANCE" && hasBdRole(access, "approverFinance")) ||
      hasBdRole(access, "adminCheck")

    if (!allowedReject) return { success: false, error: "You do not have approval authority for this stage." }
    if (!note) return { success: false, error: "Please provide remarks or a reason." }

    await prisma.bdAdvanceRequest.update({
      where: { id: adv.id },
      data: {
        status: input.action === "REJECT" ? "REJECTED" : "RETURNED_FOR_AMENDMENT",
        rejectionReason: input.action === "REJECT" ? note : adv.rejectionReason,
        amendmentNotes: input.action === "RETURN_FOR_AMENDMENT" ? note : adv.amendmentNotes,
        approvalLogs: {
          create: {
            stage: adv.status,
            action: input.action,
            actorId: access.userId,
            actorName,
            remarks: note,
          },
        },
      },
    })

    if (adv.requester.email) {
      await notifyBdApprovalStage({
        recipientEmails: [adv.requester.email],
        recordType: "ADVANCE",
        referenceNo: adv.referenceNo,
        requesterName: adv.requesterName,
        stageLabel: input.action === "REJECT" ? "Rejected" : "Returned for Amendment",
        amountRm: adv.totalAmount,
        summaryText: adv.destination,
        actionNote: note,
      })
    }

    revalidatePath("/business-development/advances")
    revalidatePath("/business-development")
    return { success: true }
  }

  // APPROVE / PROCESS transitions
  if (adv.status === "PENDING_HOD") {
    if (!hasBdRole(access, "approverHod")) {
      return { success: false, error: "Requires BD Approver — HOD permission." }
    }
    const nextStatus = adv.requiresCooApproval ? "PENDING_COO" : "PENDING_FINANCE"
    await prisma.bdAdvanceRequest.update({
      where: { id: adv.id },
      data: {
        status: nextStatus,
        hodApproverId: access.userId,
        hodApproverName: actorName,
        hodSignature: access.signatureUrl,
        hodApprovedAt: new Date(),
        approvalLogs: {
          create: {
            stage: "HOD",
            action: "APPROVE",
            actorId: access.userId,
            actorName,
            remarks:
              note ||
              (adv.requiresCooApproval
                ? "HOD approved; routed to COO for Sample Purchase Allocation"
                : "HOD approved; bypassed COO and routed directly to Finance"),
          },
        },
      },
    })

    await notifyBdApprovalStage({
      targetModule: adv.requiresCooApproval ? BD_MODULES.approverCoo : BD_MODULES.approverFinance,
      recordType: "ADVANCE",
      referenceNo: adv.referenceNo,
      requesterName: adv.requesterName,
      stageLabel: adv.requiresCooApproval
        ? "Pending COO Approval (Sample Allocation)"
        : "Pending Finance Processing",
      amountRm: adv.totalAmount,
      summaryText: adv.destination,
      actionNote: note,
    })
  } else if (adv.status === "PENDING_COO") {
    if (!hasBdRole(access, "approverCoo")) {
      return { success: false, error: "Requires BD Approver — COO permission." }
    }
    await prisma.bdAdvanceRequest.update({
      where: { id: adv.id },
      data: {
        status: "PENDING_FINANCE",
        cooApproverId: access.userId,
        cooApproverName: actorName,
        cooSignature: access.signatureUrl,
        cooApprovedAt: new Date(),
        approvalLogs: {
          create: {
            stage: "COO",
            action: "APPROVE",
            actorId: access.userId,
            actorName,
            remarks: note || "COO approved sample purchase allocation; routed to Finance",
          },
        },
      },
    })

    await notifyBdApprovalStage({
      targetModule: BD_MODULES.approverFinance,
      recordType: "ADVANCE",
      referenceNo: adv.referenceNo,
      requesterName: adv.requesterName,
      stageLabel: "Pending Finance Processing",
      amountRm: adv.totalAmount,
      summaryText: adv.destination,
      actionNote: note,
    })
  } else if (adv.status === "PENDING_FINANCE") {
    if (!hasBdRole(access, "approverFinance")) {
      return { success: false, error: "Requires BD Approver — Finance permission." }
    }

    await prisma.bdAdvanceRequest.update({
      where: { id: adv.id },
      data: {
        status: "APPROVED",
        financeProcessorId: access.userId,
        financeProcessorName: actorName,
        financeSignature: access.signatureUrl,
        financeProcessedAt: new Date(),
        approvalLogs: {
          create: {
            stage: "FINANCE",
            action: "PROCESS",
            actorId: access.userId,
            actorName,
            remarks: note || "Finance processed and filed PDF",
          },
        },
      },
    })

    // Auto-generate & archive final PDF into R2 (best-effort if R2 configured)
    try {
      const { buffer, referenceNo } = await renderBdAdvancePdfById(adv.id)
      const r2Key = buildBdObjectKey("advances", adv.id, `${referenceNo}.pdf`)
      await uploadBdFileToR2(r2Key, buffer, "application/pdf")
      await prisma.bdAdvanceRequest.update({ where: { id: adv.id }, data: { pdfR2Key: r2Key } })
      if (adv.customerId) {
        await prisma.bdCustomerDocument.create({
          data: {
            customerId: adv.customerId,
            category: "ADVANCE_FORM",
            title: `Advance Form ${referenceNo}`,
            documentNumber: referenceNo,
            documentDate: adv.activityDateFrom,
            fileName: `${referenceNo}.pdf`,
            r2ObjectKey: r2Key,
            mimeType: "application/pdf",
            fileSize: buffer.length,
            uploadedById: access.userId,
          },
        })
      }
    } catch (pdfErr) {
      console.warn("[BD Advance] Auto-filing PDF to R2 skipped:", pdfErr)
    }

    if (adv.requester.email) {
      await notifyBdApprovalStage({
        recipientEmails: [adv.requester.email],
        recordType: "ADVANCE",
        referenceNo: adv.referenceNo,
        requesterName: adv.requesterName,
        stageLabel: "Approved & Processed by Finance",
        amountRm: adv.totalAmount,
        summaryText: adv.destination,
        actionNote: note,
      })
    }
  } else {
    return { success: false, error: `Current status (${adv.status}) cannot be approved.` }
  }

  revalidatePath("/business-development/advances")
  revalidatePath("/business-development")
  return { success: true }
}

// =========================================================================
// 4. CLAIM / TEV WORKFLOW (ADMIN CHECK -> HOD -> HR -> ACCOUNTANT -> MD)
// =========================================================================

async function generateClaimRefNo(): Promise<string> {
  const year = new Date().getFullYear()
  const prefix = `CLM-${year}-`
  const count = await prisma.bdClaimRequest.count({
    where: { referenceNo: { startsWith: prefix } },
  })
  for (let i = 1; i <= 20; i++) {
    const candidate = `${prefix}${String(count + i).padStart(4, "0")}`
    const exists = await prisma.bdClaimRequest.findUnique({ where: { referenceNo: candidate } })
    if (!exists) return candidate
  }
  return `${prefix}${Date.now().toString().slice(-4)}`
}

export async function createOrResubmitBdClaim(input: {
  id?: string
  companyEntity?: string
  submissionMode: "INDIVIDUAL" | "TEAM_EVENT_TEV"
  advanceRequestId?: string | null
  staffNo?: string
  department?: string
  personTeamLabel?: string
  eventName?: string
  venue?: string
  eventDateFrom?: string
  eventDateTo?: string
  advanceClaimTotal?: number
  remarks?: string
  items: Array<{
    expenseDate?: string
    category: string
    description: string
    staffName?: string
    timeWindowNote?: string
    amount: number
    advanceDeductedAmount?: number
  }>
}) {
  const access = await getAccessInfo()
  if (!access || !canAccessBdClaims(access)) {
    return { success: false, error: "You do not have permission to submit Claim / TEV requests." }
  }

  const validItems = (input.items || [])
    .filter((i) => (i.description?.trim() || i.staffName?.trim()) && Number(i.amount) > 0)
    .map((i, idx) => ({
      expenseDate: parseDateOrNull(i.expenseDate),
      category: i.category || "MEAL_ALLOWANCE",
      description: (i.description || i.staffName || "Expense").trim(),
      staffName: i.staffName?.trim() || null,
      timeWindowNote: i.timeWindowNote?.trim() || null,
      amount: Number((Number(i.amount) || 0).toFixed(2)),
      advanceDeductedAmount: Number((Number(i.advanceDeductedAmount) || 0).toFixed(2)),
      sortOrder: idx,
    }))

  if (validItems.length === 0) {
    return { success: false, error: "Please enter at least one expense line item." }
  }

  let advanceTotal = Number(input.advanceClaimTotal) || 0
  if (input.submissionMode === "TEAM_EVENT_TEV") {
    const summedRowAdv = validItems.reduce((s, r) => s + r.advanceDeductedAmount, 0)
    if (summedRowAdv > 0) advanceTotal = summedRowAdv
  } else if (advanceTotal === 0 && input.advanceRequestId) {
    const linkedAdv = await prisma.bdAdvanceRequest.findUnique({
      where: { id: input.advanceRequestId },
      select: { totalAmount: true },
    })
    if (linkedAdv) advanceTotal = linkedAdv.totalAmount
  }

  const { totalExpenses, advanceClaimTotal, balanceToClaim } = computeClaimReconciliation(
    validItems.map((i) => i.amount),
    advanceTotal,
  )

  let claimId = input.id
  let referenceNo = ""

  if (claimId) {
    const existing = await prisma.bdClaimRequest.findUnique({ where: { id: claimId } })
    if (!existing) return { success: false, error: "Claim record not found." }
    if (existing.requesterId !== access.userId && !access.isSuperAdmin) {
      return { success: false, error: "Only the original requestor can amend this claim." }
    }
    referenceNo = existing.referenceNo
    await prisma.$transaction([
      prisma.bdClaimLineItem.deleteMany({ where: { claimId } }),
      prisma.bdClaimRequest.update({
        where: { id: claimId },
        data: {
          companyEntity: input.companyEntity || "BOMSB",
          submissionMode: input.submissionMode,
          advanceRequestId: input.advanceRequestId || null,
          staffNo: input.staffNo?.trim() || null,
          department: input.department?.trim() || "BUSINESS DEVELOPMENT & SALES",
          personTeamLabel: input.personTeamLabel?.trim() || access.name || "BD Staff",
          eventName: input.eventName?.trim() || null,
          venue: input.venue?.trim() || null,
          eventDateFrom: parseDateOrNull(input.eventDateFrom),
          eventDateTo: parseDateOrNull(input.eventDateTo),
          totalExpenses,
          advanceClaimTotal,
          balanceToClaim,
          remarks: input.remarks?.trim() || null,
          status: "PENDING_ADMIN_CHECK",
          amendmentNotes: null,
          requesterSignature: access.signatureUrl || existing.requesterSignature,
          items: { create: validItems },
          approvalLogs: {
            create: {
              stage: "AMENDED",
              action: "RESUBMIT",
              actorId: access.userId,
              actorName: access.name || "Staff",
              remarks: "Amended and resubmitted for BD Admin completeness check",
            },
          },
        },
      }),
    ])
  } else {
    referenceNo = await generateClaimRefNo()
    const created = await prisma.bdClaimRequest.create({
      data: {
        referenceNo,
        companyEntity: input.companyEntity || "BOMSB",
        submissionMode: input.submissionMode,
        advanceRequestId: input.advanceRequestId || null,
        requesterId: access.userId,
        requesterName: access.name || "BD Staff",
        staffNo: input.staffNo?.trim() || null,
        department: input.department?.trim() || access.unitName || "BUSINESS DEVELOPMENT & SALES",
        personTeamLabel: input.personTeamLabel?.trim() || access.name || "BD Staff",
        eventName: input.eventName?.trim() || null,
        venue: input.venue?.trim() || null,
        eventDateFrom: parseDateOrNull(input.eventDateFrom),
        eventDateTo: parseDateOrNull(input.eventDateTo),
        totalExpenses,
        advanceClaimTotal,
        balanceToClaim,
        remarks: input.remarks?.trim() || null,
        status: "PENDING_ADMIN_CHECK",
        requesterSignature: access.signatureUrl,
        items: { create: validItems },
        approvalLogs: {
          create: {
            stage: "SUBMITTED",
            action: "SUBMIT",
            actorId: access.userId,
            actorName: access.name || "Staff",
            remarks: "Submitted digitally for BD Admin completeness check",
          },
        },
      },
    })
    claimId = created.id
  }

  await notifyBdApprovalStage({
    targetModule: BD_MODULES.adminCheck,
    recordType: "CLAIM",
    referenceNo,
    requesterName: access.name || "BD Staff",
    stageLabel: "Pending BD Admin Completeness Check",
    amountRm: balanceToClaim,
    summaryText: `${input.eventName || "Expense Claim"} — Total RM ${totalExpenses.toFixed(2)}, Advance RM ${advanceClaimTotal.toFixed(2)}, Balance RM ${balanceToClaim.toFixed(2)}`,
  })

  revalidatePath("/business-development/claims")
  revalidatePath("/business-development")
  return { success: true, id: claimId, referenceNo }
}

export async function actOnBdClaim(input: {
  claimId: string
  action: "APPROVE" | "REJECT" | "RETURN_FOR_AMENDMENT"
  remarks?: string
}) {
  const access = await getAccessInfo()
  if (!access) return { success: false, error: "Unauthorized" }

  const claim = await prisma.bdClaimRequest.findUnique({
    where: { id: input.claimId },
    include: { requester: { select: { email: true } } },
  })
  if (!claim) return { success: false, error: "Claim / TEV record not found." }

  const note = input.remarks?.trim() || null
  const actorName = access.name || "Reviewer"

  const stageRoleMap: Record<string, keyof typeof BD_MODULES> = {
    PENDING_ADMIN_CHECK: "adminCheck",
    PENDING_HOD: "approverHod",
    PENDING_HR: "approverHr",
    PENDING_ACCOUNTANT: "approverFinance",
    PENDING_MD: "approverMd",
  }

  const requiredRole = stageRoleMap[claim.status]
  if (!requiredRole || !hasBdRole(access, requiredRole)) {
    return { success: false, error: `You do not have authority for the current stage (${claim.status}).` }
  }

  if (input.action === "REJECT" || input.action === "RETURN_FOR_AMENDMENT") {
    if (!note) return { success: false, error: "Please provide remarks or a reason." }

    await prisma.bdClaimRequest.update({
      where: { id: claim.id },
      data: {
        status: input.action === "REJECT" ? "REJECTED" : "RETURNED_FOR_AMENDMENT",
        rejectionReason: input.action === "REJECT" ? note : claim.rejectionReason,
        amendmentNotes: input.action === "RETURN_FOR_AMENDMENT" ? note : claim.amendmentNotes,
        approvalLogs: {
          create: {
            stage: claim.status,
            action: input.action,
            actorId: access.userId,
            actorName,
            remarks: note,
          },
        },
      },
    })

    if (claim.requester.email) {
      await notifyBdApprovalStage({
        recipientEmails: [claim.requester.email],
        recordType: "CLAIM",
        referenceNo: claim.referenceNo,
        requesterName: claim.requesterName,
        stageLabel: input.action === "REJECT" ? "Rejected" : "Returned for Amendment",
        amountRm: claim.balanceToClaim,
        summaryText: claim.eventName || "Staff Claim / TEV",
        actionNote: note,
      })
    }

    revalidatePath("/business-development/claims")
    revalidatePath("/business-development")
    return { success: true }
  }

  // Forward transitions
  if (claim.status === "PENDING_ADMIN_CHECK") {
    await prisma.bdClaimRequest.update({
      where: { id: claim.id },
      data: {
        status: "PENDING_HOD",
        adminCheckerId: access.userId,
        adminCheckerName: actorName,
        adminCheckedAt: new Date(),
        approvalLogs: {
          create: {
            stage: "ADMIN_CHECK",
            action: "CHECK_COMPLETE",
            actorId: access.userId,
            actorName,
            remarks: note || "Completeness verified (receipts & details complete); routed to HOD",
          },
        },
      },
    })
    await notifyBdApprovalStage({
      targetModule: BD_MODULES.approverHod,
      recordType: "CLAIM",
      referenceNo: claim.referenceNo,
      requesterName: claim.requesterName,
      stageLabel: "Pending HOD Approval",
      amountRm: claim.balanceToClaim,
      summaryText: claim.eventName || "Staff Claim / TEV",
      actionNote: note,
    })
  } else if (claim.status === "PENDING_HOD") {
    await prisma.bdClaimRequest.update({
      where: { id: claim.id },
      data: {
        status: "PENDING_HR",
        hodApproverId: access.userId,
        hodApproverName: actorName,
        hodSignature: access.signatureUrl,
        hodApprovedAt: new Date(),
        approvalLogs: {
          create: {
            stage: "HOD",
            action: "APPROVE",
            actorId: access.userId,
            actorName,
            remarks: note || "HOD approved; routed to HR Review",
          },
        },
      },
    })
    await notifyBdApprovalStage({
      targetModule: BD_MODULES.approverHr,
      recordType: "CLAIM",
      referenceNo: claim.referenceNo,
      requesterName: claim.requesterName,
      stageLabel: "Pending HR Review",
      amountRm: claim.balanceToClaim,
      summaryText: claim.eventName || "Staff Claim / TEV",
      actionNote: note,
    })
  } else if (claim.status === "PENDING_HR") {
    await prisma.bdClaimRequest.update({
      where: { id: claim.id },
      data: {
        status: "PENDING_ACCOUNTANT",
        hrReviewerId: access.userId,
        hrReviewerName: actorName,
        hrSignature: access.signatureUrl,
        hrReviewedAt: new Date(),
        approvalLogs: {
          create: {
            stage: "HR",
            action: "APPROVE",
            actorId: access.userId,
            actorName,
            remarks: note || "HR policy reviewed; routed to Accountant",
          },
        },
      },
    })
    await notifyBdApprovalStage({
      targetModule: BD_MODULES.approverFinance,
      recordType: "CLAIM",
      referenceNo: claim.referenceNo,
      requesterName: claim.requesterName,
      stageLabel: "Pending Accountant Approval",
      amountRm: claim.balanceToClaim,
      summaryText: claim.eventName || "Staff Claim / TEV",
      actionNote: note,
    })
  } else if (claim.status === "PENDING_ACCOUNTANT") {
    await prisma.bdClaimRequest.update({
      where: { id: claim.id },
      data: {
        status: "PENDING_MD",
        accountantId: access.userId,
        accountantName: actorName,
        accountantSignature: access.signatureUrl,
        accountantApprovedAt: new Date(),
        approvalLogs: {
          create: {
            stage: "ACCOUNTANT",
            action: "APPROVE",
            actorId: access.userId,
            actorName,
            remarks: note || "Accountant checked & approved; routed to DM / MD Final Approval",
          },
        },
      },
    })
    await notifyBdApprovalStage({
      targetModule: BD_MODULES.approverMd,
      recordType: "CLAIM",
      referenceNo: claim.referenceNo,
      requesterName: claim.requesterName,
      stageLabel: "Pending DM / MD Final Approval",
      amountRm: claim.balanceToClaim,
      summaryText: claim.eventName || "Staff Claim / TEV",
      actionNote: note,
    })
  } else if (claim.status === "PENDING_MD") {
    await prisma.bdClaimRequest.update({
      where: { id: claim.id },
      data: {
        status: "APPROVED",
        mdApproverId: access.userId,
        mdApproverName: actorName,
        mdSignature: access.signatureUrl,
        mdApprovedAt: new Date(),
        approvalLogs: {
          create: {
            stage: "MD",
            action: "APPROVE",
            actorId: access.userId,
            actorName,
            remarks: note || "Final DM / MD approval granted; Claim PDF filed",
          },
        },
      },
    })

    // Auto-generate & file final PDF into R2
    try {
      const { buffer, referenceNo } = await renderBdClaimPdfById(claim.id)
      const r2Key = buildBdObjectKey("claims", claim.id, `${referenceNo}.pdf`)
      await uploadBdFileToR2(r2Key, buffer, "application/pdf")
      await prisma.bdClaimRequest.update({ where: { id: claim.id }, data: { pdfR2Key: r2Key } })
    } catch (pdfErr) {
      console.warn("[BD Claim] Auto-filing PDF to R2 skipped:", pdfErr)
    }

    if (claim.requester.email) {
      await notifyBdApprovalStage({
        recipientEmails: [claim.requester.email],
        recordType: "CLAIM",
        referenceNo: claim.referenceNo,
        requesterName: claim.requesterName,
        stageLabel: "Final Approval Completed & Filed",
        amountRm: claim.balanceToClaim,
        summaryText: claim.eventName || "Staff Claim / TEV",
        actionNote: note,
      })
    }
  }

  revalidatePath("/business-development/claims")
  revalidatePath("/business-development")
  return { success: true }
}

// =========================================================================
// 5. COMMERCIAL QUOTATION GENERATOR (AUTO-FILED TO CUSTOMER MASTER FOLDER)
// =========================================================================

async function generateQuotationNo(): Promise<string> {
  const now = new Date()
  const ym = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}`
  const prefix = `QTN-${ym}-`
  const count = await prisma.bdQuotation.count({
    where: { quotationNo: { startsWith: prefix } },
  })
  for (let i = 1; i <= 20; i++) {
    const candidate = `${prefix}${String(count + i).padStart(4, "0")}`
    const exists = await prisma.bdQuotation.findUnique({ where: { quotationNo: candidate } })
    if (!exists) return candidate
  }
  return `${prefix}${Date.now().toString().slice(-4)}`
}

export async function createBdQuotation(input: {
  companyEntity?: string
  customerId: string
  attentionTo?: string
  quotationDate: string
  validUntil?: string
  paymentTerms: string
  deliveryTerms?: string
  notes?: string
  items: Array<{
    sku?: string
    description: string
    uom?: string
    quantity: number
    unitPrice: number
    discount?: number
    tax?: number
  }>
}) {
  const access = await getAccessInfo()
  if (!access || !canAccessBdQuotations(access)) {
    return { success: false, error: "You do not have permission to generate Quotations." }
  }

  const customer = await prisma.customer.findUnique({
    where: { id: input.customerId },
    select: { id: true, legalName: true, creditTermsRaw: true },
  })
  if (!customer) return { success: false, error: "Please select a registered customer." }

  const validItems = (input.items || [])
    .filter((i) => i.description?.trim() && Number(i.quantity) > 0)
    .map((i, idx) => {
      const qty = Math.max(0, Number(i.quantity) || 0)
      const unitPrice = Math.max(0, Number(i.unitPrice) || 0)
      const discount = Math.max(0, Number(i.discount) || 0)
      const tax = Math.max(0, Number(i.tax) || 0)
      const lineTotal = Number((qty * unitPrice - discount + tax).toFixed(2))
      return {
        sku: i.sku?.trim() || null,
        description: i.description.trim(),
        uom: i.uom?.trim() || "CTN",
        quantity: qty,
        unitPrice,
        discount,
        tax,
        lineTotal,
        sortOrder: idx,
      }
    })

  if (validItems.length === 0) {
    return { success: false, error: "Please add at least one product line item." }
  }

  const subtotal = Number(validItems.reduce((s, i) => s + i.quantity * i.unitPrice, 0).toFixed(2))
  const discountTotal = Number(validItems.reduce((s, i) => s + i.discount, 0).toFixed(2))
  const taxTotal = Number(validItems.reduce((s, i) => s + i.tax, 0).toFixed(2))
  const grandTotal = Number((subtotal - discountTotal + taxTotal).toFixed(2))
  const quotationNo = await generateQuotationNo()
  const qDate = parseDateOrNull(input.quotationDate) || new Date()

  const qtn = await prisma.bdQuotation.create({
    data: {
      quotationNo,
      companyEntity: input.companyEntity || "BOMSB",
      customerId: customer.id,
      attentionTo: input.attentionTo?.trim() || null,
      quotationDate: qDate,
      validUntil: parseDateOrNull(input.validUntil),
      paymentTerms: input.paymentTerms?.trim() || customer.creditTermsRaw || "30 DAYS",
      deliveryTerms: input.deliveryTerms?.trim() || null,
      subtotal,
      discountTotal,
      taxTotal,
      grandTotal,
      notes: input.notes?.trim() || null,
      status: "ISSUED",
      preparedById: access.userId,
      preparedByName: access.name || "BD Executive",
      preparedSig: access.signatureUrl,
      items: { create: validItems },
    },
  })

  // Auto-generate PDF & file directly into Customer Master Folder
  try {
    const { buffer } = await renderBdQuotationPdfById(qtn.id)
    const r2Key = buildBdObjectKey("quotations", customer.id, `${quotationNo}.pdf`)
    await uploadBdFileToR2(r2Key, buffer, "application/pdf")

    const filedDoc = await prisma.bdCustomerDocument.create({
      data: {
        customerId: customer.id,
        category: "QUOTATION",
        title: `Quotation ${quotationNo} — ${customer.legalName}`,
        documentNumber: quotationNo,
        documentDate: qDate,
        paymentTerms: qtn.paymentTerms,
        fileName: `${quotationNo}.pdf`,
        r2ObjectKey: r2Key,
        mimeType: "application/pdf",
        fileSize: buffer.length,
        uploadedById: access.userId,
      },
    })

    await prisma.bdQuotation.update({
      where: { id: qtn.id },
      data: { documentId: filedDoc.id, pdfR2Key: r2Key },
    })
  } catch (pdfErr) {
    console.warn("[BD Quotation] Auto-filing PDF to R2 skipped:", pdfErr)
  }

  revalidatePath("/business-development/quotations")
  revalidatePath(`/business-development/customers/${customer.id}`)
  revalidatePath("/business-development")
  return { success: true, id: qtn.id, quotationNo }
}

export async function updateBdQuotationStatus(quotationId: string, status: BdQuotationStatus) {
  const access = await getAccessInfo()
  if (!access || !canAccessBdQuotations(access)) {
    return { success: false, error: "Unauthorized" }
  }
  await prisma.bdQuotation.update({
    where: { id: quotationId },
    data: { status },
  })
  revalidatePath("/business-development/quotations")
  return { success: true }
}
