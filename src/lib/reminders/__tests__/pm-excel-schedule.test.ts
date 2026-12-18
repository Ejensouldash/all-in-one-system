import test from "node:test"
import assert from "node:assert/strict"
import {
  datesBetween,
  isMalaysiaSunday,
  needsMaterialization,
  PM_OVERDUE_CUTOFF_DATE,
  pmStatus,
  ruleLabel,
  toMalaysiaDateStr,
  validRule,
} from "../pm-core"
import { computeExcelRemarks, EXCEL_PM_CATALOG, getExcelDisplayMetadata, PM_NEW_FORMAT_CUTOFF_DATE } from "../pm-excel-catalog"
import { LEGACY_2026_ROWS } from "../pm-legacy-2026-catalog"
import { isPMDailyRoutine, pmirFieldsForTask, pmrFieldsForTask } from "../pm-pmr-map"
import { getPmrMachinesForDate, getPmrMachinesForPeriod, hasPmrUvRinsingFilling } from "../../gmp/pmrMachines"

test("MONTH rules shift Sunday occurrences +1 day to Monday without drifting the anchor date", () => {
  const dates5th = datesBetween({ startDate: "2026-01-05", intervalUnit: "MONTH", intervalCount: 1 }, "2026-01-01", "2027-03-31")
  assert.equal(dates5th.length, 15)
  assert.ok(dates5th.includes("2026-04-06"), "Sun 05/04/2026 shifts to Mon 06/04/2026")
  assert.ok(dates5th.includes("2026-05-05"), "Anchor stays on 5th in May 2026 (no drift)")
  assert.ok(dates5th.includes("2026-07-06"), "Sun 05/07/2026 shifts to Mon 06/07/2026")
  assert.ok(dates5th.every((d) => new Date(d + "T00:00:00Z").getUTCDay() !== 0))

  const dates20th = datesBetween({ startDate: "2026-01-20", intervalUnit: "MONTH", intervalCount: 1 }, "2026-01-01", "2027-03-31")
  assert.ok(dates20th.includes("2026-09-21"), "Sun 20/09/2026 shifts to Mon 21/09/2026")
  assert.ok(dates20th.includes("2026-12-21"), "Sun 20/12/2026 shifts to Mon 21/12/2026")
  assert.ok(dates20th.includes("2027-01-20"), "Anchor stays on 20th in Jan 2027")

  const quarterly21st = datesBetween({ startDate: "2026-02-21", intervalUnit: "MONTH", intervalCount: 3 }, "2026-01-01", "2027-03-31")
  assert.deepEqual(quarterly21st, ["2026-02-21", "2026-05-21", "2026-08-21", "2026-11-21", "2027-02-22"])
})

test("CONDITION schedules validate, label cleanly, never auto-materialize, and skip needsMaterialization", () => {
  const corrective = { startDate: "2026-12-17", intervalUnit: "CONDITION", intervalCount: 0 }
  const hours = { startDate: "2026-12-17", intervalUnit: "CONDITION", intervalCount: 350 }

  assert.equal(validRule(corrective), true)
  assert.equal(validRule(hours), true)
  assert.equal(ruleLabel(corrective), "As Required (Corrective)")
  assert.equal(ruleLabel(hours), "Every 300–400 Operating Hours")
  assert.deepEqual(datesBetween(corrective, "2026-12-17", "2027-03-31"), [])
  assert.deepEqual(datesBetween(hours, "2026-12-17", "2027-03-31"), [])
  assert.equal(
    needsMaterialization(
      [{ activationDate: "2026-12-17", generationFrom: "2026-12-17", intervalUnit: "CONDITION" }],
      "2027-03-31"
    ),
    false
  )
})

test("Excel Tab 2 equipment names follow strict ZONE X - Equipment Name format and map accurately to SGMP/03/PMR & PMIR columns", () => {
  for (const item of EXCEL_PM_CATALOG) {
    assert.match(item.equipment, /^ZONE [A-G] - /, `Equipment must start with 'ZONE X - ': ${item.equipment}`)
    assert.equal(item.equipment.includes("–"), false, `Equipment must not embed task description with en-dash: ${item.equipment}`)
  }
  assert.deepEqual(
    pmrFieldsForTask({ equipment: "ZONE E - 3-in-1 Machine", intervalUnit: "DAY", srs: "24-24-8" }),
    ["threeInOne"]
  )
  assert.deepEqual(
    pmrFieldsForTask({ equipment: "ZONE A - Raw Water Tank", intervalUnit: "MONTH", srs: null }),
    ["rawTank"]
  )
  assert.deepEqual(
    pmrFieldsForTask({ equipment: "ZONE C - Filtered Water Tank", intervalUnit: "MONTH", srs: null }),
    ["filteredTank"]
  )
  assert.deepEqual(
    pmrFieldsForTask({ equipment: "ZONE B - Activated Carbon Filter", intervalUnit: "MONTH", srs: "8613 2551 36362" }),
    ["carbonFilter"]
  )
  assert.deepEqual(
    pmrFieldsForTask({ equipment: "ZONE B - Hollow Membrane", intervalUnit: "MONTH", srs: "8613 2551 36362" }),
    ["hollowMembrane"]
  )
  assert.equal(
    isPMDailyRoutine({ equipment: "Zone A: Daily Routine (Well & Raw Tank)", intervalUnit: "MON_SAT", srs: "Daily Routine" }),
    true
  )
  assert.deepEqual(
    pmrFieldsForTask({ equipment: "Zone A: Daily Routine (Well & Raw Tank)", intervalUnit: "MON_SAT", srs: "Daily Routine" }),
    []
  )
  assert.deepEqual(
    pmrFieldsForTask({ equipment: "ZONE B - UV Unit", intervalUnit: "MONTH", srs: null }),
    ["uvMachine"]
  )
  assert.deepEqual(
    pmrFieldsForTask({ equipment: "UV Machine Rinsing", intervalUnit: "MONTH", srs: null }),
    ["uvMachineRinsing"]
  )
  assert.deepEqual(
    pmrFieldsForTask({ equipment: "UV Machine Filling", intervalUnit: "MONTH", srs: null }),
    ["uvMachineFilling"]
  )
  assert.deepEqual(
    pmrFieldsForTask({ equipment: "ZONE A - Well (Well 3, 4, 7 & 8)", intervalUnit: "MONTH", srs: null }),
    ["well"]
  )
  assert.deepEqual(
    pmirFieldsForTask({ equipment: "ZONE A - Well (Well 3, 4, 7 & 8)", intervalUnit: "MONTH", srs: null }),
    ["well"]
  )
  assert.deepEqual(
    pmrFieldsForTask({ equipment: "ZONE A - Well Pump", intervalUnit: "MONTH", srs: null }),
    ["rawWaterPump"]
  )
  assert.deepEqual(
    pmrFieldsForTask({ equipment: "ZONE B - Transfer Pump", intervalUnit: "MONTH", srs: null }),
    ["rawWaterPump"]
  )
  assert.deepEqual(
    pmirFieldsForTask({ equipment: "ZONE B - Transfer Pump", intervalUnit: "MONTH", srs: null }),
    ["rawWaterPump"]
  )
})

test("SGMP/03/PMR includes Well column across all periods and adds UV Rinsing & Filling from Oct 2026 onward", () => {
  assert.equal(hasPmrUvRinsingFilling(2025, 12), false)
  assert.equal(hasPmrUvRinsingFilling(2026, 9), false)
  assert.equal(hasPmrUvRinsingFilling(2026, 10), true)
  assert.equal(hasPmrUvRinsingFilling(2026, 12), true)
  assert.equal(hasPmrUvRinsingFilling(2027, 1), true)

  const sep2026 = getPmrMachinesForPeriod(2026, 9)
  assert.equal(sep2026.length, 18)
  assert.equal(sep2026.some((m) => m.key === "well"), true)
  assert.equal(sep2026.some((m) => m.key === "uvMachineRinsing" || m.key === "uvMachineFilling"), false)

  const oct2026 = getPmrMachinesForPeriod(2026, 10)
  assert.equal(oct2026.length, 20)
  assert.equal(oct2026.some((m) => m.key === "well"), true)
  assert.equal(oct2026.some((m) => m.key === "uvMachineRinsing"), true)
  assert.equal(oct2026.some((m) => m.key === "uvMachineFilling"), true)

  assert.equal(getPmrMachinesForDate("2026-09-30").length, 18)
  assert.equal(getPmrMachinesForDate("2026-10-01").length, 20)
  assert.equal(getPmrMachinesForDate(new Date("2026-09-15T00:00:00Z")).length, 18)
  assert.equal(getPmrMachinesForDate(new Date("2026-12-17T00:00:00Z")).length, 20)
})

test("Timezone-safe Malaysia date detection handles both UTC midnight and +08:00 midnight without misclassifying Monday as Sunday", () => {
  // Malaysia Monday 2026-09-21 stored as UTC midnight vs +08 midnight (2026-09-20T16:00:00Z)
  assert.equal(toMalaysiaDateStr(new Date("2026-09-21T00:00:00.000Z")), "2026-09-21")
  assert.equal(toMalaysiaDateStr(new Date("2026-09-20T16:00:00.000Z")), "2026-09-21")
  assert.equal(isMalaysiaSunday(new Date("2026-09-21T00:00:00.000Z")), false)
  assert.equal(isMalaysiaSunday(new Date("2026-09-20T16:00:00.000Z")), false)

  // Malaysia Sunday 2026-12-13 stored as UTC midnight vs +08 midnight (2026-12-12T16:00:00Z)
  assert.equal(toMalaysiaDateStr(new Date("2026-12-13T00:00:00.000Z")), "2026-12-13")
  assert.equal(toMalaysiaDateStr(new Date("2026-12-12T16:00:00.000Z")), "2026-12-13")
  assert.equal(isMalaysiaSunday(new Date("2026-12-13T00:00:00.000Z")), true)
  assert.equal(isMalaysiaSunday(new Date("2026-12-12T16:00:00.000Z")), true)
})

test("Overdue cutoff prevents pre-2026-12-17 historical dates from flagging OVERDUE while post-cutoff dates trigger OVERDUE", () => {
  assert.equal(PM_OVERDUE_CUTOFF_DATE, "2026-12-17")
  assert.equal(pmStatus({ completedAt: null, dueDate: "2026-02-16" }, "2026-12-18"), "HISTORICAL")
  assert.equal(pmStatus({ completedAt: null, dueDate: "2026-12-15" }, "2026-12-18"), "HISTORICAL")
  assert.equal(pmStatus({ completedAt: null, dueDate: "2026-12-17" }, "2026-12-18"), "OVERDUE")
  assert.equal(pmStatus({ completedAt: new Date(), dueDate: "2026-02-16" }, "2026-12-18"), "DONE")
})

test("Excel catalog generates verbatim Sunday shift remarks and Zone B yearly remarks", () => {
  const wellPump = EXCEL_PM_CATALOG.find((s) => s.sourceKey === "excel2026:zone-a:well-pump-flow")!
  assert.equal(computeExcelRemarks(wellPump, "2026-02-16"), "Shifted from Sun 15/02/2026 (+1 day)")
  assert.equal(computeExcelRemarks(wellPump, "2026-03-16"), "Shifted from Sun 15/03/2026 (+1 day)")
  assert.equal(computeExcelRemarks(wellPump, "2026-04-15"), "")

  const rawTank = EXCEL_PM_CATALOG.find((s) => s.sourceKey === "excel2026:zone-a:raw-water-tank")!
  assert.equal(computeExcelRemarks(rawTank, "2026-05-11"), "Shifted from Sun 10/05/2026 (+1 day)")
  assert.equal(computeExcelRemarks(rawTank, "2027-01-11"), "Shifted from Sun 10/01/2027 (+1 day)")

  const acInlet = EXCEL_PM_CATALOG.find((s) => s.sourceKey === "excel2026:zone-g:air-compressor-inlet-valve")!
  assert.equal(computeExcelRemarks(acInlet, "2027-02-22"), "Shifted from Sun 21/02/2027 (+1 day)")

  const quartz = EXCEL_PM_CATALOG.find((s) => s.sourceKey === "excel2026:zone-b:quartz-filter-yearly")!
  assert.equal(computeExcelRemarks(quartz, "2026-06-16"), "Verify Zone B interval (6-monthly vs yearly)")

  const ac6m = EXCEL_PM_CATALOG.find((s) => s.sourceKey === "excel2026:zone-b:activated-carbon-6m")!
  assert.equal(computeExcelRemarks(ac6m, "2026-10-03"), "Completed 03/10/2026 (original legacy record)")
})

test("Split-era legacy Jan–Jul 2026 catalog has exact 96 rows with no ZONE prefix and unique (sourceKey, date) keys", () => {
  assert.equal(PM_NEW_FORMAT_CUTOFF_DATE, "2026-08-01")
  assert.equal(LEGACY_2026_ROWS.length, 96)
  const seen = new Set<string>()
  const byMonth: Record<string, number> = {}
  for (const r of LEGACY_2026_ROWS) {
    assert.ok(r.date <= "2026-07-31", `Legacy row must be <= 2026-07-31: ${r.date}`)
    assert.equal(/^ZONE\s/i.test(r.equipment), false, `Legacy row must not have ZONE prefix: ${r.equipment}`)
    const key = `${r.sourceKey}|${r.date}`
    assert.equal(seen.has(key), false, `Duplicate legacy (sourceKey, date): ${key}`)
    seen.add(key)
    const ym = r.date.slice(0, 7)
    byMonth[ym] = (byMonth[ym] || 0) + 1
  }
  assert.deepEqual(byMonth, {
    "2026-01": 12,
    "2026-02": 14,
    "2026-03": 18,
    "2026-04": 11,
    "2026-05": 14,
    "2026-06": 15,
    "2026-07": 12,
  })
  // Cleaning Stainless Steel Tank maps to rawTank for Jul 2026 PMR sync
  assert.deepEqual(pmrFieldsForTask({ equipment: "Cleaning Stainless Steel Tank", intervalUnit: "MONTH", srs: null }), ["rawTank"])
  assert.deepEqual(pmirFieldsForTask({ equipment: "Cleaning Stainless Steel Tank", intervalUnit: "MONTH", srs: null }), ["rawTank"])

  const meta = getExcelDisplayMetadata(
    { sourceKey: "legacy2026:air-compressor:2w", equipment: "Air Compressor", srs: null, startDate: "2026-01-03", intervalUnit: "DAY", intervalCount: 14 },
    "2026-01-03"
  )
  assert.equal(meta.equipment, "Air Compressor")
  assert.equal(meta.responsible, "Alif/Syukri")
  assert.equal(meta.frequency, "2 Weeks")
  assert.equal(meta.remarks, "")
})
