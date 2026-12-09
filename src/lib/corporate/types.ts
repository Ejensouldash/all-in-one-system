export type ExecutiveSeniorityValue =
  | "BOARD"
  | "C_SUITE"
  | "SENIOR_MANAGEMENT"
  | "DIRECTOR_HEAD"
  | "OFFICER"

export type ExecutiveStatusValue =
  | "ACTIVE"
  | "NEEDS_VERIFICATION"
  | "INACTIVE"

export type CorporateExtractionModeValue =
  | "AUTO_HYBRID"
  | "DIRECT_URL"
  | "WEB_SEARCH"
  | "MANUAL_ONLY"

export type CorporateSourceRoleValue =
  | "MANAGEMENT_TEAM"
  | "STAFF_DIRECTORY"
  | "ORG_CHART"
  | "GENERAL"

export type CorporateSyncStatusValue =
  | "RUNNING"
  | "SUCCESS"
  | "PARTIAL"
  | "FAILED"
  | "BLOCKED"

export interface ExtractedExecutiveCandidate {
  salutation?: string | null
  fullName: string
  designation: string
  division?: string | null
  seniority?: ExecutiveSeniorityValue | null
  email?: string | null
  phone?: string | null
  officeLocation?: string | null
  sourceUrl?: string | null
  confidence?: "HIGH" | "MEDIUM" | "LOW"
  sourceRole?: CorporateSourceRoleValue
}

export interface NormalizedExecutiveCandidate {
  salutation: string | null
  fullName: string
  normalizedName: string
  designation: string
  division: string | null
  seniority: ExecutiveSeniorityValue
  email: string | null
  phone: string | null
  officeLocation: string | null
  sourceUrl: string | null
  confidence: "HIGH" | "MEDIUM" | "LOW"
}

export const SENIORITY_LABELS: Record<ExecutiveSeniorityValue, string> = {
  BOARD: "Board / Chairman",
  C_SUITE: "C-Suite / Top Head",
  SENIOR_MANAGEMENT: "Senior Management",
  DIRECTOR_HEAD: "Director / Head of Div.",
  OFFICER: "Officer / Staff",
}

export const SENIORITY_ORDER: Record<ExecutiveSeniorityValue, number> = {
  BOARD: 1,
  C_SUITE: 2,
  SENIOR_MANAGEMENT: 3,
  DIRECTOR_HEAD: 4,
  OFFICER: 5,
}

export const CATEGORY_LABELS: Record<string, string> = {
  GOVERNMENT_AGENCY: "Government Agency",
  MINISTRY: "Ministry",
  BANK_DFI: "Bank / DFI",
  SPORTS_BODY: "Sports Body",
  STATE_AGENCY: "State Agency",
  GLC_CORPORATE: "GLC / Corporate",
  OTHER: "Other",
}

export const EXTRACTION_MODE_LABELS: Record<CorporateExtractionModeValue, string> = {
  AUTO_HYBRID: "Auto Hybrid (URL + AI Search)",
  DIRECT_URL: "Direct URL Only",
  WEB_SEARCH: "AI Web Search Grounding",
  MANUAL_ONLY: "Manual / Upload Only",
}

export const SOURCE_ROLE_LABELS: Record<CorporateSourceRoleValue, string> = {
  MANAGEMENT_TEAM: "Management Team",
  STAFF_DIRECTORY: "Staff Directory",
  ORG_CHART: "Org Chart",
  GENERAL: "General",
}
