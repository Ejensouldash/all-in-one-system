export const PM_SAVE_TIMEOUT_MS = 25_000
export const PM_DRAFT_PREFIX = "pmc_inspection_draft_v1:"
export const PM_DRAFT_TTL_MS = 7 * 24 * 60 * 60 * 1000

export interface PMInspectionDraft {
  completedChecklist: string[]
  result: "OK" | "ISSUE"
  notes: string
  inspectedDate: string
  updatedAt: number
}

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
  readonly length: number
  key(index: number): string | null
}

export class PMClientError extends Error {
  readonly status?: number
  readonly code?: string
  readonly isTimeout: boolean
  readonly isNetworkError: boolean
  readonly isAuthError: boolean

  constructor(
    message: string,
    options?: {
      status?: number
      code?: string
      isTimeout?: boolean
      isNetworkError?: boolean
      isAuthError?: boolean
    }
  ) {
    super(message)
    this.name = "PMClientError"
    this.status = options?.status
    this.code = options?.code
    this.isTimeout = Boolean(options?.isTimeout)
    this.isNetworkError = Boolean(options?.isNetworkError)
    this.isAuthError = Boolean(options?.isAuthError)
  }
}

export async function postPMJson<T>(
  url: string,
  body: Record<string, unknown>,
  timeoutMs = PM_SAVE_TIMEOUT_MS
): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(body),
      cache: "no-store",
      credentials: "same-origin",
      signal: controller.signal,
    })

    const payload = (await res.json().catch(() => null)) as
      | (T & { success?: boolean; error?: string; code?: string })
      | null

    if (res.status === 401 || payload?.code === "UNAUTHENTICATED") {
      throw new PMClientError(
        "Your login session has expired. Your checked items are saved as a local draft — please refresh or sign in again, then reopen this task to submit.",
        { status: 401, code: "UNAUTHENTICATED", isAuthError: true }
      )
    }

    if (!res.ok || payload?.success === false) {
      throw new PMClientError(
        payload?.error || `Save request failed (HTTP ${res.status}). Please try again.`,
        { status: res.status, code: payload?.code }
      )
    }

    if (!payload) {
      throw new PMClientError(
        "Received an unexpected empty response from the server. Please check your connection and try again.",
        { status: res.status }
      )
    }

    return payload
  } catch (err: unknown) {
    if (err instanceof PMClientError) throw err

    if (err instanceof Error && err.name === "AbortError") {
      throw new PMClientError(
        "Save timed out after 25 seconds (slow connection or server busy). Your checked items are saved locally — please tap Retry.",
        { isTimeout: true }
      )
    }

    if (err instanceof TypeError) {
      throw new PMClientError(
        "Network connection lost while saving. Your checked items are saved locally — reconnect to Wi-Fi/data and tap Retry.",
        { isNetworkError: true }
      )
    }

    throw err
  } finally {
    clearTimeout(timer)
  }
}

export async function withPMTimeout<T>(
  promise: Promise<T>,
  timeoutMs = PM_SAVE_TIMEOUT_MS,
  actionLabel = "Request"
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(
        new PMClientError(
          `${actionLabel} timed out after ${Math.round(timeoutMs / 1000)} seconds. Please check your connection and try again.`,
          { isTimeout: true }
        )
      )
    }, timeoutMs)
  })

  try {
    return await Promise.race([promise, timeoutPromise])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

export function sanitizePMError(err: unknown): string {
  if (err instanceof PMClientError) {
    return err.message
  }

  if (err instanceof Error) {
    const msg = err.message || ""
    const lower = msg.toLowerCase()

    if (
      err.name === "AbortError" ||
      lower.includes("timed out") ||
      lower.includes("timeout") ||
      msg.includes("P2028") ||
      msg.includes("P2024")
    ) {
      return "The server took too long to respond. Your checklist is preserved — please try saving again."
    }

    if (
      lower.includes("failed to fetch") ||
      lower.includes("networkerror") ||
      lower.includes("load failed") ||
      lower.includes("econnreset") ||
      lower.includes("connection terminated")
    ) {
      return "Network connection was interrupted. Please check your internet connection and try again."
    }

    if (
      lower.includes("failed to find server action") ||
      lower.includes("unexpected response")
    ) {
      return "The app was recently updated. Your checklist draft is saved — please refresh the page and submit again."
    }

    if (msg.includes("42P01") || msg.includes("P2021") || lower.includes("does not exist")) {
      return "Database error: Preventive Maintenance tables have not been created or migrations have not run."
    }

    if (
      msg.includes("Server Components render") ||
      msg.includes("omitted in production") ||
      msg.includes("digest property") ||
      lower.includes("prisma") ||
      msg.includes("Unique constraint") ||
      msg.includes("Foreign key") ||
      msg.includes("SELECT") ||
      msg.includes("syntax error")
    ) {
      return "Server encountered a temporary database error while saving. Please try again in a few seconds."
    }

    return msg
  }

  return "An unexpected error occurred. Please try again."
}

function resolveStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage !== undefined) return storage
  if (typeof window === "undefined") return null
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export function buildPMDraftKey(userId: string, occurrenceId: string): string {
  return `${PM_DRAFT_PREFIX}${userId}:${occurrenceId}`
}

export function pruneStalePMDrafts(
  now = Date.now(),
  storage?: StorageLike | null
): void {
  const store = resolveStorage(storage)
  if (!store) return

  try {
    const keysToRemove: string[] = []
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i)
      if (!k || !k.startsWith(PM_DRAFT_PREFIX)) continue
      const raw = store.getItem(k)
      if (!raw) {
        keysToRemove.push(k)
        continue
      }
      try {
        const parsed = JSON.parse(raw) as Partial<PMInspectionDraft>
        if (
          typeof parsed.updatedAt !== "number" ||
          now - parsed.updatedAt > PM_DRAFT_TTL_MS
        ) {
          keysToRemove.push(k)
        }
      } catch {
        keysToRemove.push(k)
      }
    }
    for (const k of keysToRemove) {
      store.removeItem(k)
    }
  } catch {
    // Ignore storage access errors (private browsing / quota restrictions)
  }
}

export function loadPMDraft(
  userId: string | undefined | null,
  occurrenceId: string,
  validChecklist: readonly string[],
  now = Date.now(),
  storage?: StorageLike | null
): PMInspectionDraft | null {
  if (!userId || !occurrenceId) return null
  const store = resolveStorage(storage)
  if (!store) return null

  const key = buildPMDraftKey(userId, occurrenceId)
  try {
    const raw = store.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<PMInspectionDraft>
    if (
      typeof parsed.updatedAt !== "number" ||
      now - parsed.updatedAt > PM_DRAFT_TTL_MS
    ) {
      store.removeItem(key)
      return null
    }

    const validSet = new Set(validChecklist)
    const filteredChecklist = Array.isArray(parsed.completedChecklist)
      ? Array.from(
          new Set(
            parsed.completedChecklist.filter(
              (item): item is string => typeof item === "string" && validSet.has(item)
            )
          )
        )
      : []

    const result: "OK" | "ISSUE" = parsed.result === "ISSUE" ? "ISSUE" : "OK"
    const notes = typeof parsed.notes === "string" ? parsed.notes : ""
    const inspectedDate =
      typeof parsed.inspectedDate === "string" ? parsed.inspectedDate : ""

    // Only treat as meaningful draft if user actually changed something
    if (
      filteredChecklist.length === 0 &&
      result === "OK" &&
      !notes.trim()
    ) {
      return null
    }

    return {
      completedChecklist: filteredChecklist,
      result,
      notes,
      inspectedDate,
      updatedAt: parsed.updatedAt,
    }
  } catch {
    try {
      store.removeItem(key)
    } catch {
      // Ignore cleanup error
    }
    return null
  }
}

export function savePMDraft(
  userId: string | undefined | null,
  occurrenceId: string,
  draft: Omit<PMInspectionDraft, "updatedAt">,
  now = Date.now(),
  storage?: StorageLike | null
): void {
  if (!userId || !occurrenceId) return
  const store = resolveStorage(storage)
  if (!store) return

  const key = buildPMDraftKey(userId, occurrenceId)
  const hasMeaningfulContent =
    draft.completedChecklist.length > 0 ||
    draft.result === "ISSUE" ||
    draft.notes.trim().length > 0

  try {
    if (!hasMeaningfulContent) {
      store.removeItem(key)
      return
    }
    const payload: PMInspectionDraft = {
      completedChecklist: Array.from(new Set(draft.completedChecklist)),
      result: draft.result === "ISSUE" ? "ISSUE" : "OK",
      notes: draft.notes,
      inspectedDate: draft.inspectedDate,
      updatedAt: now,
    }
    store.setItem(key, JSON.stringify(payload))
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export function clearPMDraft(
  userId: string | undefined | null,
  occurrenceId: string,
  storage?: StorageLike | null
): void {
  if (!userId || !occurrenceId) return
  const store = resolveStorage(storage)
  if (!store) return

  try {
    store.removeItem(buildPMDraftKey(userId, occurrenceId))
  } catch {
    // Ignore storage access errors
  }
}
