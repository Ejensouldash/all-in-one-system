import test from "node:test"
import assert from "node:assert/strict"
import { needsMaterialization } from "../pm-core"
import {
  PMClientError,
  PM_DRAFT_PREFIX,
  PM_DRAFT_TTL_MS,
  clearPMDraft,
  loadPMDraft,
  pruneStalePMDrafts,
  sanitizePMError,
  savePMDraft,
  withPMTimeout,
  type StorageLike,
} from "../pm-client-helpers"

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>()
  return {
    get length() {
      return map.size
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null
    },
    getItem(key: string) {
      return map.has(key) ? (map.get(key) as string) : null
    },
    setItem(key: string, value: string) {
      map.set(key, value)
    },
    removeItem(key: string) {
      map.delete(key)
    },
  }
}

test("needsMaterialization returns false when all active schedules are already past through", () => {
  const schedules = [
    { archivedAt: null, activationDate: "2026-10-01", generationFrom: "2027-01-01" },
    { archivedAt: new Date("2026-11-01"), activationDate: "2026-10-01", generationFrom: "2026-10-01" },
  ]
  assert.equal(needsMaterialization(schedules, "2026-12-31"), false)
})

test("needsMaterialization returns true when an active schedule has generationFrom <= through", () => {
  const schedules = [
    { archivedAt: null, activationDate: "2026-10-01", generationFrom: "2027-01-01" },
    { archivedAt: null, activationDate: "2026-10-01", generationFrom: "2026-12-15" },
  ]
  assert.equal(needsMaterialization(schedules, "2026-12-31"), true)
})

test("needsMaterialization respects activationDate when generationFrom is earlier", () => {
  const schedules = [
    { archivedAt: null, activationDate: "2027-02-01", generationFrom: "2026-12-01" },
  ]
  assert.equal(needsMaterialization(schedules, "2026-12-31"), false)
  assert.equal(needsMaterialization(schedules, "2027-02-01"), true)
})

test("sanitizePMError differentiates timeout, network, stale action, and schema errors", () => {
  assert.match(
    sanitizePMError(new Error("PrismaClientKnownRequestError P2028 Transaction already closed")),
    /took too long/i
  )
  assert.match(
    sanitizePMError(new Error("Failed to fetch")),
    /Network connection/i
  )
  assert.match(
    sanitizePMError(new Error("Failed to find Server Action \"abc123\"")),
    /recently updated/i
  )
  assert.match(
    sanitizePMError(new Error("Prisma error P2021 table does not exist")),
    /tables have not been created/i
  )
  assert.equal(
    sanitizePMError(new PMClientError("Session expired custom message", { status: 401 })),
    "Session expired custom message"
  )
})

test("withPMTimeout rejects with timeout PMClientError when promise hangs", async () => {
  const never = new Promise<string>(() => {})
  await assert.rejects(
    () => withPMTimeout(never, 20, "Test save"),
    (err: unknown) => {
      assert.ok(err instanceof PMClientError)
      assert.equal(err.isTimeout, true)
      assert.match(err.message, /Test save timed out/i)
      return true
    }
  )
})

test("draft helpers save, restore, filter changed checklist items, clear, and prune stale drafts", () => {
  const store = createMemoryStorage()
  const now = 1_700_000_000_000

  savePMDraft(
    "user-1",
    "occ-1",
    {
      completedChecklist: ["Check belt", "Clean filter", "Removed step"],
      result: "ISSUE",
      notes: "Belt slightly loose",
      inspectedDate: "2026-12-15",
    },
    now,
    store
  )

  // Loading filters out checklist items that no longer exist on the occurrence
  const restored = loadPMDraft(
    "user-1",
    "occ-1",
    ["Check belt", "Clean filter", "New step"],
    now + 1000,
    store
  )
  assert.ok(restored)
  assert.deepEqual(restored.completedChecklist, ["Check belt", "Clean filter"])
  assert.equal(restored.result, "ISSUE")
  assert.equal(restored.notes, "Belt slightly loose")

  // Expired draft is automatically purged on load
  const expired = loadPMDraft(
    "user-1",
    "occ-1",
    ["Check belt", "Clean filter"],
    now + PM_DRAFT_TTL_MS + 1,
    store
  )
  assert.equal(expired, null)
  assert.equal(store.length, 0)

  // Stale pruning removes old & corrupt entries while keeping fresh & unrelated keys
  store.setItem("unrelated_key", "keep")
  store.setItem(`${PM_DRAFT_PREFIX}user-1:corrupt`, "{bad-json")
  savePMDraft(
    "user-1",
    "occ-old",
    { completedChecklist: ["A"], result: "OK", notes: "", inspectedDate: "2026-12-01" },
    now - PM_DRAFT_TTL_MS - 10,
    store
  )
  savePMDraft(
    "user-1",
    "occ-fresh",
    { completedChecklist: ["A"], result: "OK", notes: "", inspectedDate: "2026-12-15" },
    now,
    store
  )

  pruneStalePMDrafts(now, store)
  assert.equal(store.getItem("unrelated_key"), "keep")
  assert.equal(store.getItem(`${PM_DRAFT_PREFIX}user-1:corrupt`), null)
  assert.equal(loadPMDraft("user-1", "occ-old", ["A"], now, store), null)
  assert.ok(loadPMDraft("user-1", "occ-fresh", ["A"], now, store))

  clearPMDraft("user-1", "occ-fresh", store)
  assert.equal(loadPMDraft("user-1", "occ-fresh", ["A"], now, store), null)
})
