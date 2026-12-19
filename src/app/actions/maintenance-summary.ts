"use server"

import { prisma } from "@/lib/prisma"
import type { Prisma } from "@prisma/client"
import { revalidatePath } from "next/cache"
import { isPmirOrMrForm, isValidPmirMrVerifier, normalizePmirMrVerifier } from "@/lib/maintenanceVerifiers"
import {
  getAccessInfo,
  hasAnyModule,
  GMP_SUMMARY_MODULES,
  GMP_REPORTS_MODULES,
} from "@/lib/access"
import { isAllowedGmpStaffNameFromDb } from "@/lib/gmpStaffServer"
import {
  MER_EQUIPMENTS,
  MER_LINES,
  MER_SHIFTS,
} from "@/app/forms/maintenance/mer/constants"
import {
  findStfDayOverride,
  getResolvedDfgdrDays,
  getResolvedDailyStfRecords,
  parseStfDayId,
} from "@/lib/gmp/finishedGoodsDistribution"
import {
  DEFAULT_DESTINATION,
  DEFAULT_DFGDR_PREPARED_BY,
  DEFAULT_DFGDR_VERIFIED_BY,
} from "@/lib/gmp/finishedGoodsDistributionTypes"

const MER_LINE_VALUES = new Set<string>(MER_LINES.map((l) => l.value))
const MER_SHIFT_VALUES = new Set<string>(MER_SHIFTS.map((s) => s.value))
const MER_EQUIPMENT_KEYS = MER_EQUIPMENTS.map((e) => e.key)

async function requireGmpSummaryAccess() {
  const access = await getAccessInfo()
  if (!access) {
    return { ok: false as const, error: "Sila log masuk terlebih dahulu." }
  }
  if (!hasAnyModule(access, GMP_SUMMARY_MODULES)) {
    return { ok: false as const, error: "Anda tidak mempunyai kebenaran GMP Summary." }
  }
  return { ok: true as const, access }
}

async function requireBatchVerifyAccess() {
  const access = await getAccessInfo()
  if (!access) {
    return { ok: false as const, error: "Sila log masuk terlebih dahulu." }
  }
  const allowed =
    hasAnyModule(access, [...GMP_SUMMARY_MODULES, ...GMP_REPORTS_MODULES]) ||
    access.role === "SUPERVISOR"
  if (!allowed) {
    return { ok: false as const, error: "Anda tidak mempunyai kebenaran untuk mengesahkan rekod." }
  }
  return { ok: true as const, access }
}

export async function getMaintenanceSummaryRecords(
  formType: string,
  startDate?: string,
  endDate?: string
) {
  try {
    const authCheck = await requireGmpSummaryAccess()
    if (!authCheck.ok) {
      return { success: false, error: authCheck.error, data: [] }
    }
    const where: any = {}
    if (startDate && endDate) {
      where.date = {
        gte: new Date(startDate),
        lte: new Date(endDate + "T23:59:59"),
      }
    }

    let data: any[] = []
    switch (formType) {
      case "lighting":
        data = await prisma.maintenanceLighting.findMany({ where, orderBy: { date: "desc" } })
        break
      case "finished-goods":
        data = await prisma.maintenanceFinishedGoods.findMany({ where, orderBy: { date: "desc" } })
        break
      case "waste-management":
        data = await prisma.maintenanceWasteManagement.findMany({ where, orderBy: { date: "desc" } })
        break
      case "waste-disposal":
        data = await prisma.maintenanceWasteDisposal.findMany({ where, orderBy: { date: "desc" } })
        break
      case "food-handler":
        data = await prisma.maintenanceFoodHandler.findMany({ where, orderBy: { date: "desc" } })
        break
      case "chemical-control":
        data = await prisma.maintenanceChemical.findMany({ where, orderBy: { date: "desc" } })
        break
      case "cleaning":
        data = await prisma.maintenanceCleaning.findMany({ where, orderBy: { date: "desc" } })
        break
      case "cip":
        data = await prisma.maintenanceCIP.findMany({ where, orderBy: { date: "desc" } })
        break
      case "maintenance-record":
        data = await prisma.maintenanceEquipmentRecord.findMany({ where, orderBy: { date: "desc" } })
        break
      case "pmir":
        data = await prisma.maintenancePreventiveInspection.findMany({ where, orderBy: { date: "desc" } })
        break
      case "pmr":
        data = await prisma.maintenancePreventiveRecord.findMany({ where, orderBy: { date: "desc" } })
        break
      case "fbsr":
        data = await prisma.maintenanceFiltrationBackwash.findMany({ where, orderBy: { date: "desc" } })
        break
      case "mgl":
        data = await prisma.productionGlassLog.findMany({ orderBy: { createdAt: "desc" } })
        data = data.map(d => ({ ...d, date: d.createdAt }))
        break
      case "mgb":
        data = await prisma.productionGlassBreakage.findMany({ orderBy: { createdAt: "desc" } })
        data = data.map(d => ({ ...d, date: d.createdAt }))
        break
      case "mwl":
        data = await prisma.productionWoodLog.findMany({ orderBy: { createdAt: "desc" } })
        data = data.map(d => ({ ...d, date: d.createdAt }))
        break
      case "mwb":
        data = await prisma.productionWoodBreakage.findMany({ orderBy: { createdAt: "desc" } })
        data = data.map(d => ({ ...d, date: d.createdAt }))
        break
      case "mpl":
        data = await prisma.productionPlasticLog.findMany({ orderBy: { createdAt: "desc" } })
        data = data.map(d => ({ ...d, date: d.createdAt }))
        break
      case "mpb":
        data = await prisma.productionPlasticBreakage.findMany({ orderBy: { createdAt: "desc" } })
        data = data.map(d => ({ ...d, date: d.createdAt }))
        break
      case "lfcr":
        data = await prisma.productionLightingFixture.findMany({ where, orderBy: { date: "desc" } })
        break
      case "ivvi":
        data = await prisma.securityIncomingVehicle.findMany({ where, orderBy: { date: "desc" } })
        break
      case "vchif":
        data = await prisma.securityVehicleHygiene.findMany({ where, orderBy: { date: "desc" } })
        break
      case "dqip":
        data = await prisma.maintenanceDQIP.findMany({ where, orderBy: { date: "desc" } })
        break
      case "qcdr":
        data = await prisma.maintenanceQCDR.findMany({ where, orderBy: { date: "desc" } })
        break
      case "fpir":
        data = await prisma.maintenanceFPIR.findMany({ where, orderBy: { date: "desc" } })
        break
      case "wqtr":
        data = await prisma.maintenanceWQTR.findMany({ where, orderBy: { date: "desc" } })
        break
      case "sef":
        data = await (prisma as any).maintenanceSEF.findMany({ where, orderBy: { date: "desc" } })
        break
      case "rmir-w":
        data = await prisma.maintenanceRMIRW.findMany({ where, orderBy: { date: "desc" } })
        break
      case "material-transfer": {
        const mtfWhere: Prisma.MaintenanceMTFWhereInput = {}
        if (startDate && endDate) {
          mtfWhere.transferDate = {
            gte: new Date(startDate),
            lte: new Date(endDate + "T23:59:59"),
          }
        }
        const mtfRows = await prisma.maintenanceMTF.findMany({
          where: mtfWhere,
          orderBy: { transferDate: "desc" },
        })
        data = mtfRows.map((r) => {
          const dt = new Date(r.transferDate)
          const transferTime = dt.toLocaleTimeString("en-US", {
            timeZone: "Asia/Kuala_Lumpur",
            hour: "2-digit",
            minute: "2-digit",
            hour12: true,
          })
          const parts: string[] = []
          const bottles = Array.isArray(r.bottles) ? (r.bottles as Array<{ size?: string; totalBag?: number; totalPieces?: number; entries?: unknown[] }>) : []
          for (const b of bottles) {
            if ((b.totalBag ?? 0) > 0 || (Array.isArray(b.entries) && b.entries.length > 0)) {
              parts.push(`Bottle ${b.size}: ${b.totalBag ?? 0} bag (${b.totalPieces ?? 0} pcs)`)
            }
          }
          const labels = Array.isArray(r.labels) ? (r.labels as Array<{ size?: string; quantityRoll?: string }>) : []
          if (labels.length > 0) {
            parts.push(`Label: ${labels.map((l) => `${l.size} (${l.quantityRoll || "0"} roll)`).join(", ")}`)
          }
          const cartons = Array.isArray(r.cartonBoxes) ? (r.cartonBoxes as Array<{ size?: string; quantityPcs?: string }>) : []
          if (cartons.length > 0) {
            parts.push(`Carton: ${cartons.map((c) => `${c.size} (${c.quantityPcs || "0"} pcs)`).join(", ")}`)
          }
          const caps = Array.isArray(r.caps) ? (r.caps as Array<{ type?: string; quantityBox?: string }>) : []
          if (caps.length > 0) {
            parts.push(`Cap: ${caps.map((c) => `${c.type} (${c.quantityBox || "0"} box)`).join(", ")}`)
          }
          return {
            ...r,
            date: r.transferDate,
            transferTime,
            preparedByText: (r.preparedBy || []).join(" / "),
            receivedByText: (r.receivedBy || []).join(" / "),
            materialSummary: parts.join(" · ") || "-",
          }
        })
        break
      }
      case "cclr":
        data = await prisma.productionChemicalControlList.findMany({ where, orderBy: [{ no: "asc" }, { createdAt: "asc" }] })
        break
      case "pcs":
        data = await prisma.maintenancePestControlSchedule.findMany({ where, orderBy: { date: "desc" } })
        break
      case "pcdm":
        data = await prisma.maintenancePestControlDaily.findMany({ where, orderBy: { date: "desc" } })
        break
      case "ftdm":
        data = await prisma.maintenanceFlyTrapDaily.findMany({ where, orderBy: { date: "desc" } })
        break
      case "fuv":
        data = await prisma.maintenanceHazardProcessControl.findMany({ where, orderBy: { date: "desc" } })
        break
      case "uv-machine-3-in-1":
        data = await prisma.productionUVMachineChecklist.findMany({ where, orderBy: { date: "desc" } })
        break
      case "ieml":
        data = await prisma.productionInstrumentMasterList.findMany({
          where,
          orderBy: [{ date: "desc" }, { srNo: "asc" }],
        })
        break
      case "excs":
        data = await prisma.productionExternalCalibrationSchedule.findMany({
          where,
          orderBy: [{ date: "desc" }, { srNo: "asc" }],
        })
        break
      case "mer": {
        const merRecords = await prisma.maintenanceMonitoringEquipment.findMany({
          where,
          orderBy: [{ date: "desc" }, { line: "asc" }, { shift: "asc" }],
        })
        const equipmentKeys = [
          "autoScrambler",
          "threeInOne",
          "blower",
          "labeling",
          "printer",
          "weighing",
          "sealer",
          "roboticArm",
          "wrapping",
          "airCompressor",
          "rawWaterTankPump",
          "rawTank",
          "filteredTank",
        ] as const
        data = merRecords.map((r) => {
          const notGoodCount = equipmentKeys.filter((k) => r[k] === "NOT_GOOD").length
          const goodCount = equipmentKeys.length - notGoodCount
          return {
            ...r,
            conditionSummary:
              notGoodCount === 0
                ? `${goodCount}/13 Good (√)`
                : `${goodCount}/13 Good · ${notGoodCount} Not Good (X)`,
          }
        })
        break
      }
      case "retention-sample": {
        const sampleWhere: any = {}
        if (startDate && endDate) {
          sampleWhere.sampleDateTime = {
            gte: new Date(startDate),
            lte: new Date(endDate + "T23:59:59"),
          }
        }
        const records = await prisma.retentionSampleRecord.findMany({
          where: sampleWhere,
          orderBy: { sampleDateTime: "desc" },
        })
        data = records.map((r) => {
          const dt = new Date(r.sampleDateTime)
          const time = dt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: true })
          return {
            ...r,
            date: r.sampleDateTime,
            time,
          }
        })
        break
      }
      case "product-recall": {
        const recallWhere: any = {}
        if (startDate && endDate) {
          recallWhere.recallDate = {
            gte: new Date(startDate),
            lte: new Date(endDate + "T23:59:59"),
          }
        }
        const recalls = await prisma.productRecall.findMany({
          where: recallWhere,
          include: { items: true },
          orderBy: { recallDate: "desc" },
        })
        data = recalls.map((r) => ({
          ...r,
          date: r.recallDate,
          itemCount: r.items.length,
          totalQty: r.items.reduce((sum, i) => sum + (Number(i.quantity) || 0), 0),
          verifiedBy: "Recorded",
        }))
        break
      }
      case "well-flowrate": {
        const wfWhere: any = {}
        if (startDate && endDate) {
          wfWhere.dateTime = {
            gte: new Date(startDate),
            lte: new Date(endDate + "T23:59:59"),
          }
        }
        const rows = await prisma.productionWellFlowrate.findMany({
          where: wfWhere,
          orderBy: { dateTime: "desc" },
        })
        data = rows.map((r) => ({
          ...r,
          date: r.dateTime,
          verifiedBy: "Recorded",
        }))
        break
      }
      case "water-quality-ro": {
        const roWhere: any = {}
        if (startDate && endDate) {
          roWhere.dateTime = {
            gte: new Date(startDate),
            lte: new Date(endDate + "T23:59:59"),
          }
        }
        const rows = await prisma.productionWaterQualityRO.findMany({
          where: roWhere,
          orderBy: { dateTime: "desc" },
        })
        data = rows.map((r) => ({
          ...r,
          date: r.dateTime,
          verifiedBy: "Recorded",
        }))
        break
      }
      case "pallet-transfer": {
        const ptWhere: any = {}
        if (startDate && endDate) {
          ptWhere.occurredAt = {
            gte: new Date(startDate),
            lte: new Date(endDate + "T23:59:59"),
          }
        }
        const transfers = await prisma.palletTransfer.findMany({
          where: ptWhere,
          include: {
            fromCustodian: { select: { name: true } },
            toCustodian: { select: { name: true } },
            lines: { select: { quantity: true } },
          },
          orderBy: { occurredAt: "desc" },
        })
        data = transfers.map((t) => ({
          id: t.id,
          date: t.occurredAt,
          transferNo: t.transferNo,
          movementType: t.movementType,
          fromCustodianName: t.fromCustodian?.name || "-",
          toCustodianName: t.toCustodian?.name || "-",
          totalPallets: t.lines.reduce((sum, l) => sum + (Number(l.quantity) || 0), 0),
          driverName: t.driverName || "-",
          vehicleNo: t.vehicleNo || "-",
          status: t.status,
          remarks: t.remarks || "",
          verifiedBy: t.status,
          isLocked: true,
        }))
        break
      }
      case "stf": {
        const stfRecords = await getResolvedDailyStfRecords()
        const filtered = stfRecords.filter((r) => {
          if (startDate && r.transferDate < startDate) return false
          if (endDate && r.transferDate > endDate) return false
          return true
        })
        data = filtered.map((r) => ({
          id: r.id,
          date: r.transferDate,
          handoverNumber: r.dayDate && r.handoverNumbers.length > 0 ? r.handoverNumbers.join(", ") : r.handoverNumber,
          transferTo: r.transferTo,
          transferTime: r.transferTime || "-",
          totalBoxes: r.totalBoxes,
          senderName: r.senderName,
          recipientName: r.recipientName || "Pending",
          status: r.status,
          remarks: r.remarks,
          // STF uses Handover signatures + digital company stamps (no separate GMP verify sign)
          verifiedBy: r.showRecipientStamp
            ? `Stamped (${r.recipientName || "BOMSB"})`
            : "Stamped (Sender)",
        }))
        break
      }
      case "dfgdr": {
        const dfgdrDays = await getResolvedDfgdrDays()
        const filtered = dfgdrDays.filter((d) => {
          if (startDate && d.distributionDate < startDate) return false
          if (endDate && d.distributionDate > endDate) return false
          return true
        })
        data = filtered.map((d) => ({
          id: d.distributionDate,
          date: d.distributionDate,
          distributionDate: d.distributionDate,
          rowCount: d.rows.length,
          totalBoxes: d.totalBoxes,
          handoverRefs: d.handoverNumbers.join(", ") || "Manual",
          preparedBy: d.preparedBy,
          remarks: d.remarks,
          verifiedBy: d.verifiedBy,
          verifiedSignature: d.verifiedSignature,
        }))
        break
      }
      default:
        return { success: false, error: "Invalid form type" }
    }

    return { success: true, data }
  } catch (error: any) {
    console.error("Error fetching maintenance summary:", error)
    return { success: false, error: error.message || "Failed to load records." }
  }
}

type SummaryModelUpdateConfig = {
  delegate: () => {
    findUnique: (args: { where: { id: string }; select: Record<string, boolean> }) => Promise<Record<string, unknown> | null>
    update: (args: { where: { id: string }; data: Record<string, unknown> }) => Promise<unknown>
  }
  stringFields?: readonly string[]
  nullableStringFields?: readonly string[]
  boolFields?: readonly string[]
  numberFields?: readonly string[]
  staffFields?: readonly string[]
  nullableStaffFields?: readonly string[]
  checkLocked?: boolean
  revalidatePaths?: readonly string[]
}

const PCDM_STATION_FIELDS = Array.from({ length: 18 }, (_, i) => `station${i + 1}`)
const FTDM_STATION_FIELDS = Array.from({ length: 4 }, (_, i) => `station${i + 1}`)

const SUMMARY_UPDATE_CONFIGS: Record<string, SummaryModelUpdateConfig> = {
  lighting: {
    delegate: () => prisma.maintenanceLighting as unknown as ReturnType<SummaryModelUpdateConfig["delegate"]>,
    stringFields: ["coverageArea", "results"],
    nullableStringFields: ["action"],
    staffFields: ["performedBy"],
  },
  "finished-goods": {
    delegate: () => prisma.maintenanceFinishedGoods as unknown as ReturnType<SummaryModelUpdateConfig["delegate"]>,
    numberFields: ["qtyDamage425x24", "qtyDamage425x6", "qtyDamage800x12", "qtyDamage800x20"],
    nullableStringFields: ["actionTaken", "remarks"],
    staffFields: ["performedBy"],
  },
  "waste-management": {
    delegate: () => prisma.maintenanceWasteManagement as unknown as ReturnType<SummaryModelUpdateConfig["delegate"]>,
    nullableStringFields: [
      "line",
      "shift",
      "recyclePlasticBottle",
      "recycleCap",
      "recycleCartonBox",
      "recycleLabel",
      "recycleOthers",
      "disposalPlasticBottle",
      "disposalCap",
      "disposalCartonBox",
      "disposalLabel",
      "disposalOthers",
    ],
    staffFields: ["checkedBy"],
    revalidatePaths: ["/forms/maintenance/waste-management", "/forms/maintenance/reports/waste-management"],
  },
  "waste-disposal": {
    delegate: () => prisma.maintenanceWasteDisposal as unknown as ReturnType<SummaryModelUpdateConfig["delegate"]>,
    stringFields: ["line", "inspectionTime"],
    boolFields: ["feederArea", "labelArea", "fillingArea", "packagingArea", "changingRoom"],
    staffFields: ["checkedBy"],
  },
  "food-handler": {
    delegate: () => prisma.maintenanceFoodHandler as unknown as ReturnType<SummaryModelUpdateConfig["delegate"]>,
    stringFields: ["employeeName"],
    boolFields: ["hairnet", "facemask", "cleanUniform", "shoes", "glove", "fingernails", "noJewellery"],
    staffFields: ["checkedBy"],
  },
  "chemical-control": {
    delegate: () => prisma.maintenanceChemical as unknown as ReturnType<SummaryModelUpdateConfig["delegate"]>,
    stringFields: ["chemicalCode", "timeTaken", "takenBy"],
    nullableStringFields: ["timeReturn", "returnBy"],
  },
  cleaning: {
    delegate: () => prisma.maintenanceCleaning as unknown as ReturnType<SummaryModelUpdateConfig["delegate"]>,
    stringFields: ["shift", "section"],
    nullableStringFields: ["line"],
    staffFields: ["checkedBy"],
  },
  "maintenance-record": {
    delegate: () => prisma.maintenanceEquipmentRecord as unknown as ReturnType<SummaryModelUpdateConfig["delegate"]>,
    nullableStringFields: ["remarks"],
    staffFields: ["checkedBy"],
  },
  pmir: {
    delegate: () => prisma.maintenancePreventiveInspection as unknown as ReturnType<SummaryModelUpdateConfig["delegate"]>,
    stringFields: ["time"],
    nullableStringFields: ["line"],
    staffFields: ["checkedBy"],
    revalidatePaths: ["/forms/maintenance/pmir", "/forms/maintenance/reports/pmir"],
  },
  pmr: {
    delegate: () => prisma.maintenancePreventiveRecord as unknown as ReturnType<SummaryModelUpdateConfig["delegate"]>,
    stringFields: ["line"],
    staffFields: ["checkedBy"],
  },
  fbsr: {
    delegate: () => prisma.maintenanceFiltrationBackwash as unknown as ReturnType<SummaryModelUpdateConfig["delegate"]>,
    staffFields: ["doneBy"],
  },
  mgl: {
    delegate: () => prisma.productionGlassLog as unknown as ReturnType<SummaryModelUpdateConfig["delegate"]>,
    stringFields: ["inspectionMonth", "inspectionArea", "conditionOfGlass"],
    nullableStringFields: ["remarks"],
    staffFields: ["checkedBy"],
  },
  mgb: {
    delegate: () => prisma.productionGlassBreakage as unknown as ReturnType<SummaryModelUpdateConfig["delegate"]>,
    stringFields: ["inspectionMonth", "areaOfInterest", "causedBy"],
    nullableStringFields: ["nextCourseOfAction", "remarks"],
    staffFields: ["checkedBy"],
  },
  mwl: {
    delegate: () => prisma.productionWoodLog as unknown as ReturnType<SummaryModelUpdateConfig["delegate"]>,
    stringFields: ["inspectionMonth", "inspectionArea", "conditionOfWood"],
    nullableStringFields: ["remarks"],
    staffFields: ["checkedBy"],
  },
  mwb: {
    delegate: () => prisma.productionWoodBreakage as unknown as ReturnType<SummaryModelUpdateConfig["delegate"]>,
    stringFields: ["inspectionMonth", "areaOfInterest", "causedBy"],
    nullableStringFields: ["nextCourseOfAction", "remarks"],
    staffFields: ["checkedBy"],
  },
  mpl: {
    delegate: () => prisma.productionPlasticLog as unknown as ReturnType<SummaryModelUpdateConfig["delegate"]>,
    stringFields: ["inspectionMonth", "inspectionArea", "conditionOfPlastic"],
    nullableStringFields: ["remarks"],
    staffFields: ["checkedBy"],
  },
  mpb: {
    delegate: () => prisma.productionPlasticBreakage as unknown as ReturnType<SummaryModelUpdateConfig["delegate"]>,
    stringFields: ["inspectionMonth", "areaOfInterest", "causedBy"],
    nullableStringFields: ["nextCourseOfAction", "remarks"],
    staffFields: ["checkedBy"],
  },
  lfcr: {
    delegate: () => prisma.productionLightingFixture as unknown as ReturnType<SummaryModelUpdateConfig["delegate"]>,
    stringFields: ["cleaningLocation", "activityPerformed", "condition", "supervisedBy"],
    nullableStringFields: ["nextCourseOfAction"],
    staffFields: ["checkedBy"],
  },
  ivvi: {
    delegate: () => prisma.securityIncomingVehicle as unknown as ReturnType<SummaryModelUpdateConfig["delegate"]>,
    stringFields: ["vehicleNo", "companyName", "purpose", "product"],
    nullableStringFields: ["reason"],
    boolFields: ["visualInspection"],
    staffFields: ["checkedBy"],
  },
  vchif: {
    delegate: () => prisma.securityVehicleHygiene as unknown as ReturnType<SummaryModelUpdateConfig["delegate"]>,
    stringFields: ["companyName", "vehicleNo", "vehicleType", "driverName", "inspectorName"],
  },
  dqip: {
    delegate: () => prisma.maintenanceDQIP as unknown as ReturnType<SummaryModelUpdateConfig["delegate"]>,
    nullableStringFields: ["remarks"],
    staffFields: ["checkedBy"],
  },
  qcdr: {
    delegate: () => prisma.maintenanceQCDR as unknown as ReturnType<SummaryModelUpdateConfig["delegate"]>,
    staffFields: ["checkedBy"],
  },
  fpir: {
    delegate: () => prisma.maintenanceFPIR as unknown as ReturnType<SummaryModelUpdateConfig["delegate"]>,
    nullableStringFields: ["remarks"],
    staffFields: ["checkedBy"],
  },
  wqtr: {
    delegate: () => prisma.maintenanceWQTR as unknown as ReturnType<SummaryModelUpdateConfig["delegate"]>,
    staffFields: ["checkedBy"],
  },
  sef: {
    delegate: () =>
      (prisma as unknown as {
        maintenanceSEF: ReturnType<SummaryModelUpdateConfig["delegate"]>
      }).maintenanceSEF,
    nullableStringFields: ["remarks"],
    staffFields: ["checkedBy"],
  },
  "rmir-w": {
    delegate: () =>
      (prisma as unknown as {
        maintenanceRMIRW: ReturnType<SummaryModelUpdateConfig["delegate"]>
      }).maintenanceRMIRW,
    stringFields: ["itemName", "batchNo", "quantityReceived", "supplierName"],
    nullableStringFields: [
      "purchaseOrderNo",
      "invoiceNo",
      "quantityBalance",
      "transporterName",
      "toBeStoredAt",
      "typeOfPacking",
      "packagingOthers",
    ],
    staffFields: ["preparedBy"],
    revalidatePaths: ["/forms/maintenance/rmir-w", "/forms/maintenance/reports/rmir-w"],
  },
  "material-transfer": {
    delegate: () =>
      (prisma as unknown as {
        maintenanceMTF: ReturnType<SummaryModelUpdateConfig["delegate"]>
      }).maintenanceMTF,
    stringFields: ["transferInLocation"],
    nullableStringFields: ["remarks"],
    revalidatePaths: [
      "/forms/maintenance/material-transfer",
      "/forms/maintenance/reports/material-transfer",
    ],
  },
  cclr: {
    delegate: () =>
      (prisma as unknown as {
        productionChemicalControlList: ReturnType<SummaryModelUpdateConfig["delegate"]>
      }).productionChemicalControlList,
    numberFields: ["no"],
    stringFields: ["chemicalName"],
    nullableStringFields: [
      "hazardClassification",
      "useInstruction",
      "storageLocation",
      "responsiblePerson",
    ],
    revalidatePaths: ["/forms/maintenance/cclr", "/forms/maintenance/reports/cclr"],
  },
  cip: {
    delegate: () => prisma.maintenanceCIP as unknown as ReturnType<SummaryModelUpdateConfig["delegate"]>,
    stringFields: ["equipment", "productionLine", "cleaningStartTime", "cleaningEndTime"],
    nullableStringFields: ["overallQcResult"],
    staffFields: ["cleanedBy"],
    revalidatePaths: ["/forms/maintenance/cip", "/forms/maintenance/reports/cip"],
  },
  pcs: {
    delegate: () => prisma.maintenancePestControlSchedule as unknown as ReturnType<SummaryModelUpdateConfig["delegate"]>,
    stringFields: ["companyName", "servicedBy"],
    nullableStringFields: ["remark"],
  },
  pcdm: {
    delegate: () => prisma.maintenancePestControlDaily as unknown as ReturnType<SummaryModelUpdateConfig["delegate"]>,
    boolFields: PCDM_STATION_FIELDS,
    staffFields: ["checkedBy"],
  },
  ftdm: {
    delegate: () => prisma.maintenanceFlyTrapDaily as unknown as ReturnType<SummaryModelUpdateConfig["delegate"]>,
    boolFields: FTDM_STATION_FIELDS,
    staffFields: ["checkedBy"],
  },
  fuv: {
    delegate: () => prisma.maintenanceHazardProcessControl as unknown as ReturnType<SummaryModelUpdateConfig["delegate"]>,
    stringFields: ["shift"],
    nullableStringFields: ["remarks"],
    staffFields: ["checkedBy"],
    checkLocked: true,
    revalidatePaths: ["/forms/maintenance/fuv", "/forms/maintenance/reports/fuv"],
  },
  "uv-machine-3-in-1": {
    delegate: () => prisma.productionUVMachineChecklist as unknown as ReturnType<SummaryModelUpdateConfig["delegate"]>,
    nullableStringFields: ["line1Intensity", "line1OperatingHours", "line1RunningDays", "line2MachineStatus"],
    nullableStaffFields: ["line1Pic", "line2Pic"],
    revalidatePaths: ["/forms/maintenance/reports/uv-machine-3-in-1", "/forms/maintenance/uv-machine-3-in-1"],
  },
  "product-recall": {
    delegate: () => prisma.productRecall as unknown as ReturnType<SummaryModelUpdateConfig["delegate"]>,
    nullableStringFields: ["recallNo", "reason", "remarks"],
    stringFields: ["preparedByName"],
    revalidatePaths: ["/forms/maintenance/product-recall", "/forms/maintenance/reports/product-recall"],
  },
  "well-flowrate": {
    delegate: () => prisma.productionWellFlowrate as unknown as ReturnType<SummaryModelUpdateConfig["delegate"]>,
    nullableStringFields: ["well2", "well3", "well4", "well7", "well8", "well12", "remarks"],
    staffFields: ["picName"],
    revalidatePaths: ["/forms/maintenance/well-flowrate", "/forms/maintenance/reports/well-flowrate"],
  },
  "water-quality-ro": {
    delegate: () => prisma.productionWaterQualityRO as unknown as ReturnType<SummaryModelUpdateConfig["delegate"]>,
    stringFields: ["ph", "turbidity", "colour", "smell"],
    nullableStringFields: ["uvIntensity", "uvOperatingHours", "uvRunningDays", "remarks"],
    staffFields: ["picName"],
    revalidatePaths: ["/forms/maintenance/water-quality-ro", "/forms/maintenance/reports/water-quality-ro"],
  },
}

export async function updateMaintenanceRecord(formType: string, id: string, data: Record<string, unknown>) {
  try {
    const authCheck = await requireGmpSummaryAccess()
    if (!authCheck.ok) {
      return { success: false, error: authCheck.error }
    }

    if (formType === "mer") {
      const existingMer = await prisma.maintenanceMonitoringEquipment.findUnique({
        where: { id },
        select: { checkedBy: true },
      })
      if (!existingMer) {
        return { success: false, error: "Record not found." }
      }
      const updateData: Prisma.MaintenanceMonitoringEquipmentUpdateInput = {}
      if (data.line !== undefined) {
        if (typeof data.line !== "string" || !MER_LINE_VALUES.has(data.line)) {
          return { success: false, error: "Invalid MER line." }
        }
        updateData.line = data.line
      }
      if (data.shift !== undefined) {
        if (typeof data.shift !== "string" || !MER_SHIFT_VALUES.has(data.shift)) {
          return { success: false, error: "Invalid MER shift." }
        }
        updateData.shift = data.shift
      }
      if (data.inspectionTime !== undefined) {
        const trimmed = String(data.inspectionTime ?? "").trim()
        if (!trimmed) {
          return { success: false, error: "Inspection time is required." }
        }
        updateData.inspectionTime = trimmed
      }
      if (data.remarks !== undefined) {
        const trimmed = String(data.remarks ?? "").trim()
        updateData.remarks = trimmed || null
      }
      if (data.checkedBy !== undefined) {
        const trimmed = String(data.checkedBy ?? "").trim()
        if (!trimmed || !(await isAllowedGmpStaffNameFromDb(trimmed, existingMer.checkedBy))) {
          return { success: false, error: "Invalid Checked By staff selection." }
        }
        updateData.checkedBy = trimmed
      }
      for (const key of MER_EQUIPMENT_KEYS) {
        if (data[key] !== undefined) {
          if (data[key] !== "GOOD" && data[key] !== "NOT_GOOD") {
            return { success: false, error: `Invalid equipment status for ${key}.` }
          }
          updateData[key] = data[key]
        }
      }
      await prisma.maintenanceMonitoringEquipment.update({ where: { id }, data: updateData })
      revalidatePath("/forms/maintenance/mer")
      revalidatePath("/forms/maintenance/reports/mer")
      revalidatePath("/forms/maintenance/summary")
      revalidatePath("/forms/maintenance/compliance")
      return { success: true }
    }

    if (formType === "retention-sample") {
      const updateData: Prisma.RetentionSampleRecordUpdateInput = {}
      if (data.sku !== undefined) updateData.sku = String(data.sku ?? "").trim()
      if (data.batchNo !== undefined) updateData.batchNo = String(data.batchNo ?? "").trim()
      if (data.preparedByName !== undefined) updateData.preparedByName = String(data.preparedByName ?? "").trim()
      if (data.remarks !== undefined) updateData.remarks = String(data.remarks ?? "").trim() || null
      if (data.amountSample !== undefined) {
        updateData.amountSample =
          typeof data.amountSample === "boolean"
            ? data.amountSample ? 1 : 0
            : Number(data.amountSample) || 1
      }
      await prisma.retentionSampleRecord.update({ where: { id }, data: updateData })
      revalidatePath("/forms/maintenance/reports/retention-sample")
      revalidatePath("/forms/maintenance/summary")
      revalidatePath("/forms/maintenance/compliance")
      return { success: true }
    }

    if (formType === "ieml") {
      const updateData: Prisma.ProductionInstrumentMasterListUpdateInput = {}
      if (data.srNo !== undefined) {
        const n = Number(data.srNo)
        updateData.srNo =
          data.srNo === "" || data.srNo === null || Number.isNaN(n) || n <= 0 ? null : Math.floor(n)
      }
      if (data.instrumentEquipmentName !== undefined) {
        updateData.instrumentEquipmentName = String(data.instrumentEquipmentName ?? "").trim()
      }
      if (data.model !== undefined) updateData.model = String(data.model ?? "").trim() || null
      if (data.location !== undefined) updateData.location = String(data.location ?? "").trim() || null
      if (data.qualificationStatus !== undefined) {
        updateData.qualificationStatus = String(data.qualificationStatus ?? "").trim() || null
      }
      if (data.operationCalibrationSop !== undefined) {
        updateData.operationCalibrationSop = String(data.operationCalibrationSop ?? "").trim() || null
      }
      if (data.historyCard !== undefined) updateData.historyCard = String(data.historyCard ?? "").trim() || null
      if (data.updateExternalCalibrationSchedule !== undefined) {
        updateData.updateExternalCalibrationSchedule =
          String(data.updateExternalCalibrationSchedule ?? "").trim() || null
      }
      if (data.preparedBy !== undefined) updateData.preparedBy = String(data.preparedBy ?? "").trim()

      await prisma.productionInstrumentMasterList.update({ where: { id }, data: updateData })
      revalidatePath("/forms/maintenance/ieml")
      revalidatePath("/forms/maintenance/reports/ieml")
      revalidatePath("/forms/maintenance/summary")
      revalidatePath("/forms/maintenance/compliance")
      return { success: true }
    }

    if (formType === "excs") {
      const updateData: Prisma.ProductionExternalCalibrationScheduleUpdateInput = {}
      if (data.srNo !== undefined) {
        const n = Number(data.srNo)
        updateData.srNo =
          data.srNo === "" || data.srNo === null || Number.isNaN(n) || n <= 0 ? null : Math.floor(n)
      }
      if (data.instrumentEquipment !== undefined) {
        updateData.instrumentEquipment = String(data.instrumentEquipment ?? "").trim()
      }
      if (data.thirdParty !== undefined) updateData.thirdParty = String(data.thirdParty ?? "").trim()
      if (data.frequency !== undefined) updateData.frequency = String(data.frequency ?? "").trim()
      if (data.tolerance !== undefined) updateData.tolerance = String(data.tolerance ?? "").trim() || null
      if (data.calibrationDueSign !== undefined) {
        updateData.calibrationDueSign = String(data.calibrationDueSign ?? "").trim() || null
      }
      if (data.calibrationDueDate !== undefined) {
        if (!data.calibrationDueDate) {
          updateData.calibrationDueDate = null
        } else if (typeof data.calibrationDueDate === "string") {
          const [y, m, d] = data.calibrationDueDate.split("-").map(Number)
          updateData.calibrationDueDate =
            y && m && d
              ? new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0))
              : new Date(data.calibrationDueDate)
        }
      }
      if (data.preparedBy !== undefined) updateData.preparedBy = String(data.preparedBy ?? "").trim()

      await prisma.productionExternalCalibrationSchedule.update({ where: { id }, data: updateData })
      revalidatePath("/forms/maintenance/excs")
      revalidatePath("/forms/maintenance/reports/excs")
      revalidatePath("/forms/maintenance/summary")
      revalidatePath("/forms/maintenance/compliance")
      return { success: true }
    }

    if (formType === "stf") {
      const transferTo = String(data.transferTo ?? "").trim() || DEFAULT_DESTINATION
      const transferTime = String(data.transferTime ?? "").trim()
      const remarks = String(data.remarks ?? "").trim() || null
      const dayDate = parseStfDayId(id)
      if (dayDate) {
        // Daily form: edit its day override (create one that only sets these fields).
        const existing = await findStfDayOverride(dayDate)
        if (existing) {
          await prisma.gmpStockTransferOverride.update({
            where: { id: existing.id },
            data: { transferTo, transferTime, remarks },
          })
        } else {
          await prisma.gmpStockTransferOverride.create({
            data: {
              handoverId: null,
              isManual: false,
              transferDate: new Date(`${dayDate}T00:00:00.000Z`),
              transferTo,
              transferTime,
              remarks,
            },
          })
        }
      } else if (id.startsWith("ho:")) {
        const handoverId = id.slice(3)
        await prisma.gmpStockTransferOverride.upsert({
          where: { handoverId },
          update: { transferTo, transferTime, remarks },
          create: { handoverId, isManual: false, transferTo, transferTime, remarks },
        })
      } else {
        await prisma.gmpStockTransferOverride.update({
          where: { id },
          data: { transferTo, transferTime, remarks },
        })
      }
      revalidatePath("/forms/maintenance/stf")
      revalidatePath("/forms/maintenance/reports/stf")
      revalidatePath("/forms/maintenance/summary")
      return { success: true }
    }

    if (formType === "dfgdr") {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(id)) {
        return { success: false, error: "Tarikh DFGDR tidak sah." }
      }
      const parsedDate = new Date(`${id}T00:00:00.000Z`)
      const preparedBy = String(data.preparedBy ?? "").trim() || DEFAULT_DFGDR_PREPARED_BY
      const remarks = String(data.remarks ?? "").trim() || null
      await prisma.gmpDfgdrRecord.upsert({
        where: { distributionDate: parsedDate },
        update: { preparedBy, remarks },
        create: { distributionDate: parsedDate, preparedBy, remarks },
      })
      revalidatePath("/forms/maintenance/dfgdr")
      revalidatePath("/forms/maintenance/reports/dfgdr")
      revalidatePath("/forms/maintenance/summary")
      revalidatePath("/forms/maintenance/compliance")
      return { success: true }
    }

    const config = SUMMARY_UPDATE_CONFIGS[formType]
    if (!config) {
      return { success: false, error: "Invalid form type" }
    }

    const delegate = config.delegate()
    const selectCols: Record<string, boolean> = {}
    for (const k of config.staffFields || []) selectCols[k] = true
    for (const k of config.nullableStaffFields || []) selectCols[k] = true
    if (config.checkLocked) selectCols.isLocked = true
    if (Object.keys(selectCols).length === 0) selectCols.id = true

    const existing = await delegate.findUnique({ where: { id }, select: selectCols })
    if (!existing) {
      return { success: false, error: "Record not found." }
    }
    if (config.checkLocked && existing.isLocked) {
      return {
        success: false,
        error: "Rekod ini telah disahkan dan dikunci oleh Penyelia / QC. Pengubahsuaian tidak dibenarkan.",
      }
    }

    const sanitizedData: Record<string, unknown> = {}

    for (const k of config.stringFields || []) {
      if (data[k] !== undefined) sanitizedData[k] = String(data[k] ?? "").trim()
    }
    for (const k of config.nullableStringFields || []) {
      if (data[k] !== undefined) {
        const trimmed = String(data[k] ?? "").trim()
        sanitizedData[k] = trimmed || null
      }
    }
    for (const k of config.boolFields || []) {
      if (data[k] !== undefined) sanitizedData[k] = Boolean(data[k])
    }
    for (const k of config.numberFields || []) {
      if (data[k] !== undefined) {
        const num = Number(data[k] ?? 0)
        if (!Number.isFinite(num)) {
          return { success: false, error: `Invalid numeric value for ${k}.` }
        }
        sanitizedData[k] = num
      }
    }
    for (const k of config.staffFields || []) {
      if (data[k] !== undefined) {
        const trimmed = String(data[k] ?? "").trim()
        const existingLegacy = typeof existing[k] === "string" ? (existing[k] as string) : null
        if (!(await isAllowedGmpStaffNameFromDb(trimmed, existingLegacy))) {
          return { success: false, error: `Invalid staff selection for ${k}.` }
        }
        sanitizedData[k] = trimmed
      }
    }
    for (const k of config.nullableStaffFields || []) {
      if (data[k] !== undefined) {
        const trimmed = String(data[k] ?? "").trim()
        const existingLegacy = typeof existing[k] === "string" ? (existing[k] as string) : null
        if (!trimmed) {
          const lineInUse =
            formType === "uv-machine-3-in-1" &&
            ((k === "line1Pic" &&
              (existingLegacy ||
                String(data.line1Intensity ?? "").trim() ||
                String(data.line1OperatingHours ?? "").trim() ||
                String(data.line1RunningDays ?? "").trim())) ||
              (k === "line2Pic" && (existingLegacy || String(data.line2MachineStatus ?? "").trim())))
          if (lineInUse) {
            return { success: false, error: `Staff name is required for ${k}.` }
          }
          sanitizedData[k] = null
        } else {
          if (!(await isAllowedGmpStaffNameFromDb(trimmed, existingLegacy))) {
            return { success: false, error: `Invalid staff selection for ${k}.` }
          }
          sanitizedData[k] = trimmed
        }
      }
    }

    await delegate.update({ where: { id }, data: sanitizedData })

    for (const path of config.revalidatePaths || []) {
      revalidatePath(path)
    }
    revalidatePath("/forms/maintenance/summary")
    revalidatePath("/forms/maintenance/compliance")
    return { success: true }
  } catch (error: unknown) {
    if (typeof error === "object" && error !== null && "code" in error && (error as { code?: string }).code === "P2002") {
      return { success: false, error: "Rekod untuk tarikh, line dan syif ini sudah wujud." }
    }
    const message = error instanceof Error ? error.message : "Failed to update record."
    console.error("Error updating maintenance record:", error)
    return { success: false, error: message }
  }
}

export async function deleteMaintenanceRecord(formType: string, id: string) {
  try {
    const authCheck = await requireGmpSummaryAccess()
    if (!authCheck.ok) {
      return { success: false, error: authCheck.error }
    }

    switch (formType) {
      case "lighting":
        await prisma.maintenanceLighting.delete({ where: { id } })
        break
      case "finished-goods":
        await prisma.maintenanceFinishedGoods.delete({ where: { id } })
        break
      case "waste-management":
        await prisma.maintenanceWasteManagement.delete({ where: { id } })
        revalidatePath("/forms/maintenance/waste-management")
        revalidatePath("/forms/maintenance/reports/waste-management")
        break
      case "waste-disposal":
        await prisma.maintenanceWasteDisposal.delete({ where: { id } })
        break
      case "food-handler":
        await prisma.maintenanceFoodHandler.delete({ where: { id } })
        break
      case "chemical-control":
        await prisma.maintenanceChemical.delete({ where: { id } })
        break
      case "cleaning":
        await prisma.maintenanceCleaning.delete({ where: { id } })
        break
      case "cip":
        await prisma.maintenanceCIP.delete({ where: { id } })
        revalidatePath("/forms/maintenance/cip")
        revalidatePath("/forms/maintenance/reports/cip")
        break
      case "maintenance-record":
        await prisma.maintenanceEquipmentRecord.delete({ where: { id } })
        break
      case "pmir":
        await prisma.maintenancePreventiveInspection.delete({ where: { id } })
        revalidatePath("/forms/maintenance/pmir")
        revalidatePath("/forms/maintenance/reports/pmir")
        break
      case "pmr":
        await prisma.maintenancePreventiveRecord.delete({ where: { id } })
        break
      case "fbsr":
        await prisma.maintenanceFiltrationBackwash.delete({ where: { id } })
        break
      case "mgl":
        await prisma.productionGlassLog.delete({ where: { id } })
        break
      case "mgb":
        await prisma.productionGlassBreakage.delete({ where: { id } })
        break
      case "mwl":
        await prisma.productionWoodLog.delete({ where: { id } })
        break
      case "mwb":
        await prisma.productionWoodBreakage.delete({ where: { id } })
        break
      case "mpl":
        await prisma.productionPlasticLog.delete({ where: { id } })
        break
      case "mpb":
        await prisma.productionPlasticBreakage.delete({ where: { id } })
        break
      case "lfcr":
        await prisma.productionLightingFixture.delete({ where: { id } })
        break
      case "ivvi":
        await prisma.securityIncomingVehicle.delete({ where: { id } })
        break
      case "vchif":
        await prisma.securityVehicleHygiene.delete({ where: { id } })
        break
      case "dqip":
        await prisma.maintenanceDQIP.delete({ where: { id } })
        break
      case "qcdr":
        await prisma.maintenanceQCDR.delete({ where: { id } })
        break
      case "fpir":
        await prisma.maintenanceFPIR.delete({ where: { id } })
        break
      case "wqtr":
        await prisma.maintenanceWQTR.delete({ where: { id } })
        break
      case "sef":
        await (prisma as any).maintenanceSEF.delete({ where: { id } })
        break
      case "rmir-w":
        await prisma.maintenanceRMIRW.delete({ where: { id } })
        revalidatePath("/forms/maintenance/rmir-w")
        revalidatePath("/forms/maintenance/reports/rmir-w")
        break
      case "material-transfer":
        await prisma.maintenanceMTF.delete({ where: { id } })
        revalidatePath("/forms/maintenance/material-transfer")
        revalidatePath("/forms/maintenance/reports/material-transfer")
        break
      case "cclr":
        await prisma.productionChemicalControlList.delete({ where: { id } })
        revalidatePath("/forms/maintenance/cclr")
        revalidatePath("/forms/maintenance/reports/cclr")
        break
      case "pcs":
        await prisma.maintenancePestControlSchedule.delete({ where: { id } })
        break
      case "pcdm":
        await prisma.maintenancePestControlDaily.delete({ where: { id } })
        break
      case "ftdm":
        await prisma.maintenanceFlyTrapDaily.delete({ where: { id } })
        break
      case "fuv": {
        const current = await prisma.maintenanceHazardProcessControl.findUnique({
          where: { id },
          select: { isLocked: true },
        })
        if (current?.isLocked) {
          return {
            success: false,
            error: "Rekod yang telah disahkan dan dikunci oleh Penyelia / QC tidak boleh dipadam.",
          }
        }
        await prisma.maintenanceHazardProcessControl.delete({ where: { id } })
        revalidatePath("/forms/maintenance/fuv")
        revalidatePath("/forms/maintenance/reports/fuv")
        break
      }
      case "retention-sample":
        await prisma.retentionSampleRecord.delete({ where: { id } })
        revalidatePath("/forms/maintenance/reports/retention-sample")
        break
      case "uv-machine-3-in-1":
        await prisma.productionUVMachineChecklist.delete({ where: { id } })
        revalidatePath("/forms/maintenance/reports/uv-machine-3-in-1")
        revalidatePath("/forms/maintenance/uv-machine-3-in-1")
        break
      case "ieml":
        await prisma.productionInstrumentMasterList.delete({ where: { id } })
        revalidatePath("/forms/maintenance/ieml")
        revalidatePath("/forms/maintenance/reports/ieml")
        break
      case "excs":
        await prisma.productionExternalCalibrationSchedule.delete({ where: { id } })
        revalidatePath("/forms/maintenance/excs")
        revalidatePath("/forms/maintenance/reports/excs")
        break
      case "mer":
        await prisma.maintenanceMonitoringEquipment.delete({ where: { id } })
        revalidatePath("/forms/maintenance/mer")
        revalidatePath("/forms/maintenance/reports/mer")
        break
      case "product-recall":
        await prisma.productRecall.delete({ where: { id } })
        revalidatePath("/forms/maintenance/product-recall")
        revalidatePath("/forms/maintenance/reports/product-recall")
        break
      case "well-flowrate":
        await prisma.productionWellFlowrate.delete({ where: { id } })
        revalidatePath("/forms/maintenance/well-flowrate")
        revalidatePath("/forms/maintenance/reports/well-flowrate")
        break
      case "water-quality-ro":
        await prisma.productionWaterQualityRO.delete({ where: { id } })
        revalidatePath("/forms/maintenance/water-quality-ro")
        revalidatePath("/forms/maintenance/reports/water-quality-ro")
        break
      case "pallet-transfer":
        return { success: false, error: "Sila urus atau batalkan rekod Pallet Ledger terus di tab Pallet Ledger." }
      case "stf": {
        const dayDate = parseStfDayId(id)
        if (dayDate) {
          // A daily form is built from its handovers: deleting drops its edits only.
          await prisma.gmpStockTransferOverride.deleteMany({
            where: {
              isManual: false,
              handoverId: null,
              transferDate: new Date(`${dayDate}T00:00:00.000Z`),
            },
          })
        } else if (id.startsWith("ho:")) {
          await prisma.gmpStockTransferOverride.deleteMany({
            where: { handoverId: id.slice(3) },
          })
        } else {
          await prisma.gmpStockTransferOverride.delete({ where: { id } })
        }
        revalidatePath("/forms/maintenance/stf")
        revalidatePath("/forms/maintenance/reports/stf")
        break
      }
      case "dfgdr": {
        if (/^\d{4}-\d{2}-\d{2}$/.test(id)) {
          await prisma.gmpDfgdrRecord.deleteMany({
            where: { distributionDate: new Date(`${id}T00:00:00.000Z`) },
          })
        } else {
          await prisma.gmpDfgdrRecord.delete({ where: { id } })
        }
        revalidatePath("/forms/maintenance/dfgdr")
        revalidatePath("/forms/maintenance/reports/dfgdr")
        break
      }
      default:
        return { success: false, error: "Invalid form type" }
    }
    revalidatePath("/forms/maintenance/summary")
    revalidatePath("/forms/maintenance/compliance")
    return { success: true }
  } catch (error: any) {
    console.error("Error deleting maintenance record:", error)
    return { success: false, error: error.message || "Failed to delete record." }
  }
}

export async function verifyMaintenanceRecord(
  formType: string,
  id: string,
  verifiedBy: string,
  verifiedSignature: string
) {
  try {
    const authCheck = await requireGmpSummaryAccess()
    if (!authCheck.ok) {
      return { success: false, error: authCheck.error }
    }

    if (isPmirOrMrForm(formType)) {
      if (!isValidPmirMrVerifier(verifiedBy)) {
        return { success: false, error: "Verified By untuk SGMP/03/PMIR dan SGMP/04/MR mestilah Firdaus atau Hasmi." }
      }
      verifiedBy = normalizePmirMrVerifier(verifiedBy) || "Firdaus"
    }

    const data = { verifiedBy, verifiedSignature }

    switch (formType) {
      case "lighting":
        await prisma.maintenanceLighting.update({ where: { id }, data })
        break
      case "finished-goods":
        await prisma.maintenanceFinishedGoods.update({ where: { id }, data })
        break
      case "waste-management":
        await prisma.maintenanceWasteManagement.update({ where: { id }, data })
        break
      case "waste-disposal":
        await prisma.maintenanceWasteDisposal.update({ where: { id }, data })
        break
      case "food-handler":
        await prisma.maintenanceFoodHandler.update({ where: { id }, data })
        break
      case "chemical-control":
        await prisma.maintenanceChemical.update({ where: { id }, data })
        break
      case "cleaning":
        await prisma.maintenanceCleaning.update({ where: { id }, data })
        break
      case "cip":
        await prisma.maintenanceCIP.update({ where: { id }, data: { ...data, verifiedAt: new Date() } })
        revalidatePath("/forms/maintenance/reports/cip")
        break
      case "maintenance-record": {
        const rec = await prisma.maintenanceEquipmentRecord.findUnique({ where: { id } })
        const updateData: any = { verifiedBy, verifiedSignature }
        if (rec) {
          if (rec.signature800M) {
            updateData.verifiedBy800M = verifiedBy
            updateData.verifiedSig800M = verifiedSignature
          }
          if (rec.signature800N) {
            updateData.verifiedBy800N = verifiedBy
            updateData.verifiedSig800N = verifiedSignature
          }
          if (rec.signature425M) {
            updateData.verifiedBy425M = verifiedBy
            updateData.verifiedSig425M = verifiedSignature
          }
          if (rec.signature425N) {
            updateData.verifiedBy425N = verifiedBy
            updateData.verifiedSig425N = verifiedSignature
          }
        }
        await prisma.maintenanceEquipmentRecord.update({ where: { id }, data: updateData })
        revalidatePath("/forms/maintenance/reports/maintenance-record")
        break
      }
      case "pmir":
        await prisma.maintenancePreventiveInspection.update({ where: { id }, data })
        revalidatePath("/forms/maintenance/pmir")
        revalidatePath("/forms/maintenance/reports/pmir")
        break
      case "pmr":
        await prisma.maintenancePreventiveRecord.update({ where: { id }, data })
        break
      case "fbsr":
        await prisma.maintenanceFiltrationBackwash.update({ where: { id }, data })
        break
      case "mgl":
        await prisma.productionGlassLog.update({ where: { id }, data })
        break
      case "mgb":
        await prisma.productionGlassBreakage.update({ where: { id }, data })
        break
      case "mwl":
        await prisma.productionWoodLog.update({ where: { id }, data })
        break
      case "mwb":
        await prisma.productionWoodBreakage.update({ where: { id }, data })
        break
      case "mpl":
        await prisma.productionPlasticLog.update({ where: { id }, data })
        break
      case "mpb":
        await prisma.productionPlasticBreakage.update({ where: { id }, data })
        break
      case "lfcr":
        await prisma.productionLightingFixture.update({ where: { id }, data })
        break
      case "ivvi":
        await prisma.securityIncomingVehicle.update({ where: { id }, data })
        break
      case "vchif":
        await prisma.securityVehicleHygiene.update({ where: { id }, data })
        break
      case "dqip":
        await prisma.maintenanceDQIP.update({ where: { id }, data })
        break
      case "qcdr":
        await prisma.maintenanceQCDR.update({ where: { id }, data })
        break
      case "fpir":
        await prisma.maintenanceFPIR.update({ where: { id }, data })
        break
      case "wqtr":
        await prisma.maintenanceWQTR.update({ where: { id }, data })
        break
      case "sef":
        await (prisma as any).maintenanceSEF.update({ where: { id }, data: { ...data, verifiedAt: new Date() } })
        break
      case "rmir-w":
        await prisma.maintenanceRMIRW.update({ where: { id }, data: { ...data, verifiedAt: new Date() } })
        revalidatePath("/forms/maintenance/reports/rmir-w")
        break
      case "material-transfer":
        await prisma.maintenanceMTF.update({ where: { id }, data: { ...data, verifiedAt: new Date() } })
        revalidatePath("/forms/maintenance/reports/material-transfer")
        break
      case "cclr": {
        const verifiedAt = new Date()
        const updatedRow = await prisma.productionChemicalControlList.update({
          where: { id },
          data: { ...data, verifiedAt },
          select: { listId: true },
        })
        if (updatedRow.listId) {
          await prisma.$transaction([
            prisma.productionChemicalControlListDoc.update({
              where: { id: updatedRow.listId },
              data: { ...data, verifiedAt },
            }),
            prisma.productionChemicalControlList.updateMany({
              where: { listId: updatedRow.listId },
              data: { ...data, verifiedAt },
            }),
          ])
        }
        revalidatePath("/forms/maintenance/reports/cclr")
        break
      }
      case "pcs":
        await prisma.maintenancePestControlSchedule.update({ where: { id }, data })
        break
      case "pcdm":
        await prisma.maintenancePestControlDaily.update({ where: { id }, data })
        break
      case "ftdm":
        await prisma.maintenanceFlyTrapDaily.update({ where: { id }, data })
        break
      case "fuv":
        await prisma.maintenanceHazardProcessControl.update({
          where: { id },
          data: { ...data, isLocked: true },
        })
        revalidatePath("/forms/maintenance/fuv")
        revalidatePath("/forms/maintenance/reports/fuv")
        break
      case "retention-sample":
        await prisma.retentionSampleRecord.update({
          where: { id },
          data: {
            verifiedBy,
            verifiedSignature,
            verifiedAt: new Date(),
          },
        })
        revalidatePath("/forms/maintenance/reports/retention-sample")
        break
      case "uv-machine-3-in-1":
        await prisma.productionUVMachineChecklist.update({
          where: { id },
          data: {
            verifiedBy,
            verifiedSignature,
            verifiedAt: new Date(),
          },
        })
        revalidatePath("/forms/maintenance/reports/uv-machine-3-in-1")
        revalidatePath("/forms/maintenance/uv-machine-3-in-1")
        break
      case "ieml":
        await prisma.productionInstrumentMasterList.update({
          where: { id },
          data: {
            verifiedBy,
            verifiedSignature,
            verifiedAt: new Date(),
          },
        })
        revalidatePath("/forms/maintenance/ieml")
        revalidatePath("/forms/maintenance/reports/ieml")
        break
      case "excs":
        await prisma.productionExternalCalibrationSchedule.update({
          where: { id },
          data: {
            verifiedBy,
            verifiedSignature,
            verifiedAt: new Date(),
          },
        })
        revalidatePath("/forms/maintenance/excs")
        revalidatePath("/forms/maintenance/reports/excs")
        break
      case "mer":
        await prisma.maintenanceMonitoringEquipment.update({
          where: { id },
          data: {
            verifiedBy,
            verifiedSignature,
            verifiedAt: new Date(),
          },
        })
        revalidatePath("/forms/maintenance/mer")
        revalidatePath("/forms/maintenance/reports/mer")
        break
      case "dfgdr": {
        const verifier = verifiedBy?.trim() || DEFAULT_DFGDR_VERIFIED_BY
        const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(id)
          ? new Date(`${id}T00:00:00.000Z`)
          : null
        if (parsedDate) {
          await prisma.gmpDfgdrRecord.upsert({
            where: { distributionDate: parsedDate },
            update: { verifiedBy: verifier, verifiedSignature, verifiedAt: new Date() },
            create: {
              distributionDate: parsedDate,
              preparedBy: DEFAULT_DFGDR_PREPARED_BY,
              verifiedBy: verifier,
              verifiedSignature,
              verifiedAt: new Date(),
            },
          })
        } else {
          await prisma.gmpDfgdrRecord.update({
            where: { id },
            data: { verifiedBy: verifier, verifiedSignature, verifiedAt: new Date() },
          })
        }
        revalidatePath("/forms/maintenance/dfgdr")
        revalidatePath("/forms/maintenance/reports/dfgdr")
        revalidatePath("/forms/maintenance/compliance")
        break
      }
      default:
        return { success: false, error: "Invalid form type" }
    }
    revalidatePath("/forms/maintenance/summary")
    return { success: true }
  } catch (error: any) {
    console.error("Error verifying maintenance record:", error)
    return { success: false, error: error.message || "Failed to verify record." }
  }
}

export async function batchVerifyMaintenanceRecords(
  formType: string,
  ids: string[],
  verifiedBy: string,
  verifiedSignature: string
) {
  try {
    const authCheck = await requireBatchVerifyAccess()
    if (!authCheck.ok) {
      return { success: false, error: authCheck.error }
    }

    if (!ids || ids.length === 0) {
      return { success: false, error: "Tiada rekod dipilih untuk disahkan." }
    }

    if (isPmirOrMrForm(formType)) {
      if (!isValidPmirMrVerifier(verifiedBy)) {
        return { success: false, error: "Verified By untuk SGMP/03/PMIR dan SGMP/04/MR mestilah Firdaus atau Hasmi." }
      }
      verifiedBy = normalizePmirMrVerifier(verifiedBy) || "Firdaus"
    }

    const data = { verifiedBy, verifiedSignature }

    switch (formType) {
      case "maintenance-record": {
        const records = await prisma.maintenanceEquipmentRecord.findMany({
          where: { id: { in: ids } },
        })
        for (const rec of records) {
          const updateData: any = { verifiedBy, verifiedSignature }
          if (rec.signature800M) {
            updateData.verifiedBy800M = verifiedBy
            updateData.verifiedSig800M = verifiedSignature
          }
          if (rec.signature800N) {
            updateData.verifiedBy800N = verifiedBy
            updateData.verifiedSig800N = verifiedSignature
          }
          if (rec.signature425M) {
            updateData.verifiedBy425M = verifiedBy
            updateData.verifiedSig425M = verifiedSignature
          }
          if (rec.signature425N) {
            updateData.verifiedBy425N = verifiedBy
            updateData.verifiedSig425N = verifiedSignature
          }
          await prisma.maintenanceEquipmentRecord.update({
            where: { id: rec.id },
            data: updateData,
          })
        }
        revalidatePath("/forms/maintenance/reports/maintenance-record")
        break
      }
      case "lighting":
        await prisma.maintenanceLighting.updateMany({ where: { id: { in: ids } }, data })
        break
      case "finished-goods":
        await prisma.maintenanceFinishedGoods.updateMany({ where: { id: { in: ids } }, data })
        break
      case "waste-management":
        await prisma.maintenanceWasteManagement.updateMany({ where: { id: { in: ids } }, data })
        break
      case "waste-disposal":
        await prisma.maintenanceWasteDisposal.updateMany({ where: { id: { in: ids } }, data })
        break
      case "food-handler":
        await prisma.maintenanceFoodHandler.updateMany({ where: { id: { in: ids } }, data })
        break
      case "chemical-control":
        await prisma.maintenanceChemical.updateMany({ where: { id: { in: ids } }, data })
        break
      case "cleaning":
        await prisma.maintenanceCleaning.updateMany({ where: { id: { in: ids } }, data })
        break
      case "cip":
        await prisma.maintenanceCIP.updateMany({ where: { id: { in: ids } }, data: { ...data, verifiedAt: new Date() } })
        revalidatePath("/forms/maintenance/reports/cip")
        break
      case "pmir":
        await prisma.maintenancePreventiveInspection.updateMany({ where: { id: { in: ids } }, data })
        revalidatePath("/forms/maintenance/pmir")
        revalidatePath("/forms/maintenance/reports/pmir")
        break
      case "pmr":
        await prisma.maintenancePreventiveRecord.updateMany({ where: { id: { in: ids } }, data })
        break
      case "fbsr":
        await prisma.maintenanceFiltrationBackwash.updateMany({ where: { id: { in: ids } }, data })
        break
      case "mgl":
        await prisma.productionGlassLog.updateMany({ where: { id: { in: ids } }, data })
        break
      case "mgb":
        await prisma.productionGlassBreakage.updateMany({ where: { id: { in: ids } }, data })
        break
      case "mwl":
        await prisma.productionWoodLog.updateMany({ where: { id: { in: ids } }, data })
        break
      case "mwb":
        await prisma.productionWoodBreakage.updateMany({ where: { id: { in: ids } }, data })
        break
      case "mpl":
        await prisma.productionPlasticLog.updateMany({ where: { id: { in: ids } }, data })
        break
      case "mpb":
        await prisma.productionPlasticBreakage.updateMany({ where: { id: { in: ids } }, data })
        break
      case "lfcr":
        await prisma.productionLightingFixture.updateMany({ where: { id: { in: ids } }, data })
        break
      case "ivvi":
        await prisma.securityIncomingVehicle.updateMany({ where: { id: { in: ids } }, data })
        break
      case "vchif":
        await prisma.securityVehicleHygiene.updateMany({ where: { id: { in: ids } }, data })
        break
      case "dqip":
        await prisma.maintenanceDQIP.updateMany({ where: { id: { in: ids } }, data })
        break
      case "qcdr":
        await prisma.maintenanceQCDR.updateMany({ where: { id: { in: ids } }, data })
        break
      case "fpir":
        await prisma.maintenanceFPIR.updateMany({ where: { id: { in: ids } }, data })
        break
      case "wqtr":
        await prisma.maintenanceWQTR.updateMany({ where: { id: { in: ids } }, data })
        break
      case "sef":
        await (prisma as any).maintenanceSEF.updateMany({ where: { id: { in: ids } }, data: { ...data, verifiedAt: new Date() } })
        break
      case "rmir-w":
        await prisma.maintenanceRMIRW.updateMany({ where: { id: { in: ids } }, data: { ...data, verifiedAt: new Date() } })
        revalidatePath("/forms/maintenance/reports/rmir-w")
        break
      case "material-transfer":
        await prisma.maintenanceMTF.updateMany({ where: { id: { in: ids } }, data: { ...data, verifiedAt: new Date() } })
        revalidatePath("/forms/maintenance/reports/material-transfer")
        break
      case "cclr": {
        const verifiedAt = new Date()
        const targetRows = await prisma.productionChemicalControlList.findMany({
          where: { id: { in: ids } },
          select: { listId: true },
        })
        const listIds = Array.from(
          new Set(targetRows.map((r) => r.listId).filter((v): v is string => Boolean(v)))
        )
        await prisma.productionChemicalControlList.updateMany({
          where: { id: { in: ids } },
          data: { ...data, verifiedAt },
        })
        if (listIds.length > 0) {
          await prisma.$transaction([
            prisma.productionChemicalControlListDoc.updateMany({
              where: { id: { in: listIds } },
              data: { ...data, verifiedAt },
            }),
            prisma.productionChemicalControlList.updateMany({
              where: { listId: { in: listIds } },
              data: { ...data, verifiedAt },
            }),
          ])
        }
        revalidatePath("/forms/maintenance/reports/cclr")
        break
      }
      case "pcs":
        await prisma.maintenancePestControlSchedule.updateMany({ where: { id: { in: ids } }, data })
        break
      case "pcdm":
        await prisma.maintenancePestControlDaily.updateMany({ where: { id: { in: ids } }, data })
        break
      case "ftdm":
        await prisma.maintenanceFlyTrapDaily.updateMany({ where: { id: { in: ids } }, data })
        break
      case "fuv":
        await prisma.maintenanceHazardProcessControl.updateMany({
          where: { id: { in: ids }, isLocked: false },
          data: { ...data, isLocked: true },
        })
        revalidatePath("/forms/maintenance/fuv")
        revalidatePath("/forms/maintenance/reports/fuv")
        break
      case "retention-sample":
        await prisma.retentionSampleRecord.updateMany({
          where: { id: { in: ids } },
          data: { verifiedBy, verifiedSignature, verifiedAt: new Date() },
        })
        revalidatePath("/forms/maintenance/reports/retention-sample")
        break
      case "uv-machine-3-in-1":
        await prisma.productionUVMachineChecklist.updateMany({
          where: { id: { in: ids } },
          data: { verifiedBy, verifiedSignature, verifiedAt: new Date() },
        })
        revalidatePath("/forms/maintenance/reports/uv-machine-3-in-1")
        revalidatePath("/forms/maintenance/uv-machine-3-in-1")
        break
      case "ieml":
        await prisma.productionInstrumentMasterList.updateMany({
          where: { id: { in: ids } },
          data: { verifiedBy, verifiedSignature, verifiedAt: new Date() },
        })
        revalidatePath("/forms/maintenance/ieml")
        revalidatePath("/forms/maintenance/reports/ieml")
        break
      case "excs":
        await prisma.productionExternalCalibrationSchedule.updateMany({
          where: { id: { in: ids } },
          data: { verifiedBy, verifiedSignature, verifiedAt: new Date() },
        })
        revalidatePath("/forms/maintenance/excs")
        revalidatePath("/forms/maintenance/reports/excs")
        break
      case "mer":
        await prisma.maintenanceMonitoringEquipment.updateMany({
          where: { id: { in: ids } },
          data: { verifiedBy, verifiedSignature, verifiedAt: new Date() },
        })
        revalidatePath("/forms/maintenance/mer")
        revalidatePath("/forms/maintenance/reports/mer")
        break
      case "dfgdr": {
        const verifier = verifiedBy?.trim() || DEFAULT_DFGDR_VERIFIED_BY
        const now = new Date()
        for (const itemId of ids) {
          if (/^\d{4}-\d{2}-\d{2}$/.test(itemId)) {
            const parsedDate = new Date(`${itemId}T00:00:00.000Z`)
            await prisma.gmpDfgdrRecord.upsert({
              where: { distributionDate: parsedDate },
              update: { verifiedBy: verifier, verifiedSignature, verifiedAt: now },
              create: {
                distributionDate: parsedDate,
                preparedBy: DEFAULT_DFGDR_PREPARED_BY,
                verifiedBy: verifier,
                verifiedSignature,
                verifiedAt: now,
              },
            })
          }
        }
        revalidatePath("/forms/maintenance/dfgdr")
        revalidatePath("/forms/maintenance/reports/dfgdr")
        break
      }
      default:
        return { success: false, error: "Invalid form type" }
    }

    revalidatePath("/forms/maintenance/summary")
    revalidatePath("/forms/maintenance/reports")
    revalidatePath("/forms/maintenance/compliance")
    return { success: true, count: ids.length }
  } catch (error: any) {
    console.error("Error batch verifying maintenance records:", error)
    return { success: false, error: error.message || "Failed to batch verify records." }
  }
}
