export type Legacy2026Row = {
  /** YYYY-MM-DD (exact date from PREV. MAINTENANCE SCHEDULE 26, rows 11–121) */
  date: string
  /** Canonical legacy schedule key (unique per equipment + frequency so same-day items never collide) */
  sourceKey: string
  /** Old equipment name WITHOUT "ZONE X -" prefix (minor casing/spacing normalized) */
  equipment: string
  srs: string | null
  frequency: string
  intervalUnit: "DAY" | "MONTH"
  intervalCount: number
  responsible: string
  activity: string
}

/**
 * Exact 96 rows from `PREV. MAINTENANCE SCHEDULE 26` (SGMP/03/PMS, rows 11–121) covering Jan–Jul 2026.
 * - Jan: 12, Feb: 14, Mar: 18, Apr: 11, May: 14, Jun: 15, Jul: 12 (Total = 96)
 * - Keeps original printed dates including 4 historical Sundays (11/01, 08/02, 15/02, 17/05 = 6 rows).
 * - Minor normalization applied only to spacing/casing ("3in1 Machine", "2 Weeks", comma spacing).
 */
export const LEGACY_2026_ROWS: readonly Legacy2026Row[] = [
  // =========================================================================
  // JANUARY 2026 (12 rows — Excel rows 11–22)
  // =========================================================================
  { date: "2026-01-03", sourceKey: "legacy2026:air-compressor:2w", equipment: "Air Compressor", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif/Syukri", activity: "Check Engine Oil & Filter" },
  { date: "2026-01-03", sourceKey: "legacy2026:autoscrambler:2w", equipment: "Autoscrambler Machine", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif", activity: "Check Rotating Part & Lubricating" },
  { date: "2026-01-03", sourceKey: "legacy2026:robotic-arm:2w", equipment: "Robotic Arm Machine", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif/Syukri", activity: "Check Machine Housing" },
  { date: "2026-01-08", sourceKey: "legacy2026:stainless-tank:2m", equipment: "Cleaning Stainless Steel Tank", srs: null, frequency: "2 Months", intervalUnit: "MONTH", intervalCount: 2, responsible: "Alif/Syukri", activity: "Cleaning Raw Tank" },
  { date: "2026-01-11", sourceKey: "legacy2026:3in1:2w", equipment: "3in1 Machine", srs: "24-24-8", frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Syafiq/Taufik", activity: "Do Greasing & Lubricating" },
  { date: "2026-01-11", sourceKey: "legacy2026:label:1m", equipment: "Label Machine", srs: "D200904-164", frequency: "Monthly", intervalUnit: "MONTH", intervalCount: 1, responsible: "Syafiq/Taufik", activity: "Do Greasing, Check Electrical Part and Cleaning Machine" },
  { date: "2026-01-17", sourceKey: "legacy2026:air-compressor:2w", equipment: "Air Compressor", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif/Syukri", activity: "Check Engine Oil & Filter" },
  { date: "2026-01-17", sourceKey: "legacy2026:autoscrambler:2w", equipment: "Autoscrambler Machine", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif", activity: "Do Greasing & Lubricating" },
  { date: "2026-01-17", sourceKey: "legacy2026:robotic-arm:2w", equipment: "Robotic Arm Machine", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif/Syukri", activity: "Check Machine Housing" },
  { date: "2026-01-21", sourceKey: "legacy2026:3in1:1m", equipment: "3in1 Machine", srs: "24-24-8", frequency: "Monthly", intervalUnit: "MONTH", intervalCount: 1, responsible: "Alif/Syukri", activity: "Cleaning Machine" },
  { date: "2026-01-24", sourceKey: "legacy2026:3in1:2w", equipment: "3in1 Machine", srs: "24-24-8", frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif/Syukri", activity: "Do Greasing & Lubricating" },
  { date: "2026-01-24", sourceKey: "legacy2026:sealer:1m", equipment: "Sealer Machine", srs: null, frequency: "Monthly", intervalUnit: "MONTH", intervalCount: 1, responsible: "Alif/Syukri", activity: "Check Motor & Belt System" },

  // =========================================================================
  // FEBRUARY 2026 (14 rows — Excel rows 24–37)
  // =========================================================================
  { date: "2026-02-07", sourceKey: "legacy2026:air-compressor:2w", equipment: "Air Compressor", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif/Syukri", activity: "Check Engine Oil & Filter" },
  { date: "2026-02-07", sourceKey: "legacy2026:autoscrambler:2w", equipment: "Autoscrambler Machine", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif", activity: "Do Greasing & Lubricating" },
  { date: "2026-02-07", sourceKey: "legacy2026:robotic-arm:2w", equipment: "Robotic Arm Machine", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif/Syukri", activity: "Check Machine Housing" },
  { date: "2026-02-08", sourceKey: "legacy2026:3in1:2w", equipment: "3in1 Machine", srs: "24-24-8", frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Syafiq/Taufik", activity: "Do Greasing & Lubricating" },
  { date: "2026-02-08", sourceKey: "legacy2026:label:1m", equipment: "Label Machine", srs: "D200904-164", frequency: "Monthly", intervalUnit: "MONTH", intervalCount: 1, responsible: "Alif/Syukri", activity: "Do Greasing, Check Electrical Part and Cleaning Machine" },
  { date: "2026-02-14", sourceKey: "legacy2026:air-compressor:2w", equipment: "Air Compressor", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif/Syukri", activity: "Check Engine Oil & Filter" },
  { date: "2026-02-14", sourceKey: "legacy2026:autoscrambler:2w", equipment: "Autoscrambler Machine", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif", activity: "Do Greasing & Lubricating" },
  { date: "2026-02-14", sourceKey: "legacy2026:robotic-arm:2w", equipment: "Robotic Arm Machine", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif/Syukri", activity: "Check Machine Housing" },
  { date: "2026-02-14", sourceKey: "legacy2026:air-compressor:6m", equipment: "Air Compressor", srs: null, frequency: "6 Months", intervalUnit: "MONTH", intervalCount: 6, responsible: "Alif/Syukri", activity: "Check Oil Separator" },
  { date: "2026-02-14", sourceKey: "legacy2026:uv-unit:6m", equipment: "UV Unit", srs: null, frequency: "6 Months", intervalUnit: "MONTH", intervalCount: 6, responsible: "Hasmi", activity: "Check Indicator on UV Light" },
  { date: "2026-02-15", sourceKey: "legacy2026:3in1:2w", equipment: "3in1 Machine", srs: "24-24-8", frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Syafiq/Taufik", activity: "Do Greasing & Lubricating" },
  { date: "2026-02-21", sourceKey: "legacy2026:air-compressor:3m", equipment: "Air Compressor", srs: null, frequency: "3 Months", intervalUnit: "MONTH", intervalCount: 3, responsible: "Alif", activity: "Check Inlet Valve" },
  { date: "2026-02-21", sourceKey: "legacy2026:3in1:1m", equipment: "3in1 Machine", srs: "24-24-8", frequency: "Monthly", intervalUnit: "MONTH", intervalCount: 1, responsible: "Alif/Syukri", activity: "Cleaning Machine" },
  { date: "2026-02-24", sourceKey: "legacy2026:sealer:1m", equipment: "Sealer Machine", srs: null, frequency: "Monthly", intervalUnit: "MONTH", intervalCount: 1, responsible: "Alif/Syukri", activity: "Check Motor & Belt System" },

  // =========================================================================
  // MARCH 2026 (18 rows — Excel rows 39–54, 64–65)
  // =========================================================================
  { date: "2026-03-07", sourceKey: "legacy2026:autoscrambler:2w", equipment: "Autoscrambler Machine", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif", activity: "Do Greasing & Lubricating" },
  { date: "2026-03-07", sourceKey: "legacy2026:robotic-arm:2w", equipment: "Robotic Arm Machine", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif/Syukri", activity: "Check Machine Housing" },
  { date: "2026-03-07", sourceKey: "legacy2026:label:1m", equipment: "Label Machine", srs: "D200904-164", frequency: "Monthly", intervalUnit: "MONTH", intervalCount: 1, responsible: "Alif", activity: "Do Greasing, Check Electrical Part and Cleaning Machine" },
  { date: "2026-03-07", sourceKey: "legacy2026:3in1:2w", equipment: "3in1 Machine", srs: "24-24-8", frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif", activity: "Do Greasing & Lubricating" },
  { date: "2026-03-11", sourceKey: "legacy2026:autoscrambler:2w", equipment: "Autoscrambler Machine", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif", activity: "Do Greasing & Lubricating" },
  { date: "2026-03-11", sourceKey: "legacy2026:robotic-arm:2w", equipment: "Robotic Arm Machine", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif/Syukri", activity: "Check Machine Housing" },
  { date: "2026-03-11", sourceKey: "legacy2026:stainless-tank:2m", equipment: "Cleaning Stainless Steel Tank", srs: null, frequency: "2 Months", intervalUnit: "MONTH", intervalCount: 2, responsible: "Syafiq", activity: "Cleaning Tank" },
  { date: "2026-03-14", sourceKey: "legacy2026:air-compressor:2w", equipment: "Air Compressor", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Hasmi", activity: "Check Engine Oil & Filter" },
  { date: "2026-03-14", sourceKey: "legacy2026:autoscrambler:2w", equipment: "Autoscrambler Machine", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif", activity: "Do Greasing & Lubricating" },
  { date: "2026-03-14", sourceKey: "legacy2026:robotic-arm:2w", equipment: "Robotic Arm Machine", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif/Syukri", activity: "Check Machine Housing" },
  { date: "2026-03-14", sourceKey: "legacy2026:3in1:2w", equipment: "3in1 Machine", srs: "24-24-8", frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif", activity: "Do Greasing & Lubricating" },
  { date: "2026-03-23", sourceKey: "legacy2026:3in1:1m", equipment: "3in1 Machine", srs: "24-24-8", frequency: "Monthly", intervalUnit: "MONTH", intervalCount: 1, responsible: "Alif", activity: "Cleaning Machine" },
  { date: "2026-03-23", sourceKey: "legacy2026:sealer:1m", equipment: "Sealer Machine", srs: null, frequency: "Monthly", intervalUnit: "MONTH", intervalCount: 1, responsible: "Alif/Syukri", activity: "Check Motor & Belt System" },
  { date: "2026-03-28", sourceKey: "legacy2026:air-compressor:2w", equipment: "Air Compressor", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif/Syukri", activity: "Check Engine Oil & Filter" },
  { date: "2026-03-28", sourceKey: "legacy2026:autoscrambler:2w", equipment: "Autoscrambler Machine", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif", activity: "Do Greasing & Lubricating" },
  { date: "2026-03-28", sourceKey: "legacy2026:robotic-arm:2w", equipment: "Robotic Arm Machine", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif/Syukri", activity: "Check Machine Housing" },
  { date: "2026-03-28", sourceKey: "legacy2026:label:1m", equipment: "Label Machine", srs: "D200904-164", frequency: "Monthly", intervalUnit: "MONTH", intervalCount: 1, responsible: "Alif", activity: "Do Greasing, Check Electrical Part and Cleaning Machine" },
  { date: "2026-03-28", sourceKey: "legacy2026:3in1:2w", equipment: "3in1 Machine", srs: "24-24-8", frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif", activity: "Do Greasing & Lubricating" },

  // =========================================================================
  // APRIL 2026 (11 rows — Excel rows 67–77)
  // =========================================================================
  { date: "2026-04-04", sourceKey: "legacy2026:air-compressor:2w", equipment: "Air Compressor", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Syafiq/Taufik", activity: "Check Engine Oil & Filter" },
  { date: "2026-04-04", sourceKey: "legacy2026:autoscrambler:2w", equipment: "Autoscrambler Machine", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif", activity: "Do Greasing & Lubricating" },
  { date: "2026-04-04", sourceKey: "legacy2026:robotic-arm:2w", equipment: "Robotic Arm Machine", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif/Syukri", activity: "Check Machine Housing" },
  { date: "2026-04-04", sourceKey: "legacy2026:3in1:2w", equipment: "3in1 Machine", srs: "24-24-8", frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif", activity: "Do Greasing & Lubricating" },
  { date: "2026-04-18", sourceKey: "legacy2026:air-compressor:2w", equipment: "Air Compressor", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif/Syukri", activity: "Check Engine Oil & Filter" },
  { date: "2026-04-18", sourceKey: "legacy2026:autoscrambler:2w", equipment: "Autoscrambler Machine", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif", activity: "Do Greasing & Lubricating" },
  { date: "2026-04-18", sourceKey: "legacy2026:robotic-arm:2w", equipment: "Robotic Arm Machine", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif/Syukri", activity: "Check Machine Housing" },
  { date: "2026-04-18", sourceKey: "legacy2026:label:1m", equipment: "Label Machine", srs: "D200904-164", frequency: "Monthly", intervalUnit: "MONTH", intervalCount: 1, responsible: "Alif", activity: "Do Greasing, Check Electrical Part and Cleaning Machine" },
  { date: "2026-04-18", sourceKey: "legacy2026:sealer:1m", equipment: "Sealer Machine", srs: null, frequency: "Monthly", intervalUnit: "MONTH", intervalCount: 1, responsible: "Alif/Syukri", activity: "Check Motor & Belt System" },
  { date: "2026-04-18", sourceKey: "legacy2026:3in1:2w", equipment: "3in1 Machine", srs: "24-24-8", frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif", activity: "Do Greasing & Lubricating" },
  { date: "2026-04-20", sourceKey: "legacy2026:3in1:1m", equipment: "3in1 Machine", srs: "24-24-8", frequency: "Monthly", intervalUnit: "MONTH", intervalCount: 1, responsible: "Syafiq/Taufik", activity: "Cleaning Machine" },

  // =========================================================================
  // MAY 2026 (14 rows — Excel rows 79–92)
  // =========================================================================
  { date: "2026-05-07", sourceKey: "legacy2026:stainless-tank:2m", equipment: "Cleaning Stainless Steel Tank", srs: null, frequency: "2 Months", intervalUnit: "MONTH", intervalCount: 2, responsible: "Syafiq", activity: "Cleaning Tank" },
  { date: "2026-05-09", sourceKey: "legacy2026:air-compressor:2w", equipment: "Air Compressor", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Syafiq/Taufik", activity: "Check Engine Oil & Filter" },
  { date: "2026-05-09", sourceKey: "legacy2026:autoscrambler:2w", equipment: "Autoscrambler Machine", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif", activity: "Do Greasing & Lubricating" },
  { date: "2026-05-09", sourceKey: "legacy2026:robotic-arm:2w", equipment: "Robotic Arm Machine", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif/Syukri", activity: "Check Machine Housing" },
  { date: "2026-05-09", sourceKey: "legacy2026:3in1:2w", equipment: "3in1 Machine", srs: "24-24-8", frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif", activity: "Do Greasing & Lubricating" },
  { date: "2026-05-17", sourceKey: "legacy2026:3in1:1m", equipment: "3in1 Machine", srs: "24-24-8", frequency: "Monthly", intervalUnit: "MONTH", intervalCount: 1, responsible: "Syafiq/Alif", activity: "Cleaning Machine" },
  { date: "2026-05-23", sourceKey: "legacy2026:air-compressor:3m", equipment: "Air Compressor", srs: null, frequency: "3 Months", intervalUnit: "MONTH", intervalCount: 3, responsible: "Alif", activity: "Check Inlet Valve" },
  { date: "2026-05-23", sourceKey: "legacy2026:air-compressor:6m", equipment: "Air Compressor", srs: null, frequency: "6 Months", intervalUnit: "MONTH", intervalCount: 6, responsible: "Syafiq/Taufik", activity: "Change Oil Separator" },
  { date: "2026-05-23", sourceKey: "legacy2026:air-compressor:2w", equipment: "Air Compressor", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Syafiq/Taufik", activity: "Check Engine Oil & Filter" },
  { date: "2026-05-23", sourceKey: "legacy2026:autoscrambler:2w", equipment: "Autoscrambler Machine", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif", activity: "Do Greasing & Lubricating" },
  { date: "2026-05-23", sourceKey: "legacy2026:robotic-arm:2w", equipment: "Robotic Arm Machine", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif/Syukri", activity: "Check Machine Housing" },
  { date: "2026-05-23", sourceKey: "legacy2026:label:1m", equipment: "Label Machine", srs: "D200904-164", frequency: "Monthly", intervalUnit: "MONTH", intervalCount: 1, responsible: "Alif", activity: "Do Greasing, Check Electrical Part and Cleaning Machine" },
  { date: "2026-05-23", sourceKey: "legacy2026:3in1:2w", equipment: "3in1 Machine", srs: "24-24-8", frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif", activity: "Do Greasing & Lubricating" },
  { date: "2026-05-23", sourceKey: "legacy2026:sealer:1m", equipment: "Sealer Machine", srs: null, frequency: "Monthly", intervalUnit: "MONTH", intervalCount: 1, responsible: "Alif/Syukri", activity: "Check Motor & Belt System" },

  // =========================================================================
  // JUNE 2026 (15 rows — Excel rows 94–108)
  // =========================================================================
  { date: "2026-06-01", sourceKey: "legacy2026:hollow-membrane:6m", equipment: "Hollow Filter Membrane Unit", srs: null, frequency: "6 Months", intervalUnit: "MONTH", intervalCount: 6, responsible: "Alif/Syukri", activity: "Check Condition Backwash, Check Pressure Gauge" },
  { date: "2026-06-06", sourceKey: "legacy2026:air-compressor:2w", equipment: "Air Compressor", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Hasmi", activity: "Check Engine Oil & Filter" },
  { date: "2026-06-06", sourceKey: "legacy2026:autoscrambler:2w", equipment: "Autoscrambler Machine", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif", activity: "Do Greasing & Lubricating" },
  { date: "2026-06-06", sourceKey: "legacy2026:robotic-arm:2w", equipment: "Robotic Arm Machine", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif/Syukri", activity: "Check Machine Housing" },
  { date: "2026-06-06", sourceKey: "legacy2026:3in1:2w", equipment: "3in1 Machine", srs: "24-24-8", frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif", activity: "Do Greasing & Lubricating" },
  { date: "2026-06-08", sourceKey: "legacy2026:3in1:1m", equipment: "3in1 Machine", srs: "24-24-8", frequency: "Monthly", intervalUnit: "MONTH", intervalCount: 1, responsible: "Alif", activity: "Cleaning Machine" },
  { date: "2026-06-16", sourceKey: "legacy2026:quartz-filter:1y", equipment: "Quartz Filter", srs: "8613 2551 36362", frequency: "Yearly", intervalUnit: "MONTH", intervalCount: 12, responsible: "Alif", activity: "Change Filter" },
  { date: "2026-06-16", sourceKey: "legacy2026:activated-carbon:1y", equipment: "Activated Carbon", srs: "8613 2551 36362", frequency: "Yearly", intervalUnit: "MONTH", intervalCount: 12, responsible: "Alif", activity: "Change Filter" },
  { date: "2026-06-16", sourceKey: "legacy2026:hollow-membrane:1y", equipment: "Hollow Filter Membrane Unit", srs: "8613 2551 36362", frequency: "Yearly", intervalUnit: "MONTH", intervalCount: 12, responsible: "Alif", activity: "Change Filter" },
  { date: "2026-06-20", sourceKey: "legacy2026:air-compressor:2w", equipment: "Air Compressor", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Syafiq/Taufik", activity: "Check Engine Oil & Filter" },
  { date: "2026-06-20", sourceKey: "legacy2026:autoscrambler:2w", equipment: "Autoscrambler Machine", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif", activity: "Do Greasing & Lubricating" },
  { date: "2026-06-20", sourceKey: "legacy2026:robotic-arm:2w", equipment: "Robotic Arm Machine", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif/Syukri", activity: "Check Machine Housing" },
  { date: "2026-06-20", sourceKey: "legacy2026:label:1m", equipment: "Label Machine", srs: "D200904-164", frequency: "Monthly", intervalUnit: "MONTH", intervalCount: 1, responsible: "Alif", activity: "Do Greasing, Check Electrical Part and Cleaning Machine" },
  { date: "2026-06-20", sourceKey: "legacy2026:3in1:2w", equipment: "3in1 Machine", srs: "24-24-8", frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif", activity: "Do Greasing & Lubricating" },
  { date: "2026-06-23", sourceKey: "legacy2026:sealer:1m", equipment: "Sealer Machine", srs: null, frequency: "Monthly", intervalUnit: "MONTH", intervalCount: 1, responsible: "Alif/Syukri", activity: "Check Motor & Belt System" },

  // =========================================================================
  // JULY 2026 (12 rows — Excel rows 110–121)
  // =========================================================================
  { date: "2026-07-02", sourceKey: "legacy2026:stainless-tank:2m", equipment: "Cleaning Stainless Steel Tank", srs: null, frequency: "2 Months", intervalUnit: "MONTH", intervalCount: 2, responsible: "Alif", activity: "Cleaning Tank" },
  { date: "2026-07-04", sourceKey: "legacy2026:air-compressor:2w", equipment: "Air Compressor", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Hasmi", activity: "Check Engine Oil & Filter" },
  { date: "2026-07-04", sourceKey: "legacy2026:autoscrambler:2w", equipment: "Autoscrambler Machine", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif", activity: "Do Greasing & Lubricating" },
  { date: "2026-07-04", sourceKey: "legacy2026:robotic-arm:2w", equipment: "Robotic Arm Machine", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif/Syukri", activity: "Check Machine Housing" },
  { date: "2026-07-04", sourceKey: "legacy2026:3in1:2w", equipment: "3in1 Machine", srs: "24-24-8", frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif", activity: "Do Greasing & Lubricating" },
  { date: "2026-07-04", sourceKey: "legacy2026:3in1:1m", equipment: "3in1 Machine", srs: "24-24-8", frequency: "Monthly", intervalUnit: "MONTH", intervalCount: 1, responsible: "Alif", activity: "Cleaning Machine" },
  { date: "2026-07-18", sourceKey: "legacy2026:air-compressor:2w", equipment: "Air Compressor", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Syafiq/Taufik", activity: "Check Engine Oil & Filter" },
  { date: "2026-07-18", sourceKey: "legacy2026:autoscrambler:2w", equipment: "Autoscrambler Machine", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif", activity: "Do Greasing & Lubricating" },
  { date: "2026-07-18", sourceKey: "legacy2026:robotic-arm:2w", equipment: "Robotic Arm Machine", srs: null, frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif/Syukri", activity: "Check Machine Housing" },
  { date: "2026-07-18", sourceKey: "legacy2026:3in1:2w", equipment: "3in1 Machine", srs: "24-24-8", frequency: "2 Weeks", intervalUnit: "DAY", intervalCount: 14, responsible: "Alif", activity: "Do Greasing & Lubricating" },
  { date: "2026-07-18", sourceKey: "legacy2026:label:1m", equipment: "Label Machine", srs: "D200904-164", frequency: "Monthly", intervalUnit: "MONTH", intervalCount: 1, responsible: "Alif", activity: "Do Greasing, Check Electrical Part and Cleaning Machine" },
  { date: "2026-07-23", sourceKey: "legacy2026:sealer:1m", equipment: "Sealer Machine", srs: null, frequency: "Monthly", intervalUnit: "MONTH", intervalCount: 1, responsible: "Alif/Syukri", activity: "Check Motor & Belt System" },
] as const

const LEGACY_BY_KEY_DATE = new Map<string, Legacy2026Row>(
  LEGACY_2026_ROWS.map((r) => [`${r.sourceKey}|${r.date}`, r])
)

const LEGACY_BY_KEY = new Map<string, Legacy2026Row>()
for (const r of LEGACY_2026_ROWS) {
  if (!LEGACY_BY_KEY.has(r.sourceKey)) LEGACY_BY_KEY.set(r.sourceKey, r)
}

export function isLegacy2026SourceKey(sourceKey?: string | null): boolean {
  return Boolean(sourceKey && sourceKey.startsWith("legacy2026:"))
}

export function getLegacy2026Metadata(sourceKey: string, dueDate?: string | null) {
  const row = (dueDate ? LEGACY_BY_KEY_DATE.get(`${sourceKey}|${dueDate}`) : null) || LEGACY_BY_KEY.get(sourceKey)
  if (!row) return null
  return {
    equipment: row.equipment,
    srs: row.srs,
    frequency: row.frequency,
    responsible: row.responsible,
    activity: row.activity,
    remarks: "",
    conditionDateLabel: null,
  }
}
