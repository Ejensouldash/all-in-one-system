import { cache } from "react"
import { unstable_cache, revalidateTag } from "next/cache"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"

// Dedupes auth() across every call within a single request's render tree.
export const getSession = cache(async () => auth())

// All module IDs that grant entry to some part of the /forms tree.
export const FORM_MODULES = [
  "FORMS",
  "WAREHOUSE",
  "GMP_FORMS",
  "GMP_REPORTS",
  "GMP_SUMMARY",
  "MAINTENANCE_FORMS",
  "MAINTENANCE_DASHBOARD",
  "MAINTENANCE_REPORTS",
  "MAINTENANCE_SUMMARY",
  "PRODUCTION_STOCK",
  "PRODUCT_HOLD_RELEASE",
  "TRANSFER_IN_HISTORY",
  "DATABASE_MANAGER",
  "HANDOVER",
  "SALES_ORDERING",
  "SALES_ORDERING_DASHBOARD",
  "SALES_ORDERING_CUSTOMERS",
  "SALES_ORDERING_DOCUMENTS",
  "SALES_ORDERING_INTAKE",
  "SALES_ORDERING_CREDIT_CHECK",
  "SALES_ORDERING_ORDERS",
  "SALES_ORDERING_CUSTOMERS_MANAGE",
  "SALES_ORDERING_DOCUMENT_MANAGE",
  "GATEPASS_REQUESTER",
  "WAREHOUSE_GATEPASS",
  "SECURITY_GATEPASS",
  "PALLET_LEDGER",
  // Production staff who take raw material off the warehouse rack themselves. Grants the Daily
  // Raw Material screens only — not the rest of the warehouse module.
  "RAW_MATERIAL_WITHDRAWAL",
  "RETENTION_SAMPLE_MANAGE",
  "MAINTENANCE_TICKETS_MANAGE",
  "MAINTENANCE_INVENTORY_EDIT",
  "MAINTENANCE_ASSETS",
  "MAINTENANCE_TECHNICIAN",
  "NRHO_PROJECT",
  "NRHO_PROJECT_VIEW",
  "NRHO_PROJECT_MANAGE",
  "NRHO_PROJECT_BQ",
  "NRHO_PROJECT_TIMELINE",
  "NRHO_PROJECT_FINANCIAL",
  "NRHO_PROJECT_BLUEPRINTS",
  "NRHO_PROJECT_APPROVALS",
]

export const NRHO_PROJECT_MODULES = [
  "NRHO_PROJECT",
  "NRHO_PROJECT_VIEW",
  "NRHO_PROJECT_MANAGE",
  "NRHO_PROJECT_BQ",
  "NRHO_PROJECT_TIMELINE",
  "NRHO_PROJECT_FINANCIAL",
  "NRHO_PROJECT_BLUEPRINTS",
  "NRHO_PROJECT_APPROVALS",
]

export type AccessInfo = {
  userId: string
  role: string
  isSuperAdmin: boolean
  modules: string[]
  branchName: string | null
  unitId: string | null
  unitName: string | null
  name: string | null
  signatureUrl: string | null
}

const USER_ACCESS_CACHE_TAG = "user-access"

async function fetchDbUserAccess(userId: string) {
  return prisma.user.findUnique({
    where: { id: userId },
    select: {
      name: true,
      role: true,
      modules: true,
      unitId: true,
      signatureUrl: true,
      branch: { select: { name: true } },
      unit: { select: { name: true } },
    },
  })
}

function getCachedDbUserAccess(userId: string) {
  return unstable_cache(
    () => fetchDbUserAccess(userId),
    ["user-access-v1", userId],
    {
      revalidate: 300,
      tags: [USER_ACCESS_CACHE_TAG, `${USER_ACCESS_CACHE_TAG}:${userId}`],
    }
  )()
}

/**
 * Invalidates cached user access immediately when an admin edits a user's
 * role, modules, branch/unit, or profile/signature.
 */
export function invalidateUserAccessCache(userId?: string) {
  if (userId) {
    revalidateTag(`${USER_ACCESS_CACHE_TAG}:${userId}`, { expire: 0 })
  } else {
    revalidateTag(USER_ACCESS_CACHE_TAG, { expire: 0 })
  }
}

// Module access MUST be read from the DB (not stale login-time JWT),
// cached cross-request for 5 minutes and busted immediately via
// invalidateUserAccessCache() whenever an admin edits user permissions.
//
// Also wrapped in React cache() so nested layouts/pages within a single
// request share one lookup without repeating it down the render tree.
export const getAccessInfo = cache(async (): Promise<AccessInfo | null> => {
  const session = await getSession()
  if (!session?.user?.id) return null

  const dbUser = await getCachedDbUserAccess(session.user.id)

  const isSuperAdmin =
    dbUser?.role === "SUPERADMIN" ||
    dbUser?.unit?.name === "Information Technology" ||
    session.user.role === "SUPERADMIN"

  return {
    userId: session.user.id,
    role: dbUser?.role || session.user.role,
    isSuperAdmin,
    modules: dbUser?.modules || [],
    branchName: dbUser?.branch?.name || (session.user as any).branchName || null,
    unitId: dbUser?.unitId || null,
    unitName: dbUser?.unit?.name || (session.user as any).unitName || null,
    name: dbUser?.name || session.user.name || null,
    signatureUrl: dbUser?.signatureUrl || null,
  }
})

export function hasAnyModule(access: AccessInfo, required: string[]): boolean {
  return access.isSuperAdmin || required.some(m => access.modules.includes(m))
}

export const CUSTOMER_CARE_MODULES = [
  "CUSTOMER_CARE_VIEW",
  "CUSTOMER_CARE_MANAGE",
]

export function canViewCustomerCare(access: AccessInfo | null): boolean {
  if (!access) return false
  return access.isSuperAdmin || hasAnyModule(access, CUSTOMER_CARE_MODULES)
}

export function canManageCustomerCare(access: AccessInfo | null): boolean {
  if (!access) return false
  return access.isSuperAdmin || access.modules.includes("CUSTOMER_CARE_MANAGE")
}

export const MARKETING_MODULES = [
  "MARKETING_FORMS",
  "MARKETING_ASSETS",
  "MARKETING_INVENTORY",
  "MARKETING_EVENTS",
  "MARKETING_VIDEO_DESIGN",
  "MARKETING_EVENTS_EDIT",
]

export function canAccessMarketing(access: AccessInfo | null): boolean {
  if (!access) return false
  return access.isSuperAdmin || hasAnyModule(access, MARKETING_MODULES)
}

export function canAccessMarketingForms(access: AccessInfo | null): boolean {
  if (!access) return false
  return access.isSuperAdmin || access.modules.includes("MARKETING_FORMS")
}

export function canAccessMarketingAssets(access: AccessInfo | null): boolean {
  if (!access) return false
  return access.isSuperAdmin || access.modules.includes("MARKETING_ASSETS")
}

export function canAccessMarketingInventory(access: AccessInfo | null): boolean {
  if (!access) return false
  return access.isSuperAdmin || access.modules.includes("MARKETING_INVENTORY")
}

export function canAccessMarketingEvents(access: AccessInfo | null): boolean {
  if (!access) return false
  return access.isSuperAdmin || access.modules.includes("MARKETING_EVENTS")
}

export function canAccessMarketingVideoDesign(access: AccessInfo | null): boolean {
  if (!access) return false
  return access.isSuperAdmin || access.modules.includes("MARKETING_VIDEO_DESIGN")
}

export function canEditMarketingEvents(access: AccessInfo | null): boolean {
  if (!access) return false
  return access.isSuperAdmin || access.modules.includes("MARKETING_EVENTS_EDIT")
}

/**
 * Dedicated permission for the Post-Event Report budget cap (15% success-rate component).
 * Grants no other marketing capability: the user still needs MARKETING_EVENTS to open the
 * events page. Superadmins always pass.
 */
export const MARKETING_EVENT_BUDGET_MODULE = "MARKETING_EVENTS_BUDGET"

export function canSetMarketingEventBudget(access: AccessInfo | null): boolean {
  if (!access) return false
  return access.isSuperAdmin || access.modules.includes(MARKETING_EVENT_BUDGET_MODULE)
}

/**
 * Dedicated permission for approving submitted Post-Event Reports (HOD action).
 * Grants no other marketing capability: the user still needs MARKETING_EVENTS to open the
 * events page. Superadmins always pass.
 */
export const MARKETING_EVENT_REPORT_APPROVE_MODULE = "MARKETING_EVENTS_REPORT_APPROVE"

export function canApproveMarketingEventReport(access: AccessInfo | null): boolean {
  if (!access) return false
  return access.isSuperAdmin || access.modules.includes(MARKETING_EVENT_REPORT_APPROVE_MODULE)
}

export const CHATBOT_PRODUCTION_MODULE = "CHATBOT_PRODUCTION" 

export function canAccessProductionChatbot(access: AccessInfo | null): boolean {
  if (!access) return false
  return access.isSuperAdmin || access.modules.includes(CHATBOT_PRODUCTION_MODULE)
}

export const GMP_FORMS_MODULES = ["GMP_FORMS", "MAINTENANCE_FORMS"]
export const GMP_REPORTS_MODULES = ["GMP_REPORTS", "MAINTENANCE_REPORTS"]
export const GMP_SUMMARY_MODULES = ["GMP_SUMMARY", "MAINTENANCE_SUMMARY"]
export const GMP_ALL_MODULES = [
  ...GMP_FORMS_MODULES,
  ...GMP_REPORTS_MODULES,
  ...GMP_SUMMARY_MODULES,
  "RETENTION_SAMPLE_MANAGE",
  "PALLET_LEDGER",
]

export function canAccessGmpForms(access: AccessInfo | null): boolean {
  if (!access) return false
  return access.isSuperAdmin || hasAnyModule(access, GMP_FORMS_MODULES)
}

export function canAccessGmpReports(access: AccessInfo | null): boolean {
  if (!access) return false
  return access.isSuperAdmin || hasAnyModule(access, GMP_REPORTS_MODULES)
}

export function canAccessGmpSummary(access: AccessInfo | null): boolean {
  if (!access) return false
  return access.isSuperAdmin || hasAnyModule(access, GMP_SUMMARY_MODULES)
}

export const PROCUREMENT_MODULES = [
  "PROCUREMENT_REQUESTER",
  "PROCUREMENT_FINANCE",
]

export function canAccessProcurement(access: AccessInfo | null): boolean {
  if (!access) return false
  return access.isSuperAdmin || hasAnyModule(access, PROCUREMENT_MODULES)
}

export function canRequestProcurement(access: AccessInfo | null): boolean {
  if (!access) return false
  return access.isSuperAdmin || access.modules.includes("PROCUREMENT_REQUESTER") || access.modules.includes("PROCUREMENT_FINANCE")
}

export function canManageProcurementFinance(access: AccessInfo | null): boolean {
  if (!access) return false
  return access.isSuperAdmin || access.modules.includes("PROCUREMENT_FINANCE")
}

export const ASSETS_MODULE = "ASSETS"
export const ASSETS_SETTINGS_MODULE = "ASSETS_SETTINGS"
export const ASSETS_MODULES = [ASSETS_MODULE, ASSETS_SETTINGS_MODULE]

export function canAccessAssets(access: AccessInfo | null): boolean {
  if (!access) return false
  return access.isSuperAdmin || hasAnyModule(access, ASSETS_MODULES)
}

export function canManageAssetSettings(access: AccessInfo | null): boolean {
  if (!access) return false
  return access.isSuperAdmin || access.modules.includes(ASSETS_SETTINGS_MODULE)
}

export const EVENTS_MODULE = "EVENTS"

export function canAccessEvents(access: AccessInfo | null): boolean {
  if (!access) return false
  return access.isSuperAdmin || access.modules.includes(EVENTS_MODULE)
}

export const CORPORATE_MODULES = [
  "CORPORATE_VIEW",
  "CORPORATE_MANAGE",
]

export function canAccessCorporate(access: AccessInfo | null): boolean {
  if (!access) return false
  return access.isSuperAdmin || hasAnyModule(access, CORPORATE_MODULES)
}

export function canManageCorporate(access: AccessInfo | null): boolean {
  if (!access) return false
  return access.isSuperAdmin || access.modules.includes("CORPORATE_MANAGE")
}
