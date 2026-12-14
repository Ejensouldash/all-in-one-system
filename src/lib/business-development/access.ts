import { getAccessInfo, hasAnyModule, type AccessInfo } from "@/lib/access"

export const BD_MODULES = {
  dashboard: "BD_DASHBOARD",
  customersFiling: "BD_CUSTOMERS_FILING",
  orderTracking: "BD_ORDER_TRACKING",
  orderUploadManage: "BD_ORDER_UPLOAD_MANAGE",
  quotations: "BD_QUOTATIONS",
  advanceClaimSubmit: "BD_ADVANCE_CLAIM_SUBMIT",
  adminCheck: "BD_ADMIN_CHECK",
  approverHod: "BD_APPROVER_HOD",
  approverCoo: "BD_APPROVER_COO",
  approverHr: "BD_APPROVER_HR",
  approverFinance: "BD_APPROVER_FINANCE",
  approverMd: "BD_APPROVER_MD",
} as const

export const ALL_BD_MODULES: string[] = Object.values(BD_MODULES)

export const BD_APPROVER_MODULES: string[] = [
  BD_MODULES.adminCheck,
  BD_MODULES.approverHod,
  BD_MODULES.approverCoo,
  BD_MODULES.approverHr,
  BD_MODULES.approverFinance,
  BD_MODULES.approverMd,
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

export function canAccessBdQuotations(access: AccessInfo | null): boolean {
  if (!access) return false
  return (
    access.isSuperAdmin ||
    hasAnyModule(access, [
      BD_MODULES.quotations,
      BD_MODULES.adminCheck,
      BD_MODULES.approverHod,
    ])
  )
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
