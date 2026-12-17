import test from "node:test"
import assert from "node:assert/strict"
import { datesBetween, needsMaterialization, ruleLabel, validRule } from "../pm-core"
import { isPMDailyRoutine, pmrFieldsForTask } from "../pm-pmr-map"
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

test("Excel Tab 2 equipment names map accurately to SGMP/03/PMR columns and isolate daily routines", () => {
  assert.deepEqual(
    pmrFieldsForTask({ equipment: "ZONE E – 3-in-1 machine – full cleaning and sanitisation", intervalUnit: "DAY", srs: "24-24-8" }),
    ["threeInOne"]
  )
  assert.deepEqual(
    pmrFieldsForTask({ equipment: "ZONE A – Raw water tank – cleaning and sanitisation", intervalUnit: "MONTH", srs: null }),
    ["rawTank"]
  )
  assert.deepEqual(
    pmrFieldsForTask({ equipment: "ZONE C – Filtered water tank – cleaning and sanitisation", intervalUnit: "MONTH", srs: null }),
    ["filteredTank"]
  )
  assert.deepEqual(
    pmrFieldsForTask({ equipment: "ZONE B – Activated carbon – annual replacement (confirm interval)", intervalUnit: "MONTH", srs: "8613 2551 36362" }),
    ["carbonFilter"]
  )
  assert.deepEqual(
    pmrFieldsForTask({ equipment: "ZONE B – Hollow filter membrane – annual replacement (confirm interval)", intervalUnit: "MONTH", srs: "8613 2551 36362" }),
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
    pmrFieldsForTask({ equipment: "ZONE B – UV unit – check lamp condition and indicator", intervalUnit: "MONTH", srs: null }),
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
})

test("SGMP/03/PMR shows old 17-machine layout before Oct 2026 and adds UV Machine Rinsing & Filling from Oct 2026 onward", () => {
  assert.equal(hasPmrUvRinsingFilling(2025, 12), false)
  assert.equal(hasPmrUvRinsingFilling(2026, 9), false)
  assert.equal(hasPmrUvRinsingFilling(2026, 10), true)
  assert.equal(hasPmrUvRinsingFilling(2026, 12), true)
  assert.equal(hasPmrUvRinsingFilling(2027, 1), true)

  const sep2026 = getPmrMachinesForPeriod(2026, 9)
  assert.equal(sep2026.length, 17)
  assert.equal(sep2026.some((m) => m.key === "uvMachineRinsing" || m.key === "uvMachineFilling"), false)

  const oct2026 = getPmrMachinesForPeriod(2026, 10)
  assert.equal(oct2026.length, 19)
  assert.equal(oct2026.some((m) => m.key === "uvMachineRinsing"), true)
  assert.equal(oct2026.some((m) => m.key === "uvMachineFilling"), true)

  assert.equal(getPmrMachinesForDate("2026-09-30").length, 17)
  assert.equal(getPmrMachinesForDate("2026-10-01").length, 19)
  assert.equal(getPmrMachinesForDate(new Date("2026-09-15T00:00:00Z")).length, 17)
  assert.equal(getPmrMachinesForDate(new Date("2026-12-17T00:00:00Z")).length, 19)
})
