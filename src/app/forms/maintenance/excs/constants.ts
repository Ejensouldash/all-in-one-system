export const EXCS_DOC_META = {
  companyName: "BUBBLESO2 SDN BHD",
  addressLines: [
    "KOMPLEKS AL-AMMAR",
    "KG KANCHONG",
    "71200, RANTAU",
    "NEGERI SEMBILAN",
  ],
  title: "EXTERNAL CALIBRATION SCHEDULE",
  recNo: "SGMP/10/ExCS",
  issueNo: "6/2/2023",
  revNo: "0",
  effectiveDate: "15/2/2023",
} as const

export const EXCS_FREQUENCY_PRESETS = [
  "Monthly",
  "Quarterly (3 Months)",
  "Half-Yearly (6 Months)",
  "Yearly (12 Months)",
  "Every 2 Years",
  "As Required",
] as const

export interface ExCSRowInput {
  srNo?: number | null
  instrumentEquipment: string
  thirdParty: string
  frequency: string
  tolerance?: string
  calibrationDueSign?: string
  calibrationDueDate?: string
}
