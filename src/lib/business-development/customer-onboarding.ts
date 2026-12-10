import "server-only"

import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { toBdUpper, upperBdFields } from "./text"

export type DuplicateCustomerMatch = {
  id: string
  customerCode: string
  sageCustomerId: string | null
  legalName: string
  tradingName: string | null
  companyRegistrationNo: string | null
  matchReason: string
}

export type DuplicateRegistrationMatch = {
  id: string
  registrationNo: string
  companyName: string
  companyRegNoNew: string | null
  status: string
  createdCustomerId: string | null
  matchReason: string
}

function stripCorporateSuffixes(name: string): string {
  return name
    .toUpperCase()
    .replace(/\b(SDN\.?\s*BHD\.?|SENDIRIAN\s+BERHAD|BERHAD|ENTERPRISE|TRADING|MARKETING|MALAYSIA|PLT|LLP)\b/gi, "")
    .replace(/[^A-Z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

export function parseCreditTermDays(raw?: string | null): number | null {
  if (!raw) return null
  const upper = raw.trim().toUpperCase()
  if (!upper) return null
  if (upper === "CASH" || upper === "COD" || upper === "C.O.D" || upper.includes("CASH ON DELIVERY")) {
    return 0
  }
  const dayMatch = upper.match(/(\d+)\s*DAY/) || upper.match(/NET\s*(\d+)/)
  if (dayMatch) {
    const days = Number.parseInt(dayMatch[1], 10)
    return Number.isFinite(days) ? days : null
  }
  const monthMatch = upper.match(/(\d+)\s*MONTH/)
  if (monthMatch) {
    const months = Number.parseInt(monthMatch[1], 10)
    return Number.isFinite(months) ? months * 30 : null
  }
  return null
}

/**
 * Checks shared Customer Master & CustomerRegistration records for potential duplicates
 * by registration number or normalized company name.
 */
export async function findPotentialDuplicateCustomers(params: {
  companyName?: string | null
  companyRegNoNew?: string | null
  companyRegNoOld?: string | null
  excludeRegistrationId?: string
}): Promise<{
  customers: DuplicateCustomerMatch[]
  registrations: DuplicateRegistrationMatch[]
}> {
  const cleanName = (params.companyName || "").trim()
  const regCandidates = [params.companyRegNoNew, params.companyRegNoOld]
    .map((v) => (v || "").trim())
    .filter((v) => v.length >= 5)

  const coreName = cleanName ? stripCorporateSuffixes(cleanName) : ""

  const customerOrFilters: Prisma.CustomerWhereInput[] = []
  for (const reg of regCandidates) {
    customerOrFilters.push({ companyRegistrationNo: { contains: reg, mode: "insensitive" } })
  }
  if (cleanName.length >= 3) {
    customerOrFilters.push({ legalName: { contains: cleanName, mode: "insensitive" } })
    customerOrFilters.push({ tradingName: { contains: cleanName, mode: "insensitive" } })
  }
  if (coreName.length >= 4 && coreName !== cleanName.toUpperCase()) {
    customerOrFilters.push({ legalName: { contains: coreName, mode: "insensitive" } })
    customerOrFilters.push({ tradingName: { contains: coreName, mode: "insensitive" } })
  }

  const customerMatchesRaw = customerOrFilters.length
    ? await prisma.customer.findMany({
        where: { OR: customerOrFilters },
        select: {
          id: true,
          customerCode: true,
          sageCustomerId: true,
          legalName: true,
          tradingName: true,
          companyRegistrationNo: true,
        },
        take: 10,
      })
    : []

  const customers: DuplicateCustomerMatch[] = customerMatchesRaw.map((c) => {
    const matchedReg = regCandidates.some(
      (r) => c.companyRegistrationNo && c.companyRegistrationNo.toUpperCase().includes(r.toUpperCase()),
    )
    return {
      ...c,
      matchReason: matchedReg ? "Matching SSM / Company Reg No." : "Similar Company Name",
    }
  })

  const regOrFilters: Prisma.CustomerRegistrationWhereInput[] = []
  for (const reg of regCandidates) {
    regOrFilters.push({ companyRegNoNew: { contains: reg, mode: "insensitive" } })
    regOrFilters.push({ companyRegNoOld: { contains: reg, mode: "insensitive" } })
  }
  if (coreName.length >= 4) {
    regOrFilters.push({ companyName: { contains: coreName, mode: "insensitive" } })
  } else if (cleanName.length >= 3) {
    regOrFilters.push({ companyName: { contains: cleanName, mode: "insensitive" } })
  }

  const regMatchesRaw = regOrFilters.length
    ? await prisma.customerRegistration.findMany({
        where: {
          ...(params.excludeRegistrationId ? { id: { not: params.excludeRegistrationId } } : {}),
          status: { not: "REJECTED" },
          OR: regOrFilters,
        },
        select: {
          id: true,
          registrationNo: true,
          companyName: true,
          companyRegNoNew: true,
          status: true,
          createdCustomerId: true,
        },
        take: 8,
      })
    : []

  const registrations: DuplicateRegistrationMatch[] = regMatchesRaw.map((r) => ({
    ...r,
    matchReason: regCandidates.some(
      (reg) => r.companyRegNoNew && r.companyRegNoNew.toUpperCase().includes(reg.toUpperCase()),
    )
      ? "Matching SSM / Company Reg No."
      : "Similar Registration Name",
  }))

  return { customers, registrations }
}

/**
 * Generates a collision-free REG-YYYYMM-XXX application number.
 */
export async function generateNextRegistrationNo(): Promise<string> {
  const now = new Date()
  const yearMonth = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}`
  const prefix = `REG-${yearMonth}-`

  for (let attempts = 1; attempts <= 15; attempts++) {
    const countThisMonth = await prisma.customerRegistration.count({
      where: { registrationNo: { startsWith: prefix } },
    })
    const candidate = `${prefix}${String(countThisMonth + attempts).padStart(3, "0")}`
    const exists = await prisma.customerRegistration.findUnique({
      where: { registrationNo: candidate },
      select: { id: true },
    })
    if (!exists) return candidate
  }

  return `${prefix}${Date.now().toString().slice(-4)}`
}

async function generateNextCustomerCode(): Promise<string> {
  const year = new Date().getFullYear()
  const prefix = `CUST-${year}-`
  const existing = await prisma.customer.findMany({
    where: { customerCode: { startsWith: prefix } },
    select: { customerCode: true },
  })

  let maxSeq = 0
  for (const row of existing) {
    const suffix = row.customerCode.slice(prefix.length)
    const parsed = Number.parseInt(suffix, 10)
    if (Number.isFinite(parsed) && parsed > maxSeq) maxSeq = parsed
  }

  for (let offset = 1; offset <= 20; offset++) {
    const candidate = `${prefix}${String(maxSeq + offset).padStart(3, "0")}`
    const collision = await prisma.customer.findUnique({
      where: { customerCode: candidate },
      select: { id: true },
    })
    if (!collision) return candidate
  }

  return `${prefix}${Date.now().toString().slice(-4)}`
}

export type ApprovalMasterOverrides = {
  tradingName?: string | null
  pic?: string | null
  creditTermsRaw?: string | null
  creditTermDays?: number | null
  zone?: string | null
  sageCustomerId?: string | null
  deliveryAddress?: string | null
}

/**
 * Approves a CustomerRegistration into the shared Customer Master & links any BD onboarding documents.
 */
export async function approveCustomerRegistrationIntoMaster(params: {
  registrationId: string
  userId: string
  userName: string
  overrides?: ApprovalMasterOverrides
}) {
  const registration = await prisma.customerRegistration.findUnique({
    where: { id: params.registrationId },
  })

  if (!registration) {
    throw new Error("Registration application not found.")
  }
  const overrides = params.overrides && upperBdFields(params.overrides)
  if (registration.status === "APPROVED" || registration.createdCustomerId) {
    throw new Error("This application has already been approved. Customer Master record already exists.")
  }
  if (registration.status === "REJECTED") {
    throw new Error("This application has been rejected and cannot be re-approved.")
  }

  const customerCode = await generateNextCustomerCode()
  const contacts = Array.isArray(registration.contacts) ? (registration.contacts as Array<Record<string, unknown>>) : []
  const primaryContact = contacts[0] || {}
  const financial =
    registration.financial && typeof registration.financial === "object"
      ? (registration.financial as Record<string, unknown>)
      : {}

  const creditTermsRaw =
    overrides?.creditTermsRaw?.trim() ||
    (typeof financial.paymentTermsRequested === "string" ? financial.paymentTermsRequested.trim() : "") ||
    null

  const explicitDays = overrides?.creditTermDays
  const parsedDays =
    typeof explicitDays === "number" && Number.isFinite(explicitDays)
      ? explicitDays
      : typeof financial.creditTermDays === "number" && Number.isFinite(financial.creditTermDays)
        ? (financial.creditTermDays as number)
        : parseCreditTermDays(creditTermsRaw)

  const tradingName =
    overrides?.tradingName?.trim() ||
    (typeof financial.tradingName === "string" ? financial.tradingName.trim() : "") ||
    null

  const pic =
    overrides?.pic?.trim() ||
    (typeof financial.primaryPic === "string" ? financial.primaryPic.trim() : "") ||
    (typeof primaryContact.name === "string" ? primaryContact.name.trim() : "") ||
    null

  const zone =
    overrides?.zone?.trim() ||
    (typeof financial.zone === "string" ? financial.zone.trim() : "") ||
    null

  const sageCustomerId =
    overrides?.sageCustomerId?.trim() ||
    (typeof financial.sageCustomerId === "string" ? financial.sageCustomerId.trim() : "") ||
    null

  const billingAddress = toBdUpper(registration.businessAddress || registration.registeredAddress) || null
  const deliveryAddress =
    overrides?.deliveryAddress?.trim() ||
    (typeof financial.deliveryAddress === "string" ? toBdUpper(financial.deliveryAddress) : "") ||
    null

  const addressesToCreate: Prisma.CustomerAddressCreateWithoutCustomerInput[] = []
  if (billingAddress) {
    addressesToCreate.push({
      addressType: "BILLING",
      label: "Premises / Company Address",
      attentionTo: pic,
      phone: registration.contactOffice || (typeof primaryContact.phone === "string" ? primaryContact.phone : null),
      fullAddress: billingAddress,
      isDefaultBilling: true,
      isDefaultDelivery: !deliveryAddress || deliveryAddress === billingAddress,
    })
  }
  if (deliveryAddress && deliveryAddress !== billingAddress) {
    addressesToCreate.push({
      addressType: "DELIVERY",
      label: "Delivery Address",
      attentionTo: pic,
      phone: registration.contactOffice || (typeof primaryContact.phone === "string" ? primaryContact.phone : null),
      fullAddress: deliveryAddress,
      isDefaultBilling: !billingAddress,
      isDefaultDelivery: true,
    })
  }

  const customer = await prisma.customer.create({
    data: {
      customerCode,
      sageCustomerId,
      legalName: toBdUpper(registration.companyName),
      tradingName: tradingName && toBdUpper(tradingName),
      pic: pic && toBdUpper(pic),
      companyRegistrationNo: registration.companyRegNoNew || registration.companyRegNoOld || null,
      tinNo: registration.tinNo || null,
      sstNo: registration.sstNo || null,
      email:
        registration.emailInvoice ||
        (typeof primaryContact.email === "string" ? primaryContact.email : null) ||
        null,
      phonePrimary:
        registration.contactOffice ||
        (typeof primaryContact.phone === "string" ? primaryContact.phone : null) ||
        null,
      customerType: registration.businessType || "CORPORATE",
      zone,
      creditTermsRaw,
      creditTermDays: parsedDays,
      importStatus: "READY",
      sourceData: registration as unknown as Prisma.InputJsonValue,
      addresses: addressesToCreate.length ? { create: addressesToCreate } : undefined,
    },
  })

  const [updated] = await prisma.$transaction([
    prisma.customerRegistration.update({
      where: { id: params.registrationId },
      data: {
        status: "APPROVED",
        onboardingStatus: "COMPLETED",
        createdCustomerId: customer.id,
        reviewedAt: new Date(),
        reviewedById: params.userId,
      },
    }),
    prisma.bdCustomerDocument.updateMany({
      where: { registrationId: params.registrationId, customerId: null },
      data: { customerId: customer.id },
    }),
    prisma.auditLog.create({
      data: {
        userId: params.userId,
        userName: params.userName || "BD User",
        action: "APPROVE_CUSTOMER_REGISTRATION",
        details: `Approved Customer Registration ${registration.registrationNo} -> Created Customer ${customer.customerCode} (${customer.legalName})`,
      },
    }),
  ])

  return { customer, registration: updated }
}
