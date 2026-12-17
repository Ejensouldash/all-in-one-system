// Which SGMP/03/PMR machine column a PM Calendar task ticks. Pure, shared by client and server.
// PMC equipment names look like "Zone F: Robotic Arm Machine"; PMR columns are fixed booleans
// on MaintenancePreventiveRecord. Tasks with no matching column (Crystal Ball, Well, Precision
// Filter, Air Tubing, ...) still appear in the SGMP/03/PMS Excel but tick nothing on the PMR.

export const PMR_LINES = ["800ML", "425ML"] as const
export type PMRLine = (typeof PMR_LINES)[number]

export type PMRMachineField =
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

export const PMR_MACHINE_FIELDS: PMRMachineField[] = [
  "autoScrambler",
  "threeInOne",
  "blower",
  "label",
  "laserPrinting",
  "weighing",
  "sealer",
  "roboticArm",
  "wrapping",
  "sandFilter",
  "carbonFilter",
  "hollowMembrane",
  "uvMachine",
  "uvMachineRinsing",
  "uvMachineFilling",
  "airCompressor",
  "rawWaterPump",
  "rawTank",
  "filteredTank",
]

/** Column headings as printed on SGMP/03/PMR. */
export const PMR_FIELD_LABELS: Record<PMRMachineField, string> = {
  autoScrambler: "Autoscrambler",
  threeInOne: "3 in 1 Machine",
  blower: "Blower Machine",
  label: "Label Machine",
  laserPrinting: "Laser Printing",
  weighing: "Weighing Machine",
  sealer: "Sealer Machine",
  roboticArm: "Robotic Arm Machine",
  wrapping: "Wrapping Machine",
  sandFilter: "Sand Filter",
  carbonFilter: "Activated Carbon Filter",
  hollowMembrane: "Hollow Membrane Filter",
  uvMachine: "UV Machine",
  uvMachineRinsing: "UV Machine Rinsing",
  uvMachineFilling: "UV Machine Filling",
  airCompressor: "Air Compressor",
  rawWaterPump: "Raw Water Tank Pump",
  rawTank: "Raw Tank",
  filteredTank: "Filtered Tank",
}

const RULES: { field: PMRMachineField; test: (name: string) => boolean }[] = [
  { field: "autoScrambler", test: n => /auto\s*scrambler/.test(n) },
  { field: "threeInOne", test: n => /\b3[\s-]*in[\s-]*1\b|three[\s-]*in[\s-]*one/.test(n) },
  { field: "blower", test: n => /\bblower\b/.test(n) },
  { field: "label", test: n => /\blabel(l?ing)?\b/.test(n) },
  { field: "laserPrinting", test: n => /\blaser\b/.test(n) },
  { field: "weighing", test: n => /\bweigh/.test(n) },
  { field: "sealer", test: n => /\bsealer\b/.test(n) },
  { field: "roboticArm", test: n => /\brobotic\b/.test(n) },
  { field: "wrapping", test: n => /\bwrapp/.test(n) },
  { field: "sandFilter", test: n => /\bsand\s*filter\b/.test(n) },
  { field: "carbonFilter", test: n => /\b(activated\s*)?carbon(\s*filter)?\b/.test(n) },
  { field: "hollowMembrane", test: n => /\bhollow\s*(filter\s*)?membrane\b/.test(n) },
  { field: "uvMachineRinsing", test: n => /\buv\b.*\brinsing\b|\brinsing\b.*\buv\b/.test(n) },
  { field: "uvMachineFilling", test: n => /\buv\b.*\bfilling\b|\bfilling\b.*\buv\b/.test(n) },
  { field: "uvMachine", test: n => /\buv\b/.test(n) && !/\brinsing\b/.test(n) && !/\bfilling\b/.test(n) },
  { field: "airCompressor", test: n => /\bair\s*compressor\b/.test(n) },
  // Zone A is the raw-water side (wells → raw tank); its transfer pump is the PMR raw water pump.
  { field: "rawWaterPump", test: n => /\braw\s*water\s*(tank\s*)?pump\b/.test(n) || (/^zone\s*a\b/.test(n) && /\btransfer\s*pump\b/.test(n)) },
  { field: "rawTank", test: n => /\braw\s*(water\s*)?tank\b/.test(n) },
  { field: "filteredTank", test: n => /\bfiltered\s*(water\s*)?tank\b/.test(n) },
]

/** Daily routines (Mon–Sat backwash/cleaning) are left out of the PMR and the PMS Excel. */
export function isPMDailyRoutine(task: { intervalUnit?: string | null; srs?: string | null; equipment?: string | null }) {
  if (task.intervalUnit === "MON_SAT") return true
  if ((task.srs || "").trim().toLowerCase() === "daily routine") return true
  return /\bdaily\s*routine\b/i.test(task.equipment || "")
}

export function pmrFieldsForEquipment(equipment: string): PMRMachineField[] {
  const name = (equipment || "").toLowerCase().replace(/\s+/g, " ").trim()
  return RULES.filter(r => r.test(name)).map(r => r.field)
}

/** PMR columns a task ticks, or [] when it is a daily routine or has no matching machine. */
export function pmrFieldsForTask(task: { intervalUnit?: string | null; srs?: string | null; equipment: string }): PMRMachineField[] {
  if (isPMDailyRoutine(task)) return []
  return pmrFieldsForEquipment(task.equipment)
}

export function isPMRLine(value: unknown): value is PMRLine {
  return typeof value === "string" && (PMR_LINES as readonly string[]).includes(value)
}
