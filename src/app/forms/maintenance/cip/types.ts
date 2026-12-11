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

export const CIP_CHECKLIST_TEMPLATE: ReadonlyArray<{ no: number; activity: string }> = [
  { no: 1, activity: "Pre-rinse with clean and 60 °C water" },
  { no: 2, activity: "Prepare cleaning chemical" },
  { no: 3, activity: "Circulate cleaning solution" },
  { no: 4, activity: "Drain cleaning solution" },
  { no: 5, activity: "Rinse with clean and 60°C water" },
  { no: 6, activity: "Final rinse" },
  { no: 7, activity: "Final visual inspection" },
]

export const CIP_PARAMETER_FIELDS: ReadonlyArray<{
  key: keyof CIPCleaningParameters
  label: string
  placeholder: string
}> = [
  { key: "chemicalNames", label: "Cleaning Chemical Name", placeholder: "e.g. Caustic / QUAT" },
  { key: "chemicalConcentrations", label: "Chemical Concentration", placeholder: "e.g. 1.5% / 200 ppm" },
  { key: "waterTemperatures", label: "Water Temperature (°C)", placeholder: "e.g. 60" },
  { key: "circulationTimes", label: "Circulation Time (minutes)", placeholder: "e.g. 30" },
]

export const CIP_QC_TEMPLATE: ReadonlyArray<{
  no: number
  inspection: string
  criteria: string
}> = [
  { no: 1, inspection: "Final rinse pH", criteria: "Within approved range" },
  { no: 2, inspection: "Water taste and smell", criteria: "No abnormal taste and smell" },
  { no: 3, inspection: "QUAT residue", criteria: "Within approved limit" },
  { no: 4, inspection: "Visual inspection", criteria: "No visible dirt or residues" },
]

export const CIP_IMPORTANT_QC_NOTES: ReadonlyArray<{ label: string; text: string }> = [
  {
    label: "pH",
    text: "Compare the final rinse water against the approved reference water or established acceptance range.",
  },
  {
    label: "Taste",
    text: "Check for abnormal chemical, detergent or sanitiser taste. Use an approved sensory assessment procedure and never taste water suspected of chemical contamination.",
  },
  {
    label: "QUAT",
    text: "Test using a suitable QUAT test kit and record the reading.",
  },
  {
    label: "Release",
    text: "All QC checks must pass before the equipment is released for production.",
  },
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
    chemicalNames: ["", "", "", ""],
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
