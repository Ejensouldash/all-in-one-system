"use client"

import { useState } from "react"
import Link from "next/link"
import { RefreshCw, Pencil, Trash2, PenTool, X, Save, ArrowLeft, CheckCircle2 } from "lucide-react"
import {
  getMaintenanceSummaryRecords,
  deleteMaintenanceRecord,
  updateMaintenanceRecord,
  verifyMaintenanceRecord,
  batchVerifyMaintenanceRecords,
} from "@/app/actions/maintenance-summary"
import { GenericSignatureModal } from "@/components/forms/GenericSignatureModal"
import { PMIR_MR_VERIFIERS, isPmirOrMrForm, normalizePmirMrVerifier } from "@/lib/maintenanceVerifiers"
import { GmpStaffSelect } from "@/components/ui/GmpStaffSelect"
import {
  MER_EQUIPMENTS,
  MER_LINES,
  MER_SHIFTS,
  type MerEquipmentStatus,
} from "@/app/forms/maintenance/mer/constants"

type FieldType = "text" | "number" | "checkbox" | "date" | "staff"

type FieldConfig = {
  key: string
  label: string
  type: FieldType
}

const FORM_TYPE_GROUPS: { label: string; items: { value: string; label: string }[] }[] = [
  {
    label: "Logistics & Warehouse",
    items: [
      { value: "rmir-w", label: "SGMP/15/RMIR(W) - Raw Material Inspection Report (Warehouse)" },
      { value: "material-transfer", label: "SGMP/15/MTF - Material Transfer Form" },
      { value: "dfgdr", label: "SGMP/22/DFGDR - Daily Finished Goods Distribution Records" },
      { value: "stf", label: "SGMP/22/STF - Stock Transfer Form" },
    ],
  },
  {
    label: "Quality Control (QC)",
    items: [
      { value: "pcs", label: "SGMP/06/PCS - Pest Control Schedule" },
      { value: "pcdm", label: "SGMP/06/PCDM - Pest Control Daily Monitoring" },
      { value: "ftdm", label: "SGMP/06/FTDM - Fly Trap Daily Monitoring" },
      { value: "sef", label: "SGMP/06/SEF - Sensory Evaluation Form" },
      { value: "dqip", label: "SGMP/18/DQIP - Daily Quality In-Process" },
      { value: "qcdr", label: "SGMP/18/QCDR - QC Daily Report" },
      { value: "fpir", label: "SGMP/18/FPIR - Finished Product Inspection" },
      { value: "wqtr", label: "SGMP/18/WQTR - Water Quality Testing" },
      { value: "finished-goods", label: "SGMP/21/FIR - Finished Goods Product Inspection" },
      { value: "product-recall", label: "SGMP/22/PR - Product Recall" },
      { value: "retention-sample", label: "SGMP/21/RSR - Retention Sample Record" },
    ],
  },
  {
    label: "Production",
    items: [
      { value: "lighting", label: "SGMP/02/LIR - Lighting Inspection" },
      { value: "cleaning", label: "SGMP/05 - Cleaning & Sanitization" },
      { value: "cip", label: "SGMP/05/CIP - CIP Cleaning Record" },
      { value: "waste-disposal", label: "SGMP/07/WDIR - Waste Disposal Inspection" },
      { value: "waste-management", label: "SGMP/07/WMDR - Waste Management Disposal" },
      { value: "lfcr", label: "SGMP/08/LFCR - Lighting Fixtures Cleaning" },
      { value: "food-handler", label: "SGMP/09/FHDIR - Food Handler Daily Inspection" },
      { value: "ieml", label: "SGMP/10/IEML - Instrument Master List" },
      { value: "excs", label: "SGMP/10/ExCS - External Calibration Schedule" },
      { value: "mer", label: "SGMP/11/MER - Monitoring of Equipment Records" },
      { value: "mgl", label: "SGMP/12/MGL - Monthly Glass Log" },
      { value: "mgb", label: "SGMP/12/MGB - Monthly Glass Breakage" },
      { value: "mwl", label: "SGMP/13/MWL - Monthly Wood Log" },
      { value: "mwb", label: "SGMP/13/MWB - Monthly Wood Breakage" },
      { value: "mpl", label: "SGMP/13/MPL - Monthly Plastic Log" },
      { value: "mpb", label: "SGMP/13/MPB - Monthly Plastic Breakage" },
      { value: "chemical-control", label: "SGMP/17/CCR - Chemical Control" },
      { value: "cclr", label: "SGMP/17/CCLR - Chemical Control List Record" },
      { value: "fuv", label: "SGMP/19/FUV - Hazard & Process Control" },
      { value: "fbsr", label: "SGMP/19/FBSR - Filtration Backwash" },
      { value: "well-flowrate", label: "Well Flowrate Monitoring Record" },
      { value: "uv-machine-3-in-1", label: "UV Machine 3 In 1 Checklist" },
      { value: "water-quality-ro", label: "RO Water Quality Testing Record" },
    ],
  },
  {
    label: "Maintenance",
    items: [
      { value: "pmr", label: "SGMP/03/PMR - Preventive Maintenance Record" },
      { value: "pmir", label: "SGMP/03/PMIR - Preventive Maintenance Inspection" },
      { value: "maintenance-record", label: "SGMP/04/MR - Maintenance Record" },
    ],
  },
  {
    label: "Security",
    items: [
      { value: "ivvi", label: "SGMP/14/IVVI - Incoming Vehicle Visual Inspection" },
      { value: "vchif", label: "SGMP/14/VCHIF - Vehicle Cleaning & Hygiene" },
    ],
  },
]

const FORM_TYPES = FORM_TYPE_GROUPS.flatMap((g) => g.items)

const MTF_READONLY_FIELDS = new Set([
  "transferTime",
  "requestDate",
  "preparedByText",
  "receivedByText",
  "materialSummary",
])

const FIELD_CONFIG: Record<string, FieldConfig[]> = {
  lighting: [
    { key: "coverageArea", label: "Coverage Area", type: "text" },
    { key: "results", label: "Results", type: "text" },
    { key: "action", label: "Action Taken", type: "text" },
    { key: "performedBy", label: "Performed By", type: "staff" },
  ],
  "finished-goods": [
    { key: "qtyDamage425x24", label: "425ML x24", type: "number" },
    { key: "qtyDamage425x6", label: "425ML x6", type: "number" },
    { key: "qtyDamage800x12", label: "800ML x12", type: "number" },
    { key: "qtyDamage800x20", label: "800ML x20", type: "number" },
    { key: "actionTaken", label: "Action Taken", type: "text" },
    { key: "remarks", label: "Remarks", type: "text" },
    { key: "performedBy", label: "Performed By", type: "staff" },
  ],
  "waste-management": [
    { key: "line", label: "Line", type: "text" },
    { key: "shift", label: "Shift", type: "text" },
    { key: "recyclePlasticBottle", label: "Recycle Plastic Bottle", type: "text" },
    { key: "recycleCap", label: "Recycle Cap", type: "text" },
    { key: "recycleCartonBox", label: "Recycle Carton Box", type: "text" },
    { key: "recycleLabel", label: "Recycle Label", type: "text" },
    { key: "recycleOthers", label: "Recycle Others", type: "text" },
    { key: "disposalPlasticBottle", label: "Disposal Plastic Bottle", type: "text" },
    { key: "disposalCap", label: "Disposal Cap", type: "text" },
    { key: "disposalCartonBox", label: "Disposal Carton Box", type: "text" },
    { key: "disposalLabel", label: "Disposal Label", type: "text" },
    { key: "disposalOthers", label: "Disposal Others", type: "text" },
    { key: "checkedBy", label: "Checked By", type: "staff" },
  ],
  "waste-disposal": [
    { key: "line", label: "Line", type: "text" },
    { key: "inspectionTime", label: "Inspection Time", type: "text" },
    { key: "feederArea", label: "Feeder Area", type: "checkbox" },
    { key: "labelArea", label: "Label Area", type: "checkbox" },
    { key: "fillingArea", label: "Filling Area", type: "checkbox" },
    { key: "packagingArea", label: "Packaging Area", type: "checkbox" },
    { key: "changingRoom", label: "Changing Room", type: "checkbox" },
    { key: "checkedBy", label: "Checked By", type: "staff" },
  ],
  "food-handler": [
    { key: "employeeName", label: "Employee Name", type: "text" },
    { key: "hairnet", label: "Hairnet", type: "checkbox" },
    { key: "facemask", label: "Facemask", type: "checkbox" },
    { key: "cleanUniform", label: "Clean Uniform", type: "checkbox" },
    { key: "shoes", label: "Shoes", type: "checkbox" },
    { key: "glove", label: "Glove", type: "checkbox" },
    { key: "fingernails", label: "Fingernails", type: "checkbox" },
    { key: "noJewellery", label: "No Jewellery", type: "checkbox" },
    { key: "checkedBy", label: "Checked By", type: "staff" },
  ],
  "chemical-control": [
    { key: "chemicalCode", label: "Chemical Code", type: "text" },
    { key: "timeTaken", label: "Time Taken", type: "text" },
    { key: "takenBy", label: "Taken By", type: "text" },
    { key: "timeReturn", label: "Time Return", type: "text" },
    { key: "returnBy", label: "Return By", type: "text" },
  ],
  cleaning: [
    { key: "shift", label: "Shift", type: "text" },
    { key: "section", label: "Section", type: "text" },
    { key: "line", label: "Line", type: "text" },
    { key: "checkedBy", label: "Checked By", type: "staff" },
  ],
  cip: [
    { key: "equipment", label: "Equipment", type: "text" },
    { key: "productionLine", label: "Production Line", type: "text" },
    { key: "cleaningStartTime", label: "Start Time", type: "text" },
    { key: "cleaningEndTime", label: "End Time", type: "text" },
    { key: "overallQcResult", label: "Overall QC", type: "text" },
    { key: "cleanedBy", label: "Cleaned By", type: "staff" },
  ],
  "maintenance-record": [
    { key: "remarks", label: "Remarks", type: "text" },
    { key: "checkedBy", label: "Checked By", type: "staff" },
  ],
  "pmir": [
    { key: "time", label: "Time", type: "text" },
    { key: "line", label: "Line", type: "text" },
    { key: "checkedBy", label: "Checked By", type: "staff" },
  ],
  "pmr": [
    { key: "line", label: "Line", type: "text" },
    { key: "checkedBy", label: "Checked By", type: "staff" },
  ],
  mer: [
    { key: "line", label: "Line", type: "text" },
    { key: "shift", label: "Shift", type: "text" },
    { key: "inspectionTime", label: "Time", type: "text" },
    { key: "conditionSummary", label: "Equipment Status", type: "text" },
    { key: "remarks", label: "Remarks", type: "text" },
    { key: "checkedBy", label: "Checked By", type: "staff" },
  ],
  "fbsr": [
    { key: "doneBy", label: "Done By", type: "staff" },
  ],
  mgl: [
    { key: "inspectionMonth", label: "Month", type: "text" },
    { key: "inspectionArea", label: "Area", type: "text" },
    { key: "conditionOfGlass", label: "Condition", type: "text" },
    { key: "remarks", label: "Remarks", type: "text" },
    { key: "checkedBy", label: "Checked By", type: "staff" },
  ],
  mgb: [
    { key: "inspectionMonth", label: "Month", type: "text" },
    { key: "areaOfInterest", label: "Area", type: "text" },
    { key: "causedBy", label: "Caused By", type: "text" },
    { key: "nextCourseOfAction", label: "Action", type: "text" },
    { key: "remarks", label: "Remarks", type: "text" },
    { key: "checkedBy", label: "Checked By", type: "staff" },
  ],
  mwl: [
    { key: "inspectionMonth", label: "Month", type: "text" },
    { key: "inspectionArea", label: "Area", type: "text" },
    { key: "conditionOfWood", label: "Condition", type: "text" },
    { key: "remarks", label: "Remarks", type: "text" },
    { key: "checkedBy", label: "Checked By", type: "staff" },
  ],
  mwb: [
    { key: "inspectionMonth", label: "Month", type: "text" },
    { key: "areaOfInterest", label: "Area", type: "text" },
    { key: "causedBy", label: "Caused By", type: "text" },
    { key: "nextCourseOfAction", label: "Action", type: "text" },
    { key: "remarks", label: "Remarks", type: "text" },
    { key: "checkedBy", label: "Checked By", type: "staff" },
  ],
  mpl: [
    { key: "inspectionMonth", label: "Month", type: "text" },
    { key: "inspectionArea", label: "Area", type: "text" },
    { key: "conditionOfPlastic", label: "Condition", type: "text" },
    { key: "remarks", label: "Remarks", type: "text" },
    { key: "checkedBy", label: "Checked By", type: "staff" },
  ],
  mpb: [
    { key: "inspectionMonth", label: "Month", type: "text" },
    { key: "areaOfInterest", label: "Area", type: "text" },
    { key: "causedBy", label: "Caused By", type: "text" },
    { key: "nextCourseOfAction", label: "Action", type: "text" },
    { key: "remarks", label: "Remarks", type: "text" },
    { key: "checkedBy", label: "Checked By", type: "staff" },
  ],
  lfcr: [
    { key: "cleaningLocation", label: "Location", type: "text" },
    { key: "activityPerformed", label: "Activity", type: "text" },
    { key: "condition", label: "Condition", type: "text" },
    { key: "nextCourseOfAction", label: "Action", type: "text" },
    { key: "supervisedBy", label: "Supervised By", type: "text" },
    { key: "checkedBy", label: "Checked By", type: "staff" },
  ],
  ivvi: [
    { key: "vehicleNo", label: "Vehicle No", type: "text" },
    { key: "companyName", label: "Company", type: "text" },
    { key: "purpose", label: "Purpose", type: "text" },
    { key: "product", label: "Product", type: "text" },
    { key: "visualInspection", label: "Visual Insp.", type: "checkbox" },
    { key: "reason", label: "Reason", type: "text" },
    { key: "checkedBy", label: "Checked By", type: "staff" },
  ],
  vchif: [
    { key: "companyName", label: "Company", type: "text" },
    { key: "vehicleNo", label: "Vehicle No", type: "text" },
    { key: "vehicleType", label: "Vehicle Type", type: "text" },
    { key: "driverName", label: "Driver", type: "text" },
    { key: "inspectorName", label: "Inspector", type: "text" },
  ],
  dqip: [
    { key: "remarks", label: "Remarks", type: "text" },
    { key: "checkedBy", label: "Checked By", type: "staff" },
  ],
  qcdr: [
    { key: "checkedBy", label: "Prepared By", type: "staff" },
  ],
  pcs: [
    { key: "companyName", label: "Company", type: "text" },
    { key: "servicedBy", label: "Serviced By", type: "text" },
    { key: "remark", label: "Remark", type: "text" },
  ],
  pcdm: [
    ...Array.from({ length: 14 }, (_, i) => ({ key: `station${i + 1}`, label: `EXBS Station ${i + 1} (P${i + 1})`, type: "checkbox" as FieldType })),
    ...Array.from({ length: 4 }, (_, i) => ({ key: `station${i + 15}`, label: `TRBS Station ${i + 15} (G${i + 1})`, type: "checkbox" as FieldType })),
    { key: "checkedBy", label: "Checked By", type: "staff" },
  ],
  ftdm: [
    ...Array.from({ length: 4 }, (_, i) => ({ key: `station${i + 1}`, label: `Station ${i + 1}`, type: "checkbox" as FieldType })),
    { key: "checkedBy", label: "Checked By", type: "staff" },
  ],
  // Inspection rows live in the `rows` JSON column, so the summary grid only
  // exposes the record-level fields — same approach as dqip/qcdr above.
  fpir: [
    { key: "remarks", label: "Remarks", type: "text" },
    { key: "checkedBy", label: "Checked By", type: "staff" },
  ],
  wqtr: [
    { key: "checkedBy", label: "Checked By", type: "staff" },
  ],
  sef: [
    { key: "checkedBy", label: "Evaluated By (QC)", type: "staff" },
    { key: "remarks", label: "Remarks", type: "text" },
  ],
  "rmir-w": [
    { key: "itemName", label: "Name of Item", type: "text" },
    { key: "batchNo", label: "Batch No.", type: "text" },
    { key: "purchaseOrderNo", label: "PO No.", type: "text" },
    { key: "invoiceNo", label: "Invoice No.", type: "text" },
    { key: "quantityReceived", label: "Qty Received", type: "text" },
    { key: "supplierName", label: "Supplier Name", type: "text" },
    { key: "preparedBy", label: "Prepared By", type: "staff" },
  ],
  "material-transfer": [
    { key: "transferTime", label: "Transfer Time", type: "text" },
    { key: "requestDate", label: "Request Date", type: "date" },
    { key: "transferInLocation", label: "Location", type: "text" },
    { key: "preparedByText", label: "Prepared By", type: "text" },
    { key: "receivedByText", label: "Received By", type: "text" },
    { key: "materialSummary", label: "Materials", type: "text" },
    { key: "remarks", label: "Remarks", type: "text" },
  ],
  cclr: [
    { key: "no", label: "No.", type: "number" },
    { key: "chemicalName", label: "Chemical Name", type: "text" },
    { key: "hazardClassification", label: "Hazard Classification", type: "text" },
    { key: "useInstruction", label: "Use Instruction", type: "text" },
    { key: "storageLocation", label: "Storage Location", type: "text" },
    { key: "responsiblePerson", label: "Responsible Person", type: "text" },
  ],
  fuv: [
    { key: "shift", label: "Shift", type: "text" },
    { key: "checkedBy", label: "Checked By", type: "staff" },
    { key: "remarks", label: "Remarks / CCP Action", type: "text" },
  ],
  "retention-sample": [
    { key: "time", label: "Time", type: "text" },
    { key: "sku", label: "SKU", type: "text" },
    { key: "amountSample", label: "Sample (✓)", type: "checkbox" },
    { key: "batchNo", label: "No Batch", type: "text" },
    { key: "preparedByName", label: "Prepared By", type: "text" },
    { key: "remarks", label: "Remarks", type: "text" },
  ],
  "uv-machine-3-in-1": [
    { key: "line1Intensity", label: "L1 Intensity", type: "text" },
    { key: "line1OperatingHours", label: "L1 Hours", type: "text" },
    { key: "line1RunningDays", label: "L1 Days", type: "text" },
    { key: "line1Pic", label: "L1 PIC", type: "staff" },
    { key: "line2MachineStatus", label: "L2 Status", type: "text" },
    { key: "line2Pic", label: "L2 PIC", type: "staff" },
  ],
  ieml: [
    { key: "srNo", label: "Sr No", type: "number" },
    { key: "instrumentEquipmentName", label: "Instrument/Equipment Name", type: "text" },
    { key: "model", label: "Model", type: "text" },
    { key: "location", label: "Location", type: "text" },
    { key: "qualificationStatus", label: "Qualification Status", type: "text" },
    { key: "operationCalibrationSop", label: "Operation and calibration SOP", type: "text" },
    { key: "historyCard", label: "History Card", type: "text" },
    { key: "updateExternalCalibrationSchedule", label: "Update in External Calibration Schedule", type: "text" },
    { key: "preparedBy", label: "Prepared By", type: "text" },
  ],
  excs: [
    { key: "srNo", label: "Sr No", type: "number" },
    { key: "instrumentEquipment", label: "Instrument/Equipment", type: "text" },
    { key: "thirdParty", label: "Third party", type: "text" },
    { key: "frequency", label: "Frequency", type: "text" },
    { key: "tolerance", label: "Tolerance", type: "text" },
    { key: "calibrationDueSign", label: "Calibration Due (Sign)", type: "text" },
    { key: "calibrationDueDate", label: "Calibration Due (Date)", type: "date" },
    { key: "preparedBy", label: "Prepared By", type: "text" },
  ],
  "product-recall": [
    { key: "recallNo", label: "Recall No", type: "text" },
    { key: "reason", label: "Reason", type: "text" },
    { key: "itemCount", label: "Items", type: "number" },
    { key: "totalQty", label: "Total Qty", type: "number" },
    { key: "preparedByName", label: "Prepared By", type: "text" },
    { key: "remarks", label: "Remarks", type: "text" },
  ],
  "well-flowrate": [
    { key: "well2", label: "Well 2", type: "text" },
    { key: "well3", label: "Well 3", type: "text" },
    { key: "well4", label: "Well 4", type: "text" },
    { key: "well7", label: "Well 7", type: "text" },
    { key: "well8", label: "Well 8", type: "text" },
    { key: "well12", label: "Well 12", type: "text" },
    { key: "picName", label: "PIC", type: "staff" },
    { key: "remarks", label: "Remarks", type: "text" },
  ],
  "water-quality-ro": [
    { key: "ph", label: "pH", type: "text" },
    { key: "turbidity", label: "Turbidity", type: "text" },
    { key: "colour", label: "Colour", type: "text" },
    { key: "smell", label: "Smell", type: "text" },
    { key: "uvIntensity", label: "UV Intensity", type: "text" },
    { key: "picName", label: "PIC", type: "staff" },
    { key: "remarks", label: "Remarks", type: "text" },
  ],
  "pallet-transfer": [
    { key: "transferNo", label: "Transfer No", type: "text" },
    { key: "movementType", label: "Movement", type: "text" },
    { key: "fromCustodianName", label: "From", type: "text" },
    { key: "toCustodianName", label: "To", type: "text" },
    { key: "totalPallets", label: "Qty", type: "number" },
    { key: "vehicleNo", label: "Vehicle", type: "text" },
    { key: "status", label: "Status", type: "text" },
  ],
  stf: [
    { key: "handoverNumber", label: "Handover / Ref No", type: "text" },
    { key: "transferTo", label: "Transfer To", type: "text" },
    { key: "transferTime", label: "Time", type: "text" },
    { key: "totalBoxes", label: "Total Box", type: "number" },
    { key: "senderName", label: "Sender", type: "text" },
    { key: "recipientName", label: "Recipient", type: "text" },
    { key: "status", label: "Status", type: "text" },
    { key: "remarks", label: "Remarks", type: "text" },
  ],
  dfgdr: [
    { key: "handoverRefs", label: "Handover Refs", type: "text" },
    { key: "rowCount", label: "Rows", type: "number" },
    { key: "totalBoxes", label: "Total Box", type: "number" },
    { key: "preparedBy", label: "Prepared By", type: "text" },
    { key: "remarks", label: "Remarks", type: "text" },
  ],
}

function formatDate(d: string | Date) {
  const date = new Date(d)
  return date.toLocaleDateString("en-GB")
}

function formatValue(val: any, type: FieldType) {
  if (type === "checkbox") return (val === true || Number(val) > 0) ? "✓" : "No"
  if (val === null || val === undefined || val === "") return "-"
  if (type === "date") {
    const parsed = new Date(val)
    return Number.isNaN(parsed.getTime()) ? String(val) : parsed.toLocaleDateString("en-GB")
  }
  return String(val)
}

export function MaintenanceSummaryClient({
  initialRecords,
  initialFormType,
  initialStartDate,
  initialEndDate,
  userName,
  userSignatureUrl,
  targetRecordId,
  returnUrl,
}: {
  initialRecords: any[]
  initialFormType: string
  initialStartDate: string
  initialEndDate: string
  userName: string
  userSignatureUrl?: string | null
  targetRecordId?: string
  returnUrl?: string
}) {
  const [formType, setFormType] = useState(initialFormType)
  const [records, setRecords] = useState<any[]>(initialRecords)
  const [startDate, setStartDate] = useState(initialStartDate)
  const [endDate, setEndDate] = useState(initialEndDate)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")

  const [editingRecord, setEditingRecord] = useState<any | null>(null)
  const [editForm, setEditForm] = useState<Record<string, any>>({})
  const [savingEdit, setSavingEdit] = useState(false)

  const [signingRecord, setSigningRecord] = useState<any | null>(null)
  const [isBatchSignModalOpen, setIsBatchSignModalOpen] = useState(false)
  const [batchSuccessMsg, setBatchSuccessMsg] = useState("")
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const fields = FIELD_CONFIG[formType] || []
  const pendingRecords = records.filter((r) => !r.verifiedBy && !r.isLocked)

  async function fetchRecords(nextFormType = formType, nextStart = startDate, nextEnd = endDate) {
    setLoading(true)
    setError("")
    const res = await getMaintenanceSummaryRecords(nextFormType, nextStart, nextEnd)
    if (res.success) {
      setRecords(res.data || [])
    } else {
      setError(res.error || "Failed to load records.")
    }
    setLoading(false)
  }

  function handleFormTypeChange(value: string) {
    setFormType(value)
    fetchRecords(value, startDate, endDate)
  }

  function openEdit(record: any) {
    const initial: Record<string, any> = {}
    for (const f of fields) {
      if (formType === "mer" && f.key === "conditionSummary") continue
      if (formType === "material-transfer" && MTF_READONLY_FIELDS.has(f.key)) continue
      if (f.type === "date" && record[f.key]) {
        const dt = new Date(record[f.key])
        initial[f.key] = Number.isNaN(dt.getTime()) ? "" : dt.toISOString().split("T")[0]
      } else {
        initial[f.key] = record[f.key]
      }
    }
    if (formType === "mer") {
      for (const eq of MER_EQUIPMENTS) {
        initial[eq.key] = record[eq.key] === "NOT_GOOD" ? "NOT_GOOD" : "GOOD"
      }
    }
    setEditForm(initial)
    setEditingRecord(record)
  }

  async function saveEdit() {
    if (!editingRecord) return
    setError("")
    const data: Record<string, any> = {}
    for (const f of fields) {
      if (formType === "mer" && f.key === "conditionSummary") continue
      if (formType === "material-transfer" && MTF_READONLY_FIELDS.has(f.key)) continue
      if (f.type === "staff") {
        const val = String(editForm[f.key] ?? "").trim()
        const isUvOptionalLine =
          formType === "uv-machine-3-in-1" &&
          ((f.key === "line1Pic" &&
            !editingRecord?.line1Pic &&
            !String(editForm.line1Intensity ?? "").trim() &&
            !String(editForm.line1OperatingHours ?? "").trim() &&
            !String(editForm.line1RunningDays ?? "").trim()) ||
            (f.key === "line2Pic" &&
              !editingRecord?.line2Pic &&
              !String(editForm.line2MachineStatus ?? "").trim()))
        if (!val && !isUvOptionalLine) {
          setError(`${f.label} is required.`)
          return
        }
        data[f.key] = val || null
        continue
      }
      data[f.key] = f.type === "number" ? Number(editForm[f.key] || 0) : editForm[f.key]
    }
    setSavingEdit(true)
    if (formType === "mer") {
      for (const eq of MER_EQUIPMENTS) {
        data[eq.key] = editForm[eq.key] === "NOT_GOOD" ? "NOT_GOOD" : "GOOD"
      }
    }
    const res = await updateMaintenanceRecord(formType, editingRecord.id, data)
    setSavingEdit(false)
    if (res.success) {
      setEditingRecord(null)
      fetchRecords()
    } else {
      setError(res.error || "Failed to update record.")
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("Are you sure you want to delete this record? This cannot be undone.")) return
    setDeletingId(id)
    const res = await deleteMaintenanceRecord(formType, id)
    setDeletingId(null)
    if (res.success) {
      fetchRecords()
    } else {
      setError(res.error || "Failed to delete record.")
    }
  }

  async function handleVerify(signature: string, selectedVerifier?: string) {
    if (!signingRecord) return
    const verifierName = isPmirOrMrForm(formType)
      ? normalizePmirMrVerifier(selectedVerifier || "Firdaus") || "Firdaus"
      : formType === "dfgdr"
        ? selectedVerifier || "Firdaus"
        : userName
    const res = await verifyMaintenanceRecord(formType, signingRecord.id, verifierName, signature)
    if (res.success) {
      setSigningRecord(null)
      fetchRecords()
    } else {
      setError(res.error || "Failed to verify record.")
    }
  }

  return (
    <div className="space-y-6">
      {returnUrl && (
        <div className="flex items-center justify-between bg-blue-50/80 border border-blue-200 rounded-2xl p-4">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-blue-600 animate-pulse" />
            <span className="text-xs font-bold text-blue-900">
              Mod Paparan Rekod dari Papan Pemuka Pematuhan GMP
            </span>
          </div>
          <Link
            href={returnUrl}
            className="inline-flex items-center text-xs font-black uppercase tracking-wider text-blue-700 hover:text-white bg-white hover:bg-blue-700 border border-blue-300 px-3.5 py-2 rounded-xl transition-all shadow-xs"
          >
            <ArrowLeft className="w-4 h-4 mr-1.5" /> Kembali ke Kalendar Pematuhan
          </Link>
        </div>
      )}

      {error && (
        <div className="bg-red-50 text-red-800 p-4 rounded-xl border border-red-200 font-medium">
          {error}
        </div>
      )}

      {batchSuccessMsg && (
        <div className="bg-emerald-50 text-emerald-800 p-4 rounded-xl border border-emerald-200 font-bold text-sm flex items-center gap-2">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          {batchSuccessMsg}
        </div>
      )}

      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-4 sm:p-6">
        <div className="flex flex-wrap items-end gap-4">
          <div className="space-y-1">
            <label className="text-xs font-black uppercase tracking-wider text-gray-500">Form Type</label>
            <select
              value={formType}
              onChange={(e) => handleFormTypeChange(e.target.value)}
              className="px-4 py-2.5 border border-gray-300 rounded-xl text-sm bg-white font-bold outline-none focus:ring-2 focus:ring-blue-500"
            >
              {FORM_TYPE_GROUPS.map((group) => (
                <optgroup key={group.label} label={group.label}>
                  {group.items.map((f) => (
                    <option key={f.value} value={f.value}>{f.label}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-black uppercase tracking-wider text-gray-500">Start Date</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="px-4 py-2.5 border border-gray-300 rounded-xl text-sm bg-white font-bold outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-black uppercase tracking-wider text-gray-500">End Date</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="px-4 py-2.5 border border-gray-300 rounded-xl text-sm bg-white font-bold outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <button
            onClick={() => fetchRecords()}
            disabled={loading}
            className="flex items-center px-5 py-2.5 bg-blue-700 hover:bg-blue-800 text-white rounded-xl text-sm font-black uppercase tracking-wider transition-colors shadow-md disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 mr-2 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>

          {pendingRecords.length > 0 && (
            <button
              onClick={() => setIsBatchSignModalOpen(true)}
              disabled={loading}
              className="flex items-center px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-black uppercase tracking-wider transition-colors shadow-md disabled:opacity-50"
            >
              <PenTool className="w-4 h-4 mr-2" /> Sahkan Semua ({pendingRecords.length})
            </button>
          )}
        </div>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-50 border-b border-gray-200 text-left">
              <th className="px-4 py-3 font-black uppercase tracking-wider text-xs text-gray-500">Date</th>
              {fields.map((f) => (
                <th key={f.key} className="px-4 py-3 font-black uppercase tracking-wider text-xs text-gray-500">{f.label}</th>
              ))}
              <th className="px-4 py-3 font-black uppercase tracking-wider text-xs text-gray-500">Verified By</th>
              <th className="px-4 py-3 font-black uppercase tracking-wider text-xs text-gray-500 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={fields.length + 3} className="px-4 py-10 text-center text-gray-500">
                  <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-blue-700" />
                  Loading records...
                </td>
              </tr>
            ) : records.length === 0 ? (
              <tr>
                <td colSpan={fields.length + 3} className="px-4 py-10 text-center text-gray-400 font-medium">
                  No records found for this range.
                </td>
              </tr>
            ) : (
              records.map((rec) => {
                const isTarget = targetRecordId && targetRecordId === rec.id
                return (
                  <tr
                    key={rec.id}
                    className={`border-b border-gray-100 transition-colors ${
                      isTarget
                        ? "bg-amber-50/90 ring-2 ring-amber-400"
                        : "hover:bg-gray-50"
                    }`}
                  >
                    <td className="px-4 py-3 font-bold whitespace-nowrap">{formatDate(rec.date)}</td>
                  {fields.map((f) => (
                    <td key={f.key} className="px-4 py-3 text-gray-700">{formatValue(rec[f.key], f.type)}</td>
                  ))}
                  <td className="px-4 py-3">
                    {rec.verifiedBy ? (
                      <span className="text-emerald-700 font-bold uppercase text-xs">
                        {isPmirOrMrForm(formType) ? normalizePmirMrVerifier(rec.verifiedBy) : rec.verifiedBy}
                      </span>
                    ) : (
                      <span className="text-gray-400 text-xs uppercase">Pending</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-2">
                      <button
                        onClick={() => openEdit(rec)}
                        title={rec.isLocked ? "Record is locked (audit-proof)" : "Edit"}
                        disabled={Boolean(rec.isLocked)}
                        className="p-2 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => setSigningRecord(rec)}
                        title={rec.isLocked ? "Record is locked" : "Sign / Verify"}
                        disabled={Boolean(rec.verifiedBy || rec.isLocked)}
                        className="p-2 rounded-lg bg-emerald-100 hover:bg-emerald-200 text-emerald-700 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <PenTool className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDelete(rec.id)}
                        disabled={deletingId === rec.id || Boolean(rec.isLocked)}
                        title={rec.isLocked ? "Cannot delete locked record" : "Delete"}
                        className="p-2 rounded-lg bg-red-100 hover:bg-red-200 text-red-700 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              )})
            )}
          </tbody>
        </table>
      </div>

      {editingRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className={`bg-white rounded-2xl p-6 w-full ${formType === "mer" ? "max-w-xl" : "max-w-lg"} shadow-2xl relative max-h-[90vh] overflow-y-auto`}>
            <button
              onClick={() => setEditingRecord(null)}
              className="absolute top-4 right-4 text-gray-400 hover:text-gray-900 p-1 rounded-full hover:bg-gray-100"
            >
              <X className="w-5 h-5" />
            </button>
            <h2 className="text-xl font-black uppercase tracking-tight mb-6">Edit Record</h2>

            <div className="space-y-4">
              {fields.map((f) => {
                if (formType === "mer" && f.key === "conditionSummary") {
                  return null
                }
                if (formType === "material-transfer" && MTF_READONLY_FIELDS.has(f.key)) {
                  return null
                }
                if (formType === "mer" && f.key === "line") {
                  return (
                    <div key={f.key} className="space-y-1">
                      <label className="text-xs font-black uppercase tracking-wider text-gray-500">{f.label}</label>
                      <select
                        value={editForm[f.key] ?? MER_LINES[0].value}
                        onChange={(e) => setEditForm((prev) => ({ ...prev, [f.key]: e.target.value }))}
                        className="w-full px-4 py-2.5 border border-gray-300 rounded-xl text-sm bg-white outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        {MER_LINES.map((l) => (
                          <option key={l.value} value={l.value}>{l.label}</option>
                        ))}
                      </select>
                    </div>
                  )
                }
                if (formType === "mer" && f.key === "shift") {
                  return (
                    <div key={f.key} className="space-y-1">
                      <label className="text-xs font-black uppercase tracking-wider text-gray-500">{f.label}</label>
                      <select
                        value={editForm[f.key] ?? MER_SHIFTS[0].value}
                        onChange={(e) => setEditForm((prev) => ({ ...prev, [f.key]: e.target.value }))}
                        className="w-full px-4 py-2.5 border border-gray-300 rounded-xl text-sm bg-white outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        {MER_SHIFTS.map((s) => (
                          <option key={s.value} value={s.value}>{s.value}</option>
                        ))}
                      </select>
                    </div>
                  )
                }
                return (
                  <div key={f.key} className="space-y-1">
                    <label className="text-xs font-black uppercase tracking-wider text-gray-500">{f.label}</label>
                    {f.type === "checkbox" ? (
                      <input
                        type="checkbox"
                        checked={!!editForm[f.key]}
                        onChange={(e) => setEditForm((prev) => ({ ...prev, [f.key]: e.target.checked }))}
                        className="w-5 h-5 rounded border-gray-300"
                      />
                    ) : f.type === "staff" ? (
                      <GmpStaffSelect
                        value={String(editForm[f.key] ?? "")}
                        onChange={(val) => setEditForm((prev) => ({ ...prev, [f.key]: val }))}
                        legacyValue={typeof editingRecord?.[f.key] === "string" ? editingRecord[f.key] : null}
                        required={!(formType === "uv-machine-3-in-1" && !editingRecord?.[f.key])}
                        className="w-full px-4 py-2.5 border border-gray-300 rounded-xl text-sm bg-white outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    ) : (
                      <input
                        type={f.type === "number" ? "number" : f.type === "date" ? "date" : "text"}
                        value={editForm[f.key] ?? ""}
                        onChange={(e) => setEditForm((prev) => ({ ...prev, [f.key]: e.target.value }))}
                        className="w-full px-4 py-2.5 border border-gray-300 rounded-xl text-sm outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    )}
                  </div>
                )
              })}

              {formType === "mer" && (
                <div className="space-y-2 pt-2 border-t border-gray-100">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-black uppercase tracking-wider text-gray-500">
                      Equipment Status (13 Machines)
                    </label>
                    <span className="text-xs font-bold text-gray-500">
                      {MER_EQUIPMENTS.filter((eq) => editForm[eq.key] !== "NOT_GOOD").length}/13 Good
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {MER_EQUIPMENTS.map((eq) => {
                      const status: MerEquipmentStatus =
                        editForm[eq.key] === "NOT_GOOD" ? "NOT_GOOD" : "GOOD"
                      return (
                        <div
                          key={eq.key}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-gray-200 bg-gray-50/60"
                        >
                          <span className="text-xs font-bold text-gray-800 truncate">{eq.label}</span>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => setEditForm((prev) => ({ ...prev, [eq.key]: "GOOD" }))}
                              className={`px-2 py-1 rounded-lg text-[11px] font-black transition-colors ${
                                status === "GOOD"
                                  ? "bg-emerald-600 text-white"
                                  : "bg-white text-gray-500 border border-gray-200 hover:bg-gray-100"
                              }`}
                            >
                              √
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditForm((prev) => ({ ...prev, [eq.key]: "NOT_GOOD" }))}
                              className={`px-2 py-1 rounded-lg text-[11px] font-black transition-colors ${
                                status === "NOT_GOOD"
                                  ? "bg-red-600 text-white"
                                  : "bg-white text-gray-500 border border-gray-200 hover:bg-gray-100"
                              }`}
                            >
                              X
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-3 mt-6 pt-4 border-t border-gray-100">
              <button
                onClick={() => setEditingRecord(null)}
                className="px-5 py-2.5 rounded-xl font-black uppercase tracking-wider text-sm text-gray-600 hover:bg-gray-100 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={saveEdit}
                disabled={savingEdit}
                className="flex items-center px-5 py-2.5 bg-blue-700 hover:bg-blue-800 text-white rounded-xl font-black uppercase tracking-wider text-sm transition-colors shadow-md disabled:opacity-50"
              >
                <Save className="w-4 h-4 mr-2" /> {savingEdit ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </div>
        </div>
      )}

      <GenericSignatureModal
        isOpen={!!signingRecord}
        onClose={() => setSigningRecord(null)}
        onConfirm={handleVerify}
        userName={userName}
        role={isPmirOrMrForm(formType) ? "Verifier" : "Supervisor"}
        title="Verify & Sign Record"
        description={
          isPmirOrMrForm(formType)
            ? `Pilih pengesah (Firdaus / Hasmi) dan tandatangan untuk mengesahkan rekod ${FORM_TYPES.find(f => f.value === formType)?.label || formType}.`
            : formType === "dfgdr"
              ? `Tandatangan digital oleh Firdaus untuk mengesahkan rekod SGMP/22/DFGDR.`
              : `Tandatangan digital oleh ${userName} untuk mengesahkan rekod ${FORM_TYPES.find(f => f.value === formType)?.label || formType}.`
        }
        defaultSignatureUrl={userSignatureUrl}
        verifierOptions={
          isPmirOrMrForm(formType)
            ? PMIR_MR_VERIFIERS
            : formType === "dfgdr"
              ? ["Firdaus"]
              : undefined
        }
        defaultVerifier={
          isPmirOrMrForm(formType)
            ? normalizePmirMrVerifier(userName) || "Firdaus"
            : formType === "dfgdr"
              ? "Firdaus"
              : undefined
        }
      />

      <GenericSignatureModal
        isOpen={isBatchSignModalOpen}
        onClose={() => setIsBatchSignModalOpen(false)}
        onConfirm={async (signature: string, selectedVerifier?: string) => {
          setError("")
          const ids = pendingRecords.map(r => r.id)
          const verifierName = isPmirOrMrForm(formType)
            ? normalizePmirMrVerifier(selectedVerifier || "Firdaus") || "Firdaus"
            : formType === "dfgdr"
              ? selectedVerifier || "Firdaus"
              : userName
          const res = await batchVerifyMaintenanceRecords(formType, ids, verifierName, signature)
          if (res.success) {
            setIsBatchSignModalOpen(false)
            setBatchSuccessMsg(`Berjaya mengesahkan ${ids.length} rekod serentak!`)
            setTimeout(() => setBatchSuccessMsg(""), 5000)
            await fetchRecords()
          } else {
            setError(res.error || "Gagal mengesahkan rekod secara pukal.")
          }
        }}
        userName={userName}
        role={isPmirOrMrForm(formType) || formType === "dfgdr" ? "Verifier" : "Supervisor"}
        title={`Sahkan Semua (${pendingRecords.length} Rekod)`}
        description={
          isPmirOrMrForm(formType)
            ? `Pilih pengesah (Firdaus / Hasmi) dan tandatangan untuk mengesahkan ${pendingRecords.length} rekod ${FORM_TYPES.find(f => f.value === formType)?.label || formType}.`
            : formType === "dfgdr"
              ? `Tandatangan digital oleh Firdaus akan digunakan untuk mengesahkan ${pendingRecords.length} rekod SGMP/22/DFGDR yang belum disahkan.`
              : `Tandatangan digital oleh ${userName} akan digunakan untuk mengesahkan dan mengunci ${pendingRecords.length} rekod ${FORM_TYPES.find(f => f.value === formType)?.label || formType} yang belum disahkan.`
        }
        defaultSignatureUrl={userSignatureUrl}
        verifierOptions={
          isPmirOrMrForm(formType)
            ? PMIR_MR_VERIFIERS
            : formType === "dfgdr"
              ? ["Firdaus"]
              : undefined
        }
        defaultVerifier={
          isPmirOrMrForm(formType)
            ? normalizePmirMrVerifier(userName) || "Firdaus"
            : formType === "dfgdr"
              ? "Firdaus"
              : undefined
        }
      />
    </div>
  )
}
