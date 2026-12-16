import { getAccessInfo, hasAnyModule, type AccessInfo } from "@/lib/access"

export const BD_MODULES = {
  dashboard: "BD_DASHBOARD",
  customersFiling: "BD_CUSTOMERS_FILING",
  orderTracking: "BD_ORDER_TRACKING",
  orderUploadManage: "BD_ORDER_UPLOAD_MANAGE",
  // Petty Cash took over the quotation generator's slot. The stored id is unchanged so everyone who had
  // that access keeps it without an update to their user record.
  pettyCash: "BD_QUOTATIONS",
  advanceClaimSubmit: "BD_ADVANCE_CLAIM_SUBMIT",
  adminCheck: "BD_ADMIN_CHECK",
  approverHod: "BD_APPROVER_HOD",
  approverCoo: "BD_APPROVER_COO",
  approverHr: "BD_APPROVER_HR",
  approverFinance: "BD_APPROVER_FINANCE",
  approverMd: "BD_APPROVER_MD",
  carManage: "BD_CAR_MANAGE",
  // BD x SOD x LNW
  poSubmit: "BD_PO_SUBMIT",
  poManage: "BD_PO_MANAGE",
  soUpload: "BD_SO_UPLOAD",
  expediteRequest: "BD_EXPEDITE_REQUEST",
  expediteSod: "BD_EXPEDITE_SOD",
  kpiSubmit: "BD_KPI_SUBMIT",
  kpiAdministrative: "BD_KPI_ADMINISTRATIVE",
  kpiEvaluator: "BD_KPI_EVALUATOR",
  // Credit Control: weekly Debtors Aging upload, follow-ups, credit limits.
  creditControl: "BD_CREDIT_CONTROL",
} as const

/**
 * SOD staff get these to upload Sales Orders and answer expedite requests. Like car admins they are not
 * BD staff, so these alone do not open the BD dashboard and its claim and advance figures.
 */
const BD_NON_DASHBOARD_MODULES = ["BD_CAR_MANAGE", "BD_SO_UPLOAD", "BD_EXPEDITE_SOD"] as const

/**
 * Modules that open the BD dashboard. Car admins are left out on purpose: the dashboard shows claim and
 * advance amounts, and looking after car keys does not need those.
 */
export const ALL_BD_MODULES: string[] = Object.values(BD_MODULES).filter(
  (id) => !(BD_NON_DASHBOARD_MODULES as readonly string[]).includes(id),
)

export const BD_APPROVER_MODULES: string[] = [
  BD_MODULES.adminCheck,
  BD_MODULES.approverHod,
  BD_MODULES.approverCoo,
  BD_MODULES.approverHr,
  BD_MODULES.approverFinance,
  BD_MODULES.approverMd,
]

const PETTY_CASH_REVIEW_MODULES: string[] = [
  BD_MODULES.adminCheck,
  BD_MODULES.approverHod,
  BD_MODULES.approverFinance,
]

export async function getBdAccess() {
  const access = await getAccessInfo()
  if (!access) return null
  if (access.isSuperAdmin || hasAnyModule(access, ALL_BD_MODULES)) {
    return access
  }
  return null
}

export function canViewBdDashboard(access: AccessInfo | null): boolean {
  if (!access) return false
  return access.isSuperAdmin || hasAnyModule(access, ALL_BD_MODULES)
}

export function canAccessBdCustomers(access: AccessInfo | null): boolean {
  if (!access) return false
  return (
    access.isSuperAdmin ||
    hasAnyModule(access, [
      BD_MODULES.customersFiling,
      BD_MODULES.adminCheck,
      BD_MODULES.approverHod,
      "SALES_ORDERING_CUSTOMERS",
      "SALES_ORDERING_CUSTOMERS_MANAGE",
      "SALES_ORDERING",
    ])
  )
}

export function canAccessBdTracking(access: AccessInfo | null): boolean {
  if (!access) return false
  return (
    access.isSuperAdmin ||
    hasAnyModule(access, [
      BD_MODULES.orderTracking,
      BD_MODULES.orderUploadManage,
      BD_MODULES.adminCheck,
      BD_MODULES.approverHod,
      "SALES_ORDERING_ORDERS",
      "SALES_ORDERING_DOCUMENTS",
      "SALES_ORDERING",
    ])
  )
}

export function canManageBdOrderTracking(access: AccessInfo | null): boolean {
  if (!access) return false
  return (
    access.isSuperAdmin ||
    hasAnyModule(access, [
      BD_MODULES.orderUploadManage,
      BD_MODULES.adminCheck,
      "SALES_ORDERING_DOCUMENT_MANAGE",
      "SALES_ORDERING_ORDERS",
    ])
  )
}

export function canAccessBdPettyCash(access: AccessInfo | null): boolean {
  if (!access) return false
  return hasAnyModule(access, [BD_MODULES.pettyCash, ...PETTY_CASH_REVIEW_MODULES])
}

/** Sees everyone's petty cash requests. Other staff see their own. */
export function canReviewBdPettyCash(access: AccessInfo | null): boolean {
  if (!access) return false
  return hasAnyModule(access, PETTY_CASH_REVIEW_MODULES)
}

export function canAccessBdAdvances(access: AccessInfo | null): boolean {
  if (!access) return false
  return (
    access.isSuperAdmin ||
    hasAnyModule(access, [
      BD_MODULES.advanceClaimSubmit,
      BD_MODULES.adminCheck,
      BD_MODULES.approverHod,
      BD_MODULES.approverCoo,
      BD_MODULES.approverFinance,
    ])
  )
}

export function canAccessBdClaims(access: AccessInfo | null): boolean {
  if (!access) return false
  return (
    access.isSuperAdmin ||
    hasAnyModule(access, [
      BD_MODULES.advanceClaimSubmit,
      BD_MODULES.adminCheck,
      BD_MODULES.approverHod,
      BD_MODULES.approverHr,
      BD_MODULES.approverFinance,
      BD_MODULES.approverMd,
    ])
  )
}

export function canManageBdCars(access: AccessInfo | null): boolean {
  return hasBdRole(access, "carManage")
}

export function hasBdRole(access: AccessInfo | null, moduleKey: keyof typeof BD_MODULES): boolean {
  if (!access) return false
  return access.isSuperAdmin || access.modules.includes(BD_MODULES[moduleKey])
}

export function canManageBdCustomerOnboarding(access: AccessInfo | null): boolean {
  return canAccessBdCustomers(access)
}

export function canApproveBdCustomerRegistration(access: AccessInfo | null): boolean {
  if (!access) return false
  return (
    access.isSuperAdmin ||
    hasAnyModule(access, [
      BD_MODULES.customersFiling,
      BD_MODULES.adminCheck,
      BD_MODULES.approverHod,
      "SALES_ORDERING_CUSTOMERS_MANAGE",
      "SALES_ORDERING_CUSTOMERS",
      "SALES_ORDERING",
    ])
  )
}

export function canManageBdNotifications(access: AccessInfo | null): boolean {
  if (!access) return false
  return (
    access.isSuperAdmin ||
    hasAnyModule(access, [
      BD_MODULES.adminCheck,
      BD_MODULES.approverHod,
    ])
  )
}

// ---------------------------------------------------------------------------------------------
// BD x SOD x LNW
// ---------------------------------------------------------------------------------------------

/** Guided PO Submission: BD staff upload POs, SOD uploads SOs, everyone else with access views. */
export function canAccessBdPoSubmission(access: AccessInfo | null): boolean {
  if (!access) return false
  return (
    access.isSuperAdmin ||
    hasAnyModule(access, [
      BD_MODULES.poSubmit,
      BD_MODULES.poManage,
      BD_MODULES.soUpload,
      BD_MODULES.orderTracking,
      BD_MODULES.orderUploadManage,
      BD_MODULES.adminCheck,
      BD_MODULES.approverHod,
    ])
  )
}

export function canSubmitBdPo(access: AccessInfo | null): boolean {
  if (!access) return false
  return access.isSuperAdmin || hasAnyModule(access, [BD_MODULES.poSubmit, BD_MODULES.adminCheck])
}

/** Dedicated module access for renaming and deleting submitted PO / SO files. */
export function canManageBdPoSubmissions(access: AccessInfo | null): boolean {
  if (!access) return false
  return access.isSuperAdmin || access.modules.includes(BD_MODULES.poManage)
}

/** Sales Orders are uploaded by SOD only. BD can open and download them but never upload or remove. */
export function canUploadBdSo(access: AccessInfo | null): boolean {
  if (!access) return false
  return access.isSuperAdmin || access.modules.includes(BD_MODULES.soUpload)
}

export function canAccessBdExpedite(access: AccessInfo | null): boolean {
  if (!access) return false
  return (
    access.isSuperAdmin ||
    hasAnyModule(access, [
      BD_MODULES.expediteRequest,
      BD_MODULES.expediteSod,
      BD_MODULES.adminCheck,
      BD_MODULES.approverHod,
    ])
  )
}

export function canRequestBdExpedite(access: AccessInfo | null): boolean {
  if (!access) return false
  return access.isSuperAdmin || hasAnyModule(access, [BD_MODULES.expediteRequest, BD_MODULES.adminCheck])
}

/** Only SOD may set one of the three official expedite statuses. */
export function canDecideBdExpedite(access: AccessInfo | null): boolean {
  if (!access) return false
  return access.isSuperAdmin || access.modules.includes(BD_MODULES.expediteSod)
}

export function canAccessBdKpi(access: AccessInfo | null): boolean {
  if (!access) return false
  return (
    access.isSuperAdmin ||
    hasAnyModule(access, [
      BD_MODULES.kpiSubmit,
      BD_MODULES.kpiAdministrative,
      BD_MODULES.kpiEvaluator,
      BD_MODULES.approverHod,
    ])
  )
}

export function canSubmitBdKpi(access: AccessInfo | null): boolean {
  if (!access) return false
  return access.isSuperAdmin || hasAnyModule(access, [BD_MODULES.kpiSubmit, BD_MODULES.kpiAdministrative])
}

/** Purpose 4 (Administrative) is reserved for Nur Adila and Nur Syazwani, who hold this module. */
export function canSubmitBdKpiAdministrative(access: AccessInfo | null): boolean {
  if (!access) return false
  return access.isSuperAdmin || access.modules.includes(BD_MODULES.kpiAdministrative)
}

export function canEvaluateBdKpi(access: AccessInfo | null): boolean {
  if (!access) return false
  return access.isSuperAdmin || access.modules.includes(BD_MODULES.kpiEvaluator)
}

/** BD only: the credit control team, BD Admin and HOD upload the aging and key in follow-ups. */
export function canAccessBdCreditControl(access: AccessInfo | null): boolean {
  if (!access) return false
  return (
    access.isSuperAdmin ||
    hasAnyModule(access, [BD_MODULES.creditControl, BD_MODULES.adminCheck, BD_MODULES.approverHod])
  )
}

/** Short role label stored with every activity log entry. */
export function describeBdActorRole(access: AccessInfo): string {
  if (access.isSuperAdmin) return "Superadmin"
  const labels: [string, string][] = [
    [BD_MODULES.expediteSod, "SOD"],
    [BD_MODULES.soUpload, "SOD"],
    [BD_MODULES.kpiEvaluator, "Evaluator"],
    [BD_MODULES.approverHod, "BD HOD"],
    [BD_MODULES.adminCheck, "BD Admin"],
  ]
  for (const [moduleId, label] of labels) if (access.modules.includes(moduleId)) return label
  return "BD Team"
}
