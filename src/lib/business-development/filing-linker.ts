import "server-only"

import { prisma } from "@/lib/prisma"
import type { BdDocumentCategory } from "@prisma/client"
import {
  computeOrderLineBalances,
  deriveBdOrderStatus,
  normalizeBdSku,
} from "./constants"
import type { BdExtractedDocument } from "./ai-document-extractor"
import { toBdUpper, toBdUpperOrNull } from "./text"

/**
 * Attempts to match an extracted customer name / reg no to an existing Customer Master record.
 */
export async function matchBdCustomer(customerName?: string | null, companyRegNo?: string | null) {
  const cleanReg = (companyRegNo || "").trim()
  if (cleanReg.length >= 5) {
    const byReg = await prisma.customer.findFirst({
      where: { companyRegistrationNo: { contains: cleanReg, mode: "insensitive" } },
      select: { id: true, customerCode: true, legalName: true, tradingName: true, creditTermsRaw: true },
    })
    if (byReg) return byReg
  }

  const cleanName = (customerName || "").trim()
  if (!cleanName) return null

  const exact = await prisma.customer.findFirst({
    where: {
      OR: [
        { legalName: { equals: cleanName, mode: "insensitive" } },
        { tradingName: { equals: cleanName, mode: "insensitive" } },
        { customerCode: { equals: cleanName, mode: "insensitive" } },
      ],
    },
    select: { id: true, customerCode: true, legalName: true, tradingName: true, creditTermsRaw: true },
  })
  if (exact) return exact

  // Strip common corporate suffixes for fuzzy contains match
  const core = cleanName
    .replace(/\b(SDN\.?\s*BHD\.?|BERHAD|ENTERPRISE|TRADING|MARKETING|MALAYSIA|PLT)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim()

  if (core.length >= 3) {
    return prisma.customer.findFirst({
      where: {
        OR: [
          { legalName: { contains: core, mode: "insensitive" } },
          { tradingName: { contains: core, mode: "insensitive" } },
        ],
      },
      select: { id: true, customerCode: true, legalName: true, tradingName: true, creditTermsRaw: true },
    })
  }

  return null
}

/**
 * Recomputes qtyDelivered, qtyBalance, and derived order status on a BdOrderTracking record
 * from all its linked BdLinkedDeliveryOrder records.
 */
export async function recalculateBdOrderTracking(orderId: string) {
  const order = await prisma.bdOrderTracking.findUnique({
    where: { id: orderId },
    include: {
      lines: true,
      deliveryOrders: true,
    },
  })
  if (!order) return null

  const deliveryLines: Array<{ sku: string; description?: string; qtyDelivered: number }> = []
  for (const d of order.deliveryOrders) {
    const items = Array.isArray(d.itemsJson) ? (d.itemsJson as Array<Record<string, unknown>>) : []
    for (const item of items) {
      deliveryLines.push({
        sku: String(item.sku || ""),
        description: String(item.description || ""),
        qtyDelivered: Number(item.qtyDelivered ?? item.quantity ?? 0) || 0,
      })
    }
  }

  const { lines, totalOrdered, totalDelivered } = computeOrderLineBalances(
    order.lines.map((l) => ({
      sku: l.sku,
      description: l.description,
      uom: l.uom,
      qtyOrdered: l.qtyOrdered,
      unitPrice: l.unitPrice,
    })),
    deliveryLines,
  )

  await prisma.$transaction([
    ...order.lines.map((line, idx) =>
      prisma.bdOrderTrackingLine.update({
        where: { id: line.id },
        data: {
          qtyDelivered: lines[idx]?.qtyDelivered ?? 0,
          qtyBalance: lines[idx]?.qtyBalance ?? line.qtyOrdered,
        },
      }),
    ),
    prisma.bdOrderTracking.update({
      where: { id: order.id },
      data: {
        status: deriveBdOrderStatus(totalOrdered, totalDelivered, order.status),
      },
    }),
  ])

  return prisma.bdOrderTracking.findUnique({
    where: { id: order.id },
    include: { lines: true, salesOrders: true, deliveryOrders: true },
  })
}

/**
 * Files an AI-extracted (or manually categorized) document into BdCustomerDocument,
 * and if it is a PO, UBS Sales Order, or Delivery Order, automatically links it into BdOrderTracking.
 */
export async function fileAndLinkBdDocument(params: {
  extracted: BdExtractedDocument
  fileName: string
  r2ObjectKey: string
  mimeType: string
  fileSize: number
  aiModel: string
  uploadedById: string
  overrideCustomerId?: string | null
  overrideCategory?: BdDocumentCategory
  overridePoNumber?: string | null
  overrideSoNumber?: string | null
  overrideDoNumber?: string | null
  remarks?: string | null
}) {
  const category = (params.overrideCategory || params.extracted.category) as BdDocumentCategory
  const poNumber = toBdUpper(params.overridePoNumber ?? params.extracted.poNumber)
  const soNumber = toBdUpper(params.overrideSoNumber ?? params.extracted.soNumber)
  const doNumber = toBdUpper(params.overrideDoNumber ?? params.extracted.doNumber)

  let customerId = params.overrideCustomerId || null
  let customerName = params.extracted.customerName || "UNMATCHED CUSTOMER"

  if (customerId) {
    const c = await prisma.customer.findUnique({
      where: { id: customerId },
      select: { id: true, legalName: true },
    })
    if (c) customerName = c.legalName
  } else {
    const matched = await matchBdCustomer(params.extracted.customerName, params.extracted.companyRegNo)
    if (matched) {
      customerId = matched.id
      customerName = matched.legalName
    }
  }

  const parsedDate =
    params.extracted.documentDate && !Number.isNaN(Date.parse(params.extracted.documentDate))
      ? new Date(`${params.extracted.documentDate}T00:00:00.000Z`)
      : null

  const documentNumber =
    (category === "SALES_ORDER" ? soNumber : category === "DELIVERY_ORDER" ? doNumber : poNumber) ||
    params.extracted.documentNumber ||
    null

  const doc = await prisma.bdCustomerDocument.create({
    data: {
      customerId,
      category,
      title: params.extracted.title || toBdUpper(params.fileName),
      documentNumber,
      documentDate: parsedDate,
      paymentTerms: params.extracted.paymentTerms || null,
      fileName: params.fileName,
      r2ObjectKey: params.r2ObjectKey,
      mimeType: params.mimeType,
      fileSize: params.fileSize,
      aiExtractedJson: params.extracted as unknown as object,
      aiConfidence: params.extracted.confidence,
      aiModel: params.aiModel,
      remarks: toBdUpperOrNull(params.remarks || params.extracted.remarks),
      uploadedById: params.uploadedById,
    },
  })

  let linkedOrderId: string | null = null

  if (category === "PURCHASE_ORDER" || category === "SALES_ORDER" || category === "DELIVERY_ORDER") {
    const anchorPo = poNumber || soNumber || doNumber || `DOC-${doc.id.slice(0, 8).toUpperCase()}`

    // Try finding an existing order tracking record by PO number (or via linked SO number for DOs)
    let order = await prisma.bdOrderTracking.findFirst({
      where: {
        OR: [
          { poNumber: { equals: anchorPo, mode: "insensitive" } },
          ...(soNumber
            ? [{ salesOrders: { some: { soNumber: { equals: soNumber, mode: "insensitive" as const } } } }]
            : []),
        ],
      },
      include: { lines: true, salesOrders: true },
    })

    if (!order) {
      const initialLines = params.extracted.lines.map((l) => {
        const qty = Math.max(0, Number(l.quantity) || 0)
        return {
          sku: normalizeBdSku(l.sku, l.description),
          description: l.description || l.sku,
          uom: l.uom || "CTN",
          qtyOrdered: category === "DELIVERY_ORDER" ? qty : qty,
          qtyDelivered: 0,
          qtyBalance: qty,
          unitPrice: l.unitPrice || null,
        }
      })

      order = await prisma.bdOrderTracking.create({
        data: {
          customerId,
          customerName,
          poNumber: anchorPo,
          poDate: parsedDate,
          poDocumentId: category === "PURCHASE_ORDER" ? doc.id : null,
          paymentTerms: params.extracted.paymentTerms || null,
          isHistorical: true,
          bdRemarks: toBdUpperOrNull(params.remarks || params.extracted.remarks),
          createdById: params.uploadedById,
          lines: initialLines.length > 0 ? { create: initialLines } : undefined,
        },
        include: { lines: true, salesOrders: true },
      })
    } else {
      // Backfill customer / poDocument / lines if missing
      const updateData: Record<string, unknown> = {}
      if (!order.customerId && customerId) {
        updateData.customerId = customerId
        updateData.customerName = customerName
      }
      if (category === "PURCHASE_ORDER" && !order.poDocumentId) {
        updateData.poDocumentId = doc.id
      }
      if (Object.keys(updateData).length > 0) {
        await prisma.bdOrderTracking.update({ where: { id: order.id }, data: updateData })
      }
      if (order.lines.length === 0 && params.extracted.lines.length > 0) {
        await prisma.bdOrderTrackingLine.createMany({
          data: params.extracted.lines.map((l) => ({
            orderId: order!.id,
            sku: normalizeBdSku(l.sku, l.description),
            description: l.description || l.sku,
            uom: l.uom || "CTN",
            qtyOrdered: Math.max(0, Number(l.quantity) || 0),
            qtyDelivered: 0,
            qtyBalance: Math.max(0, Number(l.quantity) || 0),
            unitPrice: l.unitPrice || null,
          })),
        })
      }
    }

    linkedOrderId = order.id

    if (category === "SALES_ORDER") {
      const refSo = soNumber || documentNumber || `SO-${doc.id.slice(0, 6).toUpperCase()}`
      const existingSo = await prisma.bdLinkedSalesOrder.findFirst({
        where: { orderId: order.id, soNumber: { equals: refSo, mode: "insensitive" } },
      })
      if (!existingSo) {
        await prisma.bdLinkedSalesOrder.create({
          data: {
            orderId: order.id,
            soNumber: refSo,
            soDate: parsedDate,
            documentId: doc.id,
            totalAmount: params.extracted.totalAmount || null,
            itemsJson: params.extracted.lines as unknown as object,
            remarks: toBdUpperOrNull(params.remarks || params.extracted.remarks),
          },
        })
      }
    }

    if (category === "DELIVERY_ORDER") {
      const refDo = doNumber || documentNumber || `DO-${doc.id.slice(0, 6).toUpperCase()}`
      const matchingSo = soNumber
        ? order.salesOrders.find((s) => s.soNumber.toLowerCase() === soNumber.toLowerCase())
        : order.salesOrders[0]

      const deliveredItems = params.extracted.lines.map((l) => ({
        sku: normalizeBdSku(l.sku, l.description),
        description: l.description || l.sku,
        uom: l.uom || "CTN",
        qtyDelivered: Math.max(0, Number(l.quantity) || 0),
      }))
      const totalQty = deliveredItems.reduce((sum, item) => sum + item.qtyDelivered, 0)

      await prisma.bdLinkedDeliveryOrder.create({
        data: {
          orderId: order.id,
          linkedSoId: matchingSo?.id || null,
          doNumber: refDo,
          doDate: parsedDate,
          documentId: doc.id,
          itemsJson: deliveredItems as unknown as object,
          totalQty,
          remarks: toBdUpperOrNull(params.remarks || params.extracted.remarks),
        },
      })

      await recalculateBdOrderTracking(order.id)
    }
  }

  return { document: doc, linkedOrderId, matchedCustomerId: customerId, matchedCustomerName: customerName }
}
