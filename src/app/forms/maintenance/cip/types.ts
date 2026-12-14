export interface CIPChecklistItem {
  no: number
  activity: string
  done: boolean
  remarks: string
}

export interface CIPCleaningParameters {
  chemicalNames: [string, string, string, string]
  chemicalConcentrations: [string, string, string, string]
  waterTemperatures: [string, string, string, string]
  circulationTimes: [string, string, string, string]
}

export type CIPQcStatus = "PASS" | "FAIL" | ""

export interface CIPQcVerificationItem {
  no: number
  inspection: string
  criteria: string
  actualResult: string
  status: CIPQcStatus
}

export type CIPOverallQcResult = "PASS" | "FAIL" | ""

export const CIP_DOCUMENT_META = {
  title: "CIP CLEANING RECORD",
  recNo: "SGMP/05/CIP",
  issueNo: "6/10/2026",
  revNo: "0",
  effectiveDate: "6/10/2026",
} as const

export const CIP_PRODUCTION_LINE_PRESETS = [
  "LINE 1 (800ML)",
  "LINE 2 (425ML)",
  "RO / FILTRATION LINE",
  "RAW WATER SYSTEM",
] as const

export const CIP_CHEMICAL_NAMES: readonly [string, string, string, string] = [
  "Regime 2",
  "Process",
  "Sanitizer OX",
  "SF Sanitizer",
] as const

export const CIP_CHECKLIST_TEMPLATE: ReadonlyArray<{ no: number; activity: string }> = [
  { no: 1, activity: "Initial flush with RO water at 60°C (5–10 min)" },
  { no: 2, activity: "Alkaline cleaning (1–3%, 20–30 min)" },
  { no: 3, activity: "Rinse with RO water" },
  { no: 4, activity: "Acid cleaning (1–3%, 20–30 min)" },
  { no: 5, activity: "Rinse with RO water" },
  { no: 6, activity: "Sanitization with Sanitizer OX (0.3–0.5%, 20–30 min)" },
  { no: 7, activity: "Rinse with RO water" },
  { no: 8, activity: "Sanitization with SF Sanitizer (0.3–0.5%, 20–30 min)" },
  { no: 9, activity: "Final flush with RO water at 60°C" },
  { no: 10, activity: "Final QC inspection" },
]

export const CIP_PARAMETER_INPUT_FIELDS: ReadonlyArray<{
  key: Exclude<keyof CIPCleaningParameters, "chemicalNames">
  label: string
  placeholder: string
}> = [
  { key: "chemicalConcentrations", label: "Chemical Concentration", placeholder: "e.g. 1–3% / 0.3–0.5%" },
  { key: "waterTemperatures", label: "Water Temperature (°C)", placeholder: "e.g. 60" },
  { key: "circulationTimes", label: "Circulation Time (minutes)", placeholder: "e.g. 20–30" },
]

export const CIP_QC_TEMPLATE: ReadonlyArray<{
  no: number
  inspection: string
  criteria: string
}> = [
  { no: 1, inspection: "Final rinse pH", criteria: "Within approved range" },
  { no: 2, inspection: "Water taste and smell", criteria: "No abnormal taste and smell" },
  { no: 3, inspection: "QUAT residue", criteria: "Within approved limit" },
  { no: 4, inspection: "Visual inspection", criteria: "No visible chemical residue/contamination" },
]

export function createInitialCIPChecklist(): CIPChecklistItem[] {
  return CIP_CHECKLIST_TEMPLATE.map((item) => ({
    no: item.no,
    activity: item.activity,
    done: false,
    remarks: "",
  }))
}

export function createInitialCIPParameters(): CIPCleaningParameters {
  return {
    chemicalNames: [...CIP_CHEMICAL_NAMES] as [string, string, string, string],
    chemicalConcentrations: ["", "", "", ""],
    waterTemperatures: ["", "", "", ""],
    circulationTimes: ["", "", "", ""],
  }
}

export function createInitialCIPQcVerification(): CIPQcVerificationItem[] {
  return CIP_QC_TEMPLATE.map((item) => ({
    no: item.no,
    inspection: item.inspection,
    criteria: item.criteria,
    actualResult: "",
    status: "",
  }))
}
