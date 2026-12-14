export const IEML_DOC_META = {
  companyName: "BUBBLESO2 SDN BHD",
  addressLines: [
    "KOMPLEKS AL-AMMAR",
    "KG KANCHONG",
    "71200, RANTAU",
    "NEGERI SEMBILAN",
  ],
  title: "INSTRUMENT MASTER LIST",
  recNo: "SGMP/10/IEML",
  issueNo: "6/2/2023",
  revNo: "0",
  effectiveDate: "15/2/2023",
} as const

export const IEML_TABLE_HEADERS = [
  "Sr No",
  "Instrument/Equipment Name",
  "Model",
  "Location",
  "Qualification Status",
  "Operation and calibration SOP",
  "History Card",
  "Update in External Calibration Schedule",
] as const

export const QUALIFICATION_STATUS_PRESETS = [
  "Qualified",
  "Not Qualified",
  "In Progress",
  "IQ / OQ / PQ Completed",
  "N/A",
] as const

export const HISTORY_CARD_PRESETS = [
  "Available",
  "Updated",
  "Pending",
  "N/A",
] as const

export const EXTERNAL_CAL_UPDATE_PRESETS = [
  "Yes",
  "No",
  "Updated",
  "Pending",
  "N/A",
] as const

export interface IEMLRowInput {
  srNo?: number | null
  instrumentEquipmentName: string
  model?: string
  location?: string
  qualificationStatus?: string
  operationCalibrationSop?: string
  historyCard?: string
  updateExternalCalibrationSchedule?: string
}
