import { Prisma } from "@prisma/client"
import { GMP_REPORT_EDIT_MODELS, isProtectedGmpEditKey, type GmpEditFieldMeta } from "@/lib/gmp/reportEdit"

/**
 * Pure value handling for GMP report edits (see src/app/actions/gmp-report-edit.ts).
 * Kept free of auth / Next imports so it can be exercised against real records in a script.
 */

// Record-level workflow fields that only their own flow may change (e.g. Retention Sample VOID).
export const LOCKED_TOP_LEVEL_KEYS = new Set(["status", "voidReason", "editReason"])

/** Column types from the Prisma schema, so a blank optional number is saved as null, not "". */
export function getFieldMeta(formType: string): Record<string, GmpEditFieldMeta> {
  const key = GMP_REPORT_EDIT_MODELS[formType]
  if (!key) return {}
  const modelName = key.charAt(0).toUpperCase() + key.slice(1)
  const model = Prisma.dmmf.datamodel.models.find((m) => m.name === modelName)
  if (!model) return {}
  const enums = Prisma.dmmf.datamodel.enums
  const out: Record<string, GmpEditFieldMeta> = {}
  for (const f of model.fields) {
    if (f.kind !== "scalar" && f.kind !== "enum") continue
    out[f.name] = {
      type: f.kind === "enum" ? "Enum" : f.type,
      required: f.isRequired,
      enumValues: f.kind === "enum" ? enums.find((e) => e.name === f.type)?.values.map((v) => v.name) : undefined,
    }
  }
  return out
}

export function isEditableField(key: string, meta: GmpEditFieldMeta | undefined) {
  if (!meta) return false
  if (isProtectedGmpEditKey(key) || LOCKED_TOP_LEVEL_KEYS.has(key)) return false
  return meta.type !== "DateTime" && meta.type !== "Bytes"
}

export function toPlain(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString()
  if (Array.isArray(value)) return value.map(toPlain)
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, toPlain(v)]))
  }
  return value
}

export class EditError extends Error {}

/** Coerces `incoming` to the type of `existing`; JSON values keep their exact shape. */
export function coerceToShape(existing: unknown, incoming: unknown, path: string): unknown {
  if (Array.isArray(existing)) {
    if (!Array.isArray(incoming) || incoming.length !== existing.length) {
      throw new EditError(`Bilangan baris untuk ${path} tidak boleh diubah.`)
    }
    return existing.map((item, i) => coerceToShape(item, incoming[i], `${path}[${i}]`))
  }
  if (existing && typeof existing === "object") {
    if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) {
      throw new EditError(`Format ${path} tidak sah.`)
    }
    const src = incoming as Record<string, unknown>
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(existing as Record<string, unknown>)) {
      // Nested verifier fields (e.g. FUV row verifiedBy) stay as they were.
      out[k] = k in src && !isProtectedGmpEditKey(k) ? coerceToShape(v, src[k], `${path}.${k}`) : v
    }
    return out
  }
  if (typeof existing === "boolean") {
    if (typeof incoming !== "boolean") throw new EditError(`Nilai ${path} mesti ya/tidak.`)
    return incoming
  }
  if (typeof existing === "number") {
    const n = typeof incoming === "number" ? incoming : Number(String(incoming ?? "").trim())
    if (!Number.isFinite(n)) throw new EditError(`Nilai ${path} mesti nombor.`)
    return n
  }
  if (typeof existing === "string") {
    if (incoming === null || incoming === undefined) return ""
    if (typeof incoming === "object") throw new EditError(`Format ${path} tidak sah.`)
    return String(incoming)
  }
  // existing is null: accept a primitive (text fields stored as null when left blank).
  if (incoming === null || incoming === undefined) return null
  if (typeof incoming === "object") throw new EditError(`Format ${path} tidak sah.`)
  if (typeof incoming === "string") return incoming.trim() === "" ? null : incoming
  return incoming
}

/** Top-level column: coerce by its Prisma type; JSON columns keep their stored shape. */
export function coerceColumn(key: string, meta: GmpEditFieldMeta, before: unknown, incoming: unknown): unknown {
  const blank = incoming === null || incoming === undefined || (typeof incoming === "string" && incoming.trim() === "")
  switch (meta.type) {
    case "Json":
      if (before === null || before === undefined) throw new EditError(`${key} tiada data untuk diedit.`)
      return coerceToShape(before, incoming, key)
    case "Boolean":
      if (blank && !meta.required) return null
      if (typeof incoming !== "boolean") throw new EditError(`Nilai ${key} mesti ya/tidak.`)
      return incoming
    case "Int":
    case "BigInt":
    case "Float":
    case "Decimal": {
      if (blank) {
        if (!meta.required) return null
        throw new EditError(`${key} diperlukan.`)
      }
      const n = typeof incoming === "number" ? incoming : Number(String(incoming).trim())
      if (!Number.isFinite(n)) throw new EditError(`Nilai ${key} mesti nombor.`)
      return meta.type === "Int" || meta.type === "BigInt" ? Math.trunc(n) : n
    }
    case "Enum": {
      const v = String(incoming ?? "")
      if (!meta.enumValues?.includes(v)) throw new EditError(`Pilihan ${key} tidak sah.`)
      return v
    }
    default: {
      if (typeof incoming === "object" && incoming !== null) throw new EditError(`Format ${key} tidak sah.`)
      const v = blank ? "" : String(incoming).trim()
      return v === "" && !meta.required ? null : v
    }
  }
}

export function sameValue(a: unknown, b: unknown) {
  return JSON.stringify(a) === JSON.stringify(b)
}

export function auditValue(v: unknown) {
  const s = typeof v === "string" ? v : JSON.stringify(v)
  return s && s.length > 2000 ? `${s.slice(0, 2000)}…` : s
}

