export const BD_COMPANY_ENTITIES = {
  BOMSB: {
    code: "BOMSB",
    legalName: "BUBBLES O2 MARKETING SDN BHD",
    registrationNo: "1456789-M",
    addressInline:
      "LOT 4494, 4495, 4498, 4499, KAWASAN PERINDUSTRIAN HALAL MIEL, KAMPUNG MERBAU SEMBILAN, 71400 PEDAS, NEGERI SEMBILAN",
    phone: "03 8922 9858 / 018 2295 235",
    email: "bd@bubbleso2.com",
  },
  BOSB: {
    code: "BOSB",
    legalName: "BUBBLES O2 SDN. BHD.",
    registrationNo: "1184139-H",
    addressInline:
      "LOT 4494, 4495, 4498, 4499, KAWASAN PERINDUSTRIAN HALAL MIEL, KAMPUNG MERBAU SEMBILAN, 71400 PEDAS, NEGERI SEMBILAN",
    phone: "03 8922 9858 / 018 2295 235",
    email: "finance@bubbleso2.com",
  },
} as const

export type BdCompanyEntityCode = keyof typeof BD_COMPANY_ENTITIES

export const BD_STANDARD_SKUS = [
  {
    sku: "B2O2-425-24",
    shortLabel: "425ML x 24",
    description: "BUBBLES O2 425ML (24 BOTTLE / CARTON)",
    uom: "CTN",
    defaultUnitPrice: 36.0,
  },
  {
    sku: "B2O2-425-6",
    shortLabel: "425ML x 6",
    description: "BUBBLES O2 425ML (6 BOTTLE / PACK)",
    uom: "PKT",
    defaultUnitPrice: 12.0,
  },
  {
    sku: "B2O2-800-20",
    shortLabel: "800ML x 20",
    description: "BUBBLES O2 800ML (20 BOTTLE / CARTON)",
    uom: "CTN",
    defaultUnitPrice: 45.0,
  },
  {
    sku: "B2O2-800-12",
    shortLabel: "800ML x 12",
    description: "BUBBLES O2 800ML (12 BOTTLE / CARTON)",
    uom: "CTN",
    defaultUnitPrice: 32.0,
  },
] as const

export const BD_DOCUMENT_CATEGORIES = [
  { id: "PERSONAL_DATA_SSM", label: "Personal Data / SSM", shortLabel: "SSM", group: "CUSTOMER" },
  { id: "BANK_HEADER", label: "Bank Header / Confirmation", shortLabel: "Bank", group: "CUSTOMER" },
  { id: "REGISTRATION", label: "Customer Registration", shortLabel: "Registration", group: "CUSTOMER" },
  { id: "PURCHASE_ORDER", label: "Purchase Order (PO)", shortLabel: "PO", group: "ORDERS" },
  { id: "SALES_ORDER", label: "UBS Sales Order (SO)", shortLabel: "SO", group: "ORDERS" },
  { id: "DELIVERY_ORDER", label: "Delivery Order (DO)", shortLabel: "DO", group: "ORDERS" },
  { id: "PAYMENT_TERMS", label: "Payment Terms", shortLabel: "Terms", group: "COMMERCIAL" },
  { id: "TTA", label: "Trading Term Account (TTA)", shortLabel: "TTA", group: "COMMERCIAL" },
  { id: "LED", label: "Digital LED Advertising", shortLabel: "LED", group: "COMMERCIAL" },
  { id: "QUOTATION", label: "Quotation", shortLabel: "Quotation", group: "COMMERCIAL" },
  { id: "ADVANCE_FORM", label: "Advance Form", shortLabel: "Advance", group: "ADMIN" },
  { id: "CLAIM_FORM", label: "Claim / TEV Form", shortLabel: "Claim", group: "ADMIN" },
  { id: "OTHER", label: "Other Supporting Doc", shortLabel: "Other", group: "OTHER" },
] as const

export const BD_ORDER_STATUSES = [
  { id: "PENDING", label: "Pending", badgeClass: "bg-slate-100 text-slate-700 border-slate-200" },
  { id: "IN_PRODUCTION", label: "In Production", badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  { id: "READY_FOR_COLLECTION", label: "Ready for Collection", badgeClass: "bg-cyan-50 text-cyan-700 border-cyan-200" },
  { id: "SCHEDULED_FOR_DELIVERY", label: "Scheduled for Delivery", badgeClass: "bg-sky-50 text-sky-700 border-sky-200" },
  { id: "PARTIALLY_DELIVERED", label: "Partially Delivered", badgeClass: "bg-amber-50 text-amber-800 border-amber-200" },
  { id: "FULLY_DELIVERED", label: "Fully Delivered", badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  { id: "ON_HOLD", label: "On Hold", badgeClass: "bg-rose-50 text-rose-700 border-rose-200" },
] as const

export const BD_CLAIM_CATEGORIES = [
  { id: "ENTERTAINMENT", label: "Entertainment" },
  { id: "MILEAGE", label: "Mileage" },
  { id: "HOTEL", label: "Hotel / Accommodation" },
  { id: "SITE_ALLOWANCE", label: "Site Allowance" },
  { id: "MEAL_ALLOWANCE", label: "Meal Allowance" },
  { id: "TELEPHONE", label: "Telephone / Subscription" },
  { id: "PURCHASE_OF_ITEMS", label: "Purchase of Items" },
  { id: "OTHERS_TOLL_PARKING_TAXI", label: "Others (Toll / Parking / Taxi)" },
] as const

const BD_CLOSED_STATUS_META: Record<string, { label: string; badgeClass: string }> = {
  DRAFT: { label: "Draft", badgeClass: "bg-slate-100 text-slate-700" },
  APPROVED: { label: "Approved", badgeClass: "bg-emerald-50 text-emerald-700" },
  PAID: { label: "Paid", badgeClass: "bg-emerald-50 text-emerald-700" },
  REJECTED: { label: "Rejected", badgeClass: "bg-rose-50 text-rose-700" },
  RETURNED_FOR_AMENDMENT: { label: "Returned to edit", badgeClass: "bg-blue-50 text-blue-700" },
}

export type BdStage = { status: string; label: string }

/** Advance: HOD → COO (only when samples are bought) → Finance. */
export function bdAdvanceStages(requiresCooApproval: boolean): BdStage[] {
  return [
    { status: "PENDING_HOD", label: "HOD" },
    ...(requiresCooApproval ? [{ status: "PENDING_COO", label: "COO" }] : []),
    { status: "PENDING_FINANCE", label: "Finance" },
  ]
}

/** Claim / TEV: the same four signatures as the ISO form, in order. */
export const BD_CLAIM_STAGES: BdStage[] = [
  { status: "PENDING_HOD", label: "HOD" },
  { status: "PENDING_HR", label: "HR" },
  { status: "PENDING_ACCOUNTANT", label: "Accountant" },
  { status: "PENDING_MD", label: "GM / MD" },
]

/** One status line for a request, e.g. "Waiting for HOD · 1 of 4". */
export function describeBdStatus(rawStatus: string, stages: BdStage[]): { label: string; badgeClass: string } {
  // Claims filed before the Admin Check stage was dropped are waiting for HOD.
  const status = rawStatus === "PENDING_ADMIN_CHECK" ? "PENDING_HOD" : rawStatus
  const index = stages.findIndex((stage) => stage.status === status)
  if (index >= 0) {
    return {
      label: `Waiting for ${stages[index].label} · ${index + 1} of ${stages.length}`,
      badgeClass: "bg-amber-50 text-amber-800",
    }
  }
  return (
    BD_CLOSED_STATUS_META[status] || {
      label: status.replace(/_/g, " "),
      badgeClass: "bg-slate-100 text-slate-700",
    }
  )
}

export const BD_NOTIFICATION_SETTING_KEYS = {
  masterEnabled: "BD_EMAIL_NOTIFICATIONS_ENABLED",
  notifyRequester: "BD_EMAIL_NOTIFY_REQUESTER",
} as const

export const BD_NOTIFICATION_RECORD_TYPES = [
  { id: "ALL", label: "All BD Forms", shortLabel: "All Forms", description: "Claims, Advances, Petty Cash, Car Requests, Credit Checks & Expedite Delivery" },
  { id: "CLAIM", label: "Claims & TEV Only", shortLabel: "Claims & TEV", description: "Staff Expense Claims & Team Event TEV" },
  { id: "ADVANCE", label: "Advance Requests Only", shortLabel: "Advances", description: "Staff & Event Advance Requests" },
  { id: "PETTY_CASH", label: "Petty Cash Only", shortLabel: "Petty Cash", description: "Petty Cash Reimbursement Requests" },
  { id: "CAR_REQUEST", label: "Car Requests Only", shortLabel: "Car Requests", description: "Company Car & Key Handover Requests" },
  { id: "CREDIT_CHECK", label: "Credit Check Rejected Only", shortLabel: "Credit Check", description: "Sales Ordering PO Credit Hold Rejections" },
  { id: "EXPEDITE", label: "Expedite Delivery Only", shortLabel: "Expedite", description: "New expedite requests and 3-day SOD late alerts" },
] as const

export type BdNotificationRecordType = (typeof BD_NOTIFICATION_RECORD_TYPES)[number]["id"]

export const BD_NOTIFICATION_STAGES = [
  { id: "ALL", label: "All Approval Stages", shortLabel: "All Stages", appliesTo: ["CLAIM", "ADVANCE", "PETTY_CASH", "CAR_REQUEST", "CREDIT_CHECK", "EXPEDITE"] as const },
  { id: "ADMIN_CHECK", label: "Admin Check", shortLabel: "Admin Check", appliesTo: ["CLAIM"] as const },
  { id: "HOD", label: "HOD Approval", shortLabel: "HOD", appliesTo: ["CLAIM", "ADVANCE", "PETTY_CASH"] as const },
  { id: "COO", label: "COO (Sample Allocation)", shortLabel: "COO", appliesTo: ["ADVANCE"] as const },
  { id: "HR", label: "HR Review", shortLabel: "HR", appliesTo: ["CLAIM"] as const },
  { id: "FINANCE", label: "Finance / Accountant", shortLabel: "Finance", appliesTo: ["CLAIM", "ADVANCE", "PETTY_CASH"] as const },
  { id: "MD", label: "GM / MD Final Approval", shortLabel: "GM / MD", appliesTo: ["CLAIM"] as const },
  { id: "CAR_ADMIN", label: "Car Admin (Key Handover)", shortLabel: "Car Admin", appliesTo: ["CAR_REQUEST"] as const },
  { id: "CREDIT_HOLD", label: "Credit Hold Alert", shortLabel: "Credit Hold", appliesTo: ["CREDIT_CHECK"] as const },
  { id: "SOD_URGENT", label: "SOD Urgent Queue (Expedite)", shortLabel: "SOD Urgent", appliesTo: ["EXPEDITE"] as const },
] as const

export type BdNotificationStage = (typeof BD_NOTIFICATION_STAGES)[number]["id"]

export const BD_OUTBOX_STAGE_LABELS: Record<string, string> = {
  ALL: "All Stages",
  ADMIN_CHECK: "Admin Check",
  HOD: "HOD Approval",
  COO: "COO (Sample)",
  HR: "HR Review",
  FINANCE: "Finance / Accountant",
  MD: "GM / MD Final",
  CAR_ADMIN: "Car Admin",
  CREDIT_HOLD: "Credit Hold Alert",
  SOD_URGENT: "SOD Urgent Queue",
  REQUESTER: "Requester Update",
  TEST: "Test Verification",
}

/**
 * Pure helper: Normalizes raw SKU or product description text into a canonical key for delivery matching.
 */
export function normalizeBdSku(sku?: string | null, description?: string | null): string {
  const combined = `${sku || ""} ${description || ""}`.toUpperCase()
  if (combined.includes("425") && (combined.includes("24") || !combined.includes("6"))) {
    return "B2O2-425-24"
  }
  if (combined.includes("425") && combined.includes("6")) {
    return "B2O2-425-6"
  }
  if (combined.includes("800") && combined.includes("20")) {
    return "B2O2-800-20"
  }
  if (combined.includes("800") && combined.includes("12")) {
    return "B2O2-800-12"
  }
  return (sku || description || "GENERAL").trim().toUpperCase().slice(0, 60)
}

export type OrderLineInput = {
  sku: string
  description: string
  uom?: string
  qtyOrdered: number
  unitPrice?: number | null
}

export type DeliveryLineInput = {
  sku: string
  description?: string
  qtyDelivered: number
}

/**
 * Pure helper: Reconciles ordered lines against all linked Delivery Order line items.
 */
export function computeOrderLineBalances(
  orderedLines: OrderLineInput[],
  deliveryLines: DeliveryLineInput[],
) {
  const deliveredBySku = new Map<string, number>()
  for (const dl of deliveryLines) {
    const key = normalizeBdSku(dl.sku, dl.description)
    deliveredBySku.set(key, Number(((deliveredBySku.get(key) || 0) + (Number(dl.qtyDelivered) || 0)).toFixed(3)))
  }

  const lines = orderedLines.map((ol) => {
    const key = normalizeBdSku(ol.sku, ol.description)
    const qtyOrdered = Math.max(0, Number(ol.qtyOrdered) || 0)
    const qtyDelivered = Math.max(0, deliveredBySku.get(key) || 0)
    const qtyBalance = Math.max(0, Number((qtyOrdered - qtyDelivered).toFixed(3)))
    return {
      ...ol,
      sku: key,
      uom: ol.uom || "CTN",
      qtyOrdered,
      qtyDelivered,
      qtyBalance,
    }
  })

  const totalOrdered = Number(lines.reduce((sum, l) => sum + l.qtyOrdered, 0).toFixed(3))
  const totalDelivered = Number(lines.reduce((sum, l) => sum + l.qtyDelivered, 0).toFixed(3))
  const totalBalance = Math.max(0, Number((totalOrdered - totalDelivered).toFixed(3)))

  return { lines, totalOrdered, totalDelivered, totalBalance }
}

/**
 * Pure helper: Derives PO delivery status from totals while preserving manual pre-delivery statuses.
 */
export function deriveBdOrderStatus(
  totalOrdered: number,
  totalDelivered: number,
  currentStatus: string = "PENDING",
): "PENDING" | "IN_PRODUCTION" | "READY_FOR_COLLECTION" | "SCHEDULED_FOR_DELIVERY" | "PARTIALLY_DELIVERED" | "FULLY_DELIVERED" | "ON_HOLD" {
  if (currentStatus === "ON_HOLD") return "ON_HOLD"
  if (totalOrdered > 0 && totalDelivered >= totalOrdered) return "FULLY_DELIVERED"
  if (totalDelivered > 0 && totalDelivered < totalOrdered) return "PARTIALLY_DELIVERED"
  if (
    currentStatus === "IN_PRODUCTION" ||
    currentStatus === "READY_FOR_COLLECTION" ||
    currentStatus === "SCHEDULED_FOR_DELIVERY"
  ) {
    return currentStatus
  }
  return "PENDING"
}

/**
 * Pure helper: Reconciles Claim expenses against Advance received (supports negative balance if staff owes refund).
 */
export function computeClaimReconciliation(
  expenseAmounts: number[],
  advanceClaimTotal: number,
) {
  const totalExpenses = Number(
    expenseAmounts.reduce((sum, v) => sum + (Number(v) || 0), 0).toFixed(2),
  )
  const advance = Number((Number(advanceClaimTotal) || 0).toFixed(2))
  const balanceToClaim = Number((totalExpenses - advance).toFixed(2))
  return { totalExpenses, advanceClaimTotal: advance, balanceToClaim }
}
