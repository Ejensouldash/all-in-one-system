export type PmrMachineDef = {
  key:
    | "autoScrambler"
    | "threeInOne"
    | "blower"
    | "label"
    | "laserPrinting"
    | "weighing"
    | "sealer"
    | "roboticArm"
    | "wrapping"
    | "sandFilter"
    | "carbonFilter"
    | "hollowMembrane"
    | "uvMachine"
    | "uvMachineRinsing"
    | "uvMachineFilling"
    | "airCompressor"
    | "rawWaterPump"
    | "rawTank"
    | "filteredTank"
    | "well"
  formLabel: string
  reportLabel: string
  excelLabel: string
  /** If set, this column only appears on PMR forms/reports starting from this year/month (inclusive). */
  addedFrom?: { year: number; month: number }
}

/**
 * SGMP/03/PMR revision cutoff:
 * - Before October 2026 (< 2026-10): original 17-machine PMR layout + Well (18 columns).
 * - Starting October 2026 (>= 2026-10): includes UV Machine Rinsing & UV Machine Filling + Well (20 columns).
 */
export const PMR_UV_RINSING_FILLING_START = { year: 2026, month: 10 } as const

export const PMR_MACHINE_DEFS: readonly PmrMachineDef[] = [
  { key: "autoScrambler", formLabel: "Auto Scrambler", reportLabel: "AUTOSCRAMBLER", excelLabel: "Auto Scrambler" },
  { key: "threeInOne", formLabel: "3 In 1 Machine", reportLabel: "3 IN 1 MACHINE", excelLabel: "3 In 1" },
  { key: "blower", formLabel: "Blower Machine", reportLabel: "BLOWER MACHINE", excelLabel: "Blower" },
  { key: "label", formLabel: "Label Machine", reportLabel: "LABEL MACHINE", excelLabel: "Label" },
  { key: "laserPrinting", formLabel: "Laser Printing", reportLabel: "LASER PRINTING", excelLabel: "Laser Printing" },
  { key: "weighing", formLabel: "Weighing Machine", reportLabel: "WEIGHING MACHINE", excelLabel: "Weighing" },
  { key: "sealer", formLabel: "Sealer Machine", reportLabel: "SEALER MACHINE", excelLabel: "Sealer" },
  { key: "roboticArm", formLabel: "Robotic Arm Machine", reportLabel: "ROBOTIC ARM MACHINE", excelLabel: "Robotic Arm" },
  { key: "wrapping", formLabel: "Wrapping Machine", reportLabel: "WRAPPING MACHINE", excelLabel: "Wrapping" },
  { key: "sandFilter", formLabel: "Sand Filter", reportLabel: "SAND FILTER", excelLabel: "Sand Filter" },
  { key: "carbonFilter", formLabel: "Activated Carbon Filter", reportLabel: "ACTIVATED CARBON FILTER", excelLabel: "Carbon Filter" },
  { key: "hollowMembrane", formLabel: "Hollow Membrane Filter", reportLabel: "HOLLOW MEMBRANE FILTER", excelLabel: "Hollow Memb." },
  { key: "uvMachine", formLabel: "UV Machine", reportLabel: "UV MACHINE", excelLabel: "UV Machine" },
  {
    key: "uvMachineRinsing",
    formLabel: "UV Machine Rinsing",
    reportLabel: "UV MACHINE RINSING",
    excelLabel: "UV Rinsing",
    addedFrom: PMR_UV_RINSING_FILLING_START,
  },
  {
    key: "uvMachineFilling",
    formLabel: "UV Machine Filling",
    reportLabel: "UV MACHINE FILLING",
    excelLabel: "UV Filling",
    addedFrom: PMR_UV_RINSING_FILLING_START,
  },
  { key: "airCompressor", formLabel: "Air Compressor", reportLabel: "AIR COMPRESSOR", excelLabel: "Air Comp." },
  { key: "rawWaterPump", formLabel: "Raw Water Tank Pump", reportLabel: "RAW WATER TANK PUMP", excelLabel: "Raw Pump" },
  { key: "rawTank", formLabel: "Raw Tank", reportLabel: "RAW TANK", excelLabel: "Raw Tank" },
  { key: "filteredTank", formLabel: "Filtered Tank", reportLabel: "FILTERED TANK", excelLabel: "Filt. Tank" },
  { key: "well", formLabel: "Well", reportLabel: "WELL", excelLabel: "Well" },
]

export function hasPmrUvRinsingFilling(year: number, month: number): boolean {
  return (
    year > PMR_UV_RINSING_FILLING_START.year ||
    (year === PMR_UV_RINSING_FILLING_START.year && month >= PMR_UV_RINSING_FILLING_START.month)
  )
}

export function hasPmrUvRinsingFillingForDate(date: string | Date): boolean {
  if (date instanceof Date) {
    if (Number.isNaN(date.getTime())) return true
    return hasPmrUvRinsingFilling(date.getUTCFullYear(), date.getUTCMonth() + 1)
  }
  const match = /^(\d{4})-(\d{2})/.exec((date || "").trim())
  if (!match) return true
  return hasPmrUvRinsingFilling(Number(match[1]), Number(match[2]))
}

export function getPmrMachinesForPeriod(year: number, month: number): PmrMachineDef[] {
  return PMR_MACHINE_DEFS.filter((m) => {
    if (!m.addedFrom) return true
    return year > m.addedFrom.year || (year === m.addedFrom.year && month >= m.addedFrom.month)
  })
}

export function getPmrMachinesForDate(date: string | Date): PmrMachineDef[] {
  if (date instanceof Date) {
    if (Number.isNaN(date.getTime())) return [...PMR_MACHINE_DEFS]
    return getPmrMachinesForPeriod(date.getUTCFullYear(), date.getUTCMonth() + 1)
  }
  const match = /^(\d{4})-(\d{2})/.exec((date || "").trim())
  if (!match) return [...PMR_MACHINE_DEFS]
  return getPmrMachinesForPeriod(Number(match[1]), Number(match[2]))
}
