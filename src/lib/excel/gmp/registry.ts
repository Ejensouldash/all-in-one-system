import ExcelJS from "exceljs"
import {
  buildChemicalControlSheet,
  buildDQIPSheet,
  buildFinishedGoodsSheet,
  buildFPIRSheet,
  buildFTDMSheet,
  buildPCDMSheet,
  buildPCSSheet,
  buildProductRecallSheet,
  buildQCDRSheet,
  buildRetentionSampleSheet,
  buildSEFSheet,
  buildWQTRSheet,
} from "./qcBuilders"
import {
  buildCCLRSheet,
  buildCIPSheet,
  buildCleaningSheet,
  buildDfgdrSheet,
  buildExCSSheet,
  buildFoodHandlerSheet,
  buildFUVSheet,
  buildIEMLSheet,
  buildLFCRSheet,
  buildMGBSheet,
  buildMGLSheet,
  buildMPBSheet,
  buildMPLSheet,
  buildMWBSheet,
  buildMWLSheet,
  buildStfSheet,
  buildUVMachineSheet,
  buildWasteDisposalSheet,
  buildWasteManagementSheet,
  buildWaterQualityROSheet,
  buildWellFlowrateSheet,
} from "./productionBuilders"
import {
  buildFBSRSheet,
  buildLightingSheet,
  buildMaintenanceRecordSheet,
  buildMERSheet,
  buildPMIRSheet,
  buildPMRSheet,
} from "./maintenanceBuilders"
import {
  buildDRMWSheet,
  buildIVVISheet,
  buildMTFSheet,
  buildPalletTransferSheet,
  buildRMIRWSheet,
  buildVCHIFSheet,
} from "./securityAndLogisticsBuilders"
import {
  addOfficialGmpHeader,
  addTableHeaders,
  addTableRows,
  finalizeGmpSheet,
  periodLabel,
  type GmpExportFilter,
  type GmpSheetBuildResult,
} from "./gmpExcelBase"

export type GmpExcelEntry = {
  formType: string
  code: string
  title: string
  category: "LOGISTICS" | "QC" | "PRODUCTION" | "MAINTENANCE" | "SECURITY"
  filenamePrefix: string
  build: (wb: ExcelJS.Workbook, filter: GmpExportFilter) => Promise<GmpSheetBuildResult>
}

/**
 * Complete 43-form GMP Excel Export Registry (1-to-1 with GMP Checklists, Summary & Reports).
 */
export const GMP_EXCEL_REGISTRY: GmpExcelEntry[] = [
  // Logistics & Warehouse (4)
  { formType: "drm-w", code: "SGMP/15/DRM(W)", title: "Daily Raw Material (Warehouse)", category: "LOGISTICS", filenamePrefix: "SGMP_15_DRM_W", build: buildDRMWSheet },
  { formType: "rmir-w", code: "SGMP/15/RMIR(W)", title: "Raw Material Inspection Report (Warehouse)", category: "LOGISTICS", filenamePrefix: "SGMP_15_RMIR_W", build: buildRMIRWSheet },
  { formType: "material-transfer", code: "SGMP/15/MTF", title: "Material Transfer Form", category: "LOGISTICS", filenamePrefix: "SGMP_15_MTF_Material_Transfer", build: buildMTFSheet },
  { formType: "dfgdr", code: "SGMP/22/DFGDR", title: "Daily Finished Goods Distribution Records", category: "LOGISTICS", filenamePrefix: "SGMP_22_DFGDR_Finished_Goods_Distribution", build: buildDfgdrSheet },
  { formType: "stf", code: "SGMP/22/STF", title: "Stock Transfer Form", category: "LOGISTICS", filenamePrefix: "SGMP_22_STF_Stock_Transfer", build: buildStfSheet },

  // Quality Control (11)
  { formType: "pcs", code: "SGMP/06/PCS", title: "Pest Control Schedule Form", category: "QC", filenamePrefix: "SGMP_06_PCS", build: buildPCSSheet },
  { formType: "pcdm", code: "SGMP/06/PCDM", title: "Pest Control Daily Monitoring Form", category: "QC", filenamePrefix: "SGMP_06_PCDM", build: buildPCDMSheet },
  { formType: "ftdm", code: "SGMP/06/FTDM", title: "Fly Trap Daily Monitoring Form", category: "QC", filenamePrefix: "SGMP_06_FTDM", build: buildFTDMSheet },
  { formType: "sef", code: "SGMP/06/SEF", title: "Sensory Evaluation Form", category: "QC", filenamePrefix: "SGMP_06_SEF", build: buildSEFSheet },
  { formType: "dqip", code: "SGMP/18/DQIP", title: "Daily Quality In-Process Records", category: "QC", filenamePrefix: "SGMP_18_DQIP", build: buildDQIPSheet },
  { formType: "qcdr", code: "SGMP/18/QCDR", title: "QC Daily Report", category: "QC", filenamePrefix: "SGMP_18_QCDR", build: buildQCDRSheet },
  { formType: "fpir", code: "SGMP/18/FPIR", title: "Finished Product Inspection Record", category: "QC", filenamePrefix: "SGMP_18_FPIR", build: buildFPIRSheet },
  { formType: "wqtr", code: "SGMP/18/WQTR", title: "Water Quality Testing Record", category: "QC", filenamePrefix: "SGMP_18_WQTR", build: buildWQTRSheet },
  { formType: "finished-goods", code: "SGMP/21/FIR", title: "Finished Goods Product Inspection Record", category: "QC", filenamePrefix: "SGMP_21_FIR_Finished_Goods", build: buildFinishedGoodsSheet },
  { formType: "product-recall", code: "SGMP/22/PR", title: "Product Recall", category: "QC", filenamePrefix: "SGMP_22_PR_Product_Recall", build: buildProductRecallSheet },
  { formType: "retention-sample", code: "SGMP/21/RSR", title: "Retention Sample Record", category: "QC", filenamePrefix: "SGMP_21_RSR_Retention_Sample", build: buildRetentionSampleSheet },

  // Production (23)
  { formType: "lighting", code: "SGMP/02/LIR", title: "Lighting Inspection Records", category: "PRODUCTION", filenamePrefix: "SGMP_02_LIR", build: buildLightingSheet },
  { formType: "cleaning", code: "SGMP/05", title: "Cleaning & Sanitization Inspection Records", category: "PRODUCTION", filenamePrefix: "SGMP_05_Cleaning", build: buildCleaningSheet },
  { formType: "cip", code: "SGMP/05/CIP", title: "CIP Cleaning in Place Record", category: "PRODUCTION", filenamePrefix: "SGMP_05_CIP", build: buildCIPSheet },
  { formType: "waste-disposal", code: "SGMP/07/WDIR", title: "Waste Disposal Inspection Record", category: "PRODUCTION", filenamePrefix: "SGMP_07_WDIR", build: buildWasteDisposalSheet },
  { formType: "waste-management", code: "SGMP/07/WMDR", title: "Waste Management Disposal Record", category: "PRODUCTION", filenamePrefix: "SGMP_07_WMDR", build: buildWasteManagementSheet },
  { formType: "lfcr", code: "SGMP/08/LFCR", title: "Lighting Fixtures Cleaning Record", category: "PRODUCTION", filenamePrefix: "SGMP_08_LFCR", build: buildLFCRSheet },
  { formType: "food-handler", code: "SGMP/09/FHDIR", title: "Food Handler Daily Inspection Records", category: "PRODUCTION", filenamePrefix: "SGMP_09_FHDIR", build: buildFoodHandlerSheet },
  { formType: "ieml", code: "SGMP/10/IEML", title: "Instrument Master List", category: "PRODUCTION", filenamePrefix: "SGMP_10_IEML", build: buildIEMLSheet },
  { formType: "excs", code: "SGMP/10/ExCS", title: "External Calibration Schedule", category: "PRODUCTION", filenamePrefix: "SGMP_10_ExCS", build: buildExCSSheet },
  { formType: "mer", code: "SGMP/11/MER", title: "Monitoring of Equipment Records", category: "PRODUCTION", filenamePrefix: "SGMP_11_MER", build: buildMERSheet },
  { formType: "mgl", code: "SGMP/12/MGL", title: "Monthly Glass Log Records", category: "PRODUCTION", filenamePrefix: "SGMP_12_MGL", build: buildMGLSheet },
  { formType: "mgb", code: "SGMP/12/MGB", title: "Monthly Glass Breakage Records", category: "PRODUCTION", filenamePrefix: "SGMP_12_MGB", build: buildMGBSheet },
  { formType: "mwl", code: "SGMP/13/MWL", title: "Monthly Wood Log Records", category: "PRODUCTION", filenamePrefix: "SGMP_13_MWL", build: buildMWLSheet },
  { formType: "mwb", code: "SGMP/13/MWB", title: "Monthly Wood Breakage Records", category: "PRODUCTION", filenamePrefix: "SGMP_13_MWB", build: buildMWBSheet },
  { formType: "mpl", code: "SGMP/13/MPL", title: "Monthly Plastic Log Records", category: "PRODUCTION", filenamePrefix: "SGMP_13_MPL", build: buildMPLSheet },
  { formType: "mpb", code: "SGMP/13/MPB", title: "Monthly Plastic Breakage Records", category: "PRODUCTION", filenamePrefix: "SGMP_13_MPB", build: buildMPBSheet },
  { formType: "chemical-control", code: "SGMP/17/CCR", title: "Chemical Control Records", category: "PRODUCTION", filenamePrefix: "SGMP_17_CCR_Chemical_Control", build: buildChemicalControlSheet },
  { formType: "cclr", code: "SGMP/17/CCLR", title: "Chemical Control List Record", category: "PRODUCTION", filenamePrefix: "SGMP_17_CCLR", build: buildCCLRSheet },
  { formType: "fuv", code: "SGMP/19/FUV", title: "Hazard and Process Control Records", category: "PRODUCTION", filenamePrefix: "SGMP_19_FUV", build: buildFUVSheet },
  { formType: "fbsr", code: "SGMP/19/FBSR", title: "Filtration Backwash System Records", category: "PRODUCTION", filenamePrefix: "SGMP_19_FBSR", build: buildFBSRSheet },
  { formType: "well-flowrate", code: "WELL-FLOWRATE", title: "Well Flowrate Monitoring Record", category: "PRODUCTION", filenamePrefix: "WELL_FLOWRATE", build: buildWellFlowrateSheet },
  { formType: "uv-machine-3-in-1", code: "UV-3IN1", title: "UV Machine 3 In 1 Daily Checklist", category: "PRODUCTION", filenamePrefix: "UV_MACHINE_3_IN_1", build: buildUVMachineSheet },
  { formType: "water-quality-ro", code: "RO-WQTR", title: "RO Water Quality Testing Record", category: "PRODUCTION", filenamePrefix: "WATER_QUALITY_RO", build: buildWaterQualityROSheet },

  // Maintenance (3)
  { formType: "pmr", code: "SGMP/03/PMR", title: "Preventive Maintenance Records", category: "MAINTENANCE", filenamePrefix: "SGMP_03_PMR", build: buildPMRSheet },
  { formType: "pmir", code: "SGMP/03/PMIR", title: "Preventive Maintenance Inspection Records", category: "MAINTENANCE", filenamePrefix: "SGMP_03_PMIR", build: buildPMIRSheet },
  { formType: "maintenance-record", code: "SGMP/04/MR", title: "Maintenance Record", category: "MAINTENANCE", filenamePrefix: "SGMP_04_MR", build: buildMaintenanceRecordSheet },

  // Security (2)
  { formType: "ivvi", code: "SGMP/14/IVVI", title: "Incoming Vehicle Visual Inspection Records", category: "SECURITY", filenamePrefix: "SGMP_14_IVVI", build: buildIVVISheet },
  { formType: "vchif", code: "SGMP/14/VCHIF", title: "Vehicle Cleaning & Hygiene Inspection Record", category: "SECURITY", filenamePrefix: "SGMP_14_VCHIF", build: buildVCHIFSheet },
]

/**
 * Standalone Excel-only entries excluded from the bulk 43-form GMP workbook,
 * kept resolvable for single-form downloads (e.g. Pallet Transfer Ledger).
 */
const STANDALONE_EXCEL_ENTRIES: GmpExcelEntry[] = [
  { formType: "pallet-transfer", code: "PALLET-LEDGER", title: "Pallet Transfer Ledger", category: "LOGISTICS", filenamePrefix: "PALLET_TRANSFER_LEDGER", build: buildPalletTransferSheet },
]

const BY_FORM_TYPE = new Map(
  [...GMP_EXCEL_REGISTRY, ...STANDALONE_EXCEL_ENTRIES].map((e) => [e.formType, e])
)

export function getGmpExcelEntry(formType: string): GmpExcelEntry | undefined {
  return BY_FORM_TYPE.get(formType)
}

export async function buildSingleGmpWorkbook(
  formType: string,
  filter: GmpExportFilter
): Promise<{ buffer: Buffer; filename: string }> {
  const entry = getGmpExcelEntry(formType)
  if (!entry) {
    throw new Error(`Unknown GMP formType: ${formType}`)
  }

  const wb = new ExcelJS.Workbook()
  wb.creator = "BubblesO2 AIO System"
  wb.created = new Date()

  await entry.build(wb, filter)

  const periodTag =
    filter.month && filter.year
      ? `${filter.year}-${String(filter.month).padStart(2, "0")}`
      : filter.year
        ? String(filter.year)
        : "ALL"
  const areaTag = filter.area ? `_${filter.area}` : ""
  const filename = `${entry.filenamePrefix}${areaTag}_${periodTag}.xlsx`

  const arrayBuffer = await wb.xlsx.writeBuffer()
  return { buffer: Buffer.from(arrayBuffer), filename }
}

export async function buildAllGmpWorkbook(
  filter: GmpExportFilter
): Promise<{ buffer: Buffer; filename: string }> {
  const wb = new ExcelJS.Workbook()
  wb.creator = "BubblesO2 AIO System"
  wb.created = new Date()

  const totalForms = GMP_EXCEL_REGISTRY.length

  // Reserve Index / Cover sheet first
  const indexSheet = wb.addWorksheet(`00 - INDEX (${totalForms} FORMS)`)
  const summaryRows: (string | number)[][] = []

  for (let i = 0; i < GMP_EXCEL_REGISTRY.length; i++) {
    const entry = GMP_EXCEL_REGISTRY[i]
    const result = await entry.build(wb, filter)
    summaryRows.push([
      i + 1,
      entry.category,
      entry.code,
      entry.title,
      result.sheetName,
      result.recordCount,
    ])
  }

  const indexHeaders = ["No", "Section", "Doc Code", "Form Title", "Excel Sheet Name", "Record Count"]
  const tableStart = addOfficialGmpHeader(
    wb,
    indexSheet,
    {
      title: `GMP & QUALITY — MASTER ${totalForms} FORMS EXCEL EXPORT INDEX`,
      recNo: `SGMP/MASTER-${totalForms}`,
      issueNo: "1/10/2022",
      revNo: "1",
      effectiveDate: "01/07/2026",
      periodText: periodLabel(filter.month, filter.year),
      extraMeta: `TOTAL FORMS: ${totalForms}`,
    },
    indexHeaders.length
  )
  const dataStart = addTableHeaders(indexSheet, tableStart, indexHeaders)
  addTableRows(indexSheet, dataStart, indexHeaders.length, summaryRows, ["center", "center", "center", "left", "left", "right"])
  finalizeGmpSheet(indexSheet, [6, 16, 18, 42, 24, 15], dataStart - 1, true)

  const periodTag =
    filter.month && filter.year
      ? `${filter.year}-${String(filter.month).padStart(2, "0")}`
      : "ALL"
  const filename = `GMP_All_${totalForms}_Forms_${periodTag}.xlsx`

  const arrayBuffer = await wb.xlsx.writeBuffer()
  return { buffer: Buffer.from(arrayBuffer), filename }
}

/** @deprecated Use buildAllGmpWorkbook */
export const buildAll37GmpWorkbook = buildAllGmpWorkbook
