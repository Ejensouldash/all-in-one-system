export const MER_DOC_META = {
  title: "MONITORING OF EQUIPMENT RECORDS",
  recNo: "SGMP/11/MER",
  issueNo: "1/10/2022",
  revNo: "3",
  effectiveDate: "09/09/2025",
} as const

export const MER_LINES = [
  { value: "LINE 1 (800ML)", label: "Line 1 (800ML)", shortLabel: "LINE 1 (800ML)" },
  { value: "LINE 2 (425ML)", label: "Line 2 (425ML)", shortLabel: "LINE 2 (425ML)" },
] as const

export type MerLine = (typeof MER_LINES)[number]["value"]

export const MER_SHIFTS = [
  { value: "AM", label: "AM Shift (Morning)" },
  { value: "PM", label: "PM Shift (Evening)" },
] as const

export type MerShift = (typeof MER_SHIFTS)[number]["value"]

export type MerEquipmentStatus = "GOOD" | "NOT_GOOD"

export const MER_EQUIPMENTS = [
  { key: "autoScrambler", label: "Auto Scrambler Machine", reportHeader: "AUTO SCRAMBLER MACHINE" },
  { key: "threeInOne", label: "3 In 1 Machine", reportHeader: "3 IN 1 MACHINE" },
  { key: "blower", label: "Blower Machine", reportHeader: "BLOWER MACHINE" },
  { key: "labeling", label: "Labeling Machine", reportHeader: "LABELING MACHINE" },
  { key: "printer", label: "Printer Machine", reportHeader: "PRINTER MACHINE" },
  { key: "weighing", label: "Weighing Machine", reportHeader: "WEIGHING MACHINE" },
  { key: "sealer", label: "Sealer Machine", reportHeader: "SEALER MACHINE" },
  { key: "roboticArm", label: "Robotic Arm Machine", reportHeader: "ROBOTIC ARM MACHINE" },
  { key: "wrapping", label: "Wrapping Machine", reportHeader: "WRAPPING MACHINE" },
  { key: "airCompressor", label: "Air Compressor", reportHeader: "AIR COMPRESSOR" },
  { key: "rawWaterTankPump", label: "Raw Water Tank Pump", reportHeader: "RAW WATER TANK PUMP" },
  { key: "rawTank", label: "Raw Tank", reportHeader: "RAW TANK" },
  { key: "filteredTank", label: "Filtered Tank", reportHeader: "FILTERED TANK" },
] as const

export type MerEquipmentKey = (typeof MER_EQUIPMENTS)[number]["key"]

export function buildDefaultEquipmentStatuses(): Record<MerEquipmentKey, MerEquipmentStatus> {
  return MER_EQUIPMENTS.reduce((acc, item) => {
    acc[item.key] = "GOOD"
    return acc
  }, {} as Record<MerEquipmentKey, MerEquipmentStatus>)
}
