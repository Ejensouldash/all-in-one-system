/**
 * Shared rules for editing GMP records from the GMP Reports pages ("Edit Mode").
 * Imported by the server action (validation) and by the client editor (rendering), so both
 * agree on which fields are editable.
 */

/** Report formType -> Prisma client delegate. Virtual reports (STF, DFGDR, pallet ledger) are not here. */
export const GMP_REPORT_EDIT_MODELS: Record<string, string> = {
  lighting: "maintenanceLighting",
  "finished-goods": "maintenanceFinishedGoods",
  "waste-management": "maintenanceWasteManagement",
  "waste-disposal": "maintenanceWasteDisposal",
  "food-handler": "maintenanceFoodHandler",
  "chemical-control": "maintenanceChemical",
  cleaning: "maintenanceCleaning",
  cip: "maintenanceCIP",
  "maintenance-record": "maintenanceEquipmentRecord",
  pmir: "maintenancePreventiveInspection",
  pmr: "maintenancePreventiveRecord",
  fbsr: "maintenanceFiltrationBackwash",
  mgl: "productionGlassLog",
  mgb: "productionGlassBreakage",
  mwl: "productionWoodLog",
  mwb: "productionWoodBreakage",
  mpl: "productionPlasticLog",
  mpb: "productionPlasticBreakage",
  lfcr: "productionLightingFixture",
  ivvi: "securityIncomingVehicle",
  vchif: "securityVehicleHygiene",
  dqip: "maintenanceDQIP",
  qcdr: "maintenanceQCDR",
  fpir: "maintenanceFPIR",
  wqtr: "maintenanceWQTR",
  sef: "maintenanceSEF",
  pcs: "maintenancePestControlSchedule",
  pcdm: "maintenancePestControlDaily",
  ftdm: "maintenanceFlyTrapDaily",
  fuv: "maintenanceHazardProcessControl",
  "uv-machine-3-in-1": "productionUVMachineChecklist",
  ieml: "productionInstrumentMasterList",
  excs: "productionExternalCalibrationSchedule",
  mer: "maintenanceMonitoringEquipment",
  "retention-sample": "retentionSampleRecord",
  "product-recall": "productRecall",
  "well-flowrate": "productionWellFlowrate",
  "water-quality-ro": "productionWaterQualityRO",
}

/** Column type info sent to the editor (from the Prisma schema). */
export type GmpEditFieldMeta = {
  type: string
  required: boolean
  enumValues?: string[]
}

export function isGmpReportEditable(formType: string) {
  return formType in GMP_REPORT_EDIT_MODELS
}

/**
 * Fields that are never edited from a report: identity, timestamps, the lock flag, and every
 * verifier / approver / signature field, so an approval stays exactly as it was signed.
 */
export function isProtectedGmpEditKey(key: string) {
  if (["id", "date", "createdAt", "updatedAt", "isLocked", "userId", "steamGenerator"].includes(key)) return true
  if (/^verified/i.test(key) || /^approved/i.test(key)) return true
  if (/signature/i.test(key) || /Sig\d/.test(key) || /^sign/i.test(key)) return true
  if (/Id$/.test(key) || /Ids$/.test(key)) return true
  return false
}

/** Top-level operator fields that must match the GMP staff roster (or keep their legacy value). */
export function isGmpStaffEditKey(key: string) {
  return /^(checkedBy|performedBy|doneBy|cleanedBy|picName|line[12]Pic)/.test(key)
}

const ENUM_SETS: { keys?: RegExp; options: string[] }[] = [
  { keys: /^overallResult$/, options: ["PASS", "FAIL_SUSPECT"] },
  { keys: /^action$/, options: ["RECOMMEND_QA_RELEASE", "CONTINUE_QC_HOLD"] },
  { keys: /^(appearance|odour|taste)$/, options: ["NORMAL", "ABNORMAL"] },
  { keys: /^(status|overallQcResult)$/, options: ["PASS", "FAIL"] },
  { keys: /^condition$/, options: ["OKAY", "NOT_OKAY"] },
  { options: ["GOOD", "NOT_GOOD"] },
]

/** Fixed choices for a string field, when the form itself only offers a fixed set. */
export function getGmpEnumOptions(key: string, value: unknown): string[] | null {
  if (typeof value !== "string") return null
  for (const set of ENUM_SETS) {
    if (set.keys && !set.keys.test(key)) continue
    if (set.options.includes(value)) return set.options
  }
  return null
}

const LABEL_OVERRIDES: Record<string, string> = {
  noJewellery: "No Jewellery",
  cleanUniform: "Clean Uniform",
  hold72HoursCompleted: "72-Hour Hold Completed",
  sampleNo: "Sample No",
  batchNo: "Batch No",
  remarks: "Remarks",
  uvMachine: "UV Machine",
  uvMachineRinsing: "UV Machine Rinsing",
  uvMachineFilling: "UV Machine Filling",
  well: "Well",
}

export function gmpFieldLabel(key: string) {
  if (LABEL_OVERRIDES[key]) return LABEL_OVERRIDES[key]
  const spaced = key
    .replace(/([a-z])([A-Z0-9])/g, "$1 $2")
    .replace(/([0-9])([A-Za-z])/g, "$1 $2")
    .replace(/_/g, " ")
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}
