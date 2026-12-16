"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react"
import { usePathname, useRouter } from "next/navigation"
import { Pencil, X, Save, Loader2, ShieldCheck, PenLine } from "lucide-react"
import { getGmpRecordForEdit, updateGmpReportRecord } from "@/app/actions/gmp-report-edit"
import { GmpStaffSelect } from "@/components/ui/GmpStaffSelect"
import {
  getGmpEnumOptions,
  gmpFieldLabel,
  isGmpReportEditable,
  isGmpStaffEditKey,
  isProtectedGmpEditKey,
  type GmpEditFieldMeta,
} from "@/lib/gmp/reportEdit"

/**
 * "Edit Mode" for the GMP Reports pages.
 *
 * The provider sits in the reports layout. Users with GMP_REPORT_EDIT get a floating toggle; when
 * it is on, every report row shows a pencil (GmpRowEditButton) that opens the record in a modal.
 * Everything here is print:hidden, so the printed report is unchanged. After a save, reports that
 * fetch on the client re-run their fetch through useGmpEditVersion(), and server-rendered reports
 * get router.refresh().
 */

type Ctx = {
  canEdit: boolean
  editMode: boolean
  version: number
  openEditor: (formType: string, id: string) => void
}

const GmpReportEditContext = createContext<Ctx>({
  canEdit: false,
  editMode: false,
  version: 0,
  openEditor: () => {},
})

export function useGmpEditVersion() {
  return useContext(GmpReportEditContext).version
}

export function GmpReportEditProvider({ canEdit, children }: { canEdit: boolean; children: ReactNode }) {
  const router = useRouter()
  const pathname = usePathname() || ""
  // Only on a report that has editable records (not the reports index, STF, DFGDR or pallet ledger).
  const reportFormType = pathname.split("/forms/maintenance/reports/")[1]?.split("/")[0] || ""
  const showToggle = canEdit && isGmpReportEditable(reportFormType)
  const [editMode, setEditMode] = useState(false)
  const [version, setVersion] = useState(0)
  const [target, setTarget] = useState<{ formType: string; id: string } | null>(null)

  const openEditor = useCallback((formType: string, id: string) => setTarget({ formType, id }), [])

  const value = useMemo(
    () => ({ canEdit, editMode: showToggle && editMode, version, openEditor }),
    [canEdit, showToggle, editMode, version, openEditor]
  )

  return (
    <GmpReportEditContext.Provider value={value}>
      {children}
      {showToggle && (
        <button
          type="button"
          onClick={() => setEditMode((v) => !v)}
          className={`print:hidden fixed bottom-28 right-6 z-40 flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold shadow-lg border transition-colors ${
            editMode
              ? "bg-amber-500 border-amber-600 text-white hover:bg-amber-600"
              : "bg-white border-gray-200 text-gray-700 hover:bg-gray-50"
          }`}
          title="Hidupkan untuk edit rekod terus dari report (tidak muncul semasa print)"
        >
          <PenLine className="h-4 w-4" />
          {editMode ? "Edit Mode: ON" : "Edit Mode"}
        </button>
      )}
      {target && (
        <GmpRecordEditModal
          formType={target.formType}
          id={target.id}
          onClose={() => setTarget(null)}
          onSaved={() => {
            setTarget(null)
            setVersion((v) => v + 1)
            router.refresh()
          }}
        />
      )}
    </GmpReportEditContext.Provider>
  )
}

/** Pencil shown inside a report row while Edit Mode is on. Renders nothing otherwise. */
export function GmpRowEditButton({
  formType,
  id,
  label,
  className = "",
}: {
  formType: string
  id?: string | null
  label?: string
  className?: string
}) {
  const { editMode, openEditor } = useContext(GmpReportEditContext)
  if (!editMode || !id || !isGmpReportEditable(formType)) return null
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        openEditor(formType, id)
      }}
      className={`print:hidden inline-flex items-center justify-center gap-1 h-5 ${
        label ? "px-1.5 text-[10px] font-bold normal-case" : "w-5"
      } rounded bg-amber-400 text-white hover:bg-amber-500 align-middle shadow-sm ${className}`}
      title={label ? `Edit rekod ${label}` : "Edit rekod ini"}
    >
      <Pencil className="h-3 w-3" />
      {label}
    </button>
  )
}

// ---------------------------------------------------------------------------------------------
// Modal
// ---------------------------------------------------------------------------------------------

type Json = unknown

function setAtPath(root: Json, path: (string | number)[], value: Json): Json {
  if (path.length === 0) return value
  const [head, ...rest] = path
  if (Array.isArray(root)) {
    const copy = root.slice()
    copy[head as number] = setAtPath(copy[head as number], rest, value)
    return copy
  }
  const obj = (root && typeof root === "object" ? root : {}) as Record<string, Json>
  return { ...obj, [head]: setAtPath(obj[head as string], rest, value) }
}

const ITEM_TITLE_KEYS = ["batchNo", "sku", "activity", "description", "inspection", "time", "line", "no", "sampleNo"]

function itemTitle(label: string, item: Json, index: number) {
  if (item && typeof item === "object" && !Array.isArray(item)) {
    for (const k of ITEM_TITLE_KEYS) {
      const v = (item as Record<string, Json>)[k]
      if (v !== undefined && v !== null && String(v).trim() !== "") return `${label} ${index + 1} — ${String(v)}`
    }
  }
  return `${label} ${index + 1}`
}

const NUMBER_TYPES = ["Int", "BigInt", "Float", "Decimal"]

const inputClass =
  "w-full px-2.5 py-1.5 bg-white border border-gray-200 rounded-lg text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"

function PrimitiveEditor({
  fieldKey,
  value,
  original,
  topLevel,
  meta,
  onChange,
}: {
  fieldKey: string
  value: Json
  original: Json
  topLevel: boolean
  meta?: GmpEditFieldMeta
  onChange: (v: Json) => void
}) {
  const label = gmpFieldLabel(fieldKey)

  if (typeof original === "boolean" || meta?.type === "Boolean") {
    const checked = Boolean(value)
    return (
      <label
        className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm cursor-pointer select-none transition-colors ${
          checked ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-gray-200 bg-white text-gray-600"
        }`}
      >
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="h-4 w-4 accent-emerald-600"
        />
        <span className="font-medium">{label}</span>
        <span className="ml-auto text-xs font-bold">{checked ? "✓" : "✗"}</span>
      </label>
    )
  }

  let control: ReactNode
  const enumOptions = meta?.enumValues ?? getGmpEnumOptions(fieldKey, original)
  if (enumOptions) {
    control = (
      <select value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} className={inputClass}>
        {enumOptions.map((o) => (
          <option key={o} value={o}>
            {o.replace(/_/g, " ")}
          </option>
        ))}
      </select>
    )
  } else if (topLevel && isGmpStaffEditKey(fieldKey)) {
    control = (
      <GmpStaffSelect
        value={String(value ?? "")}
        onChange={(v) => onChange(v)}
        legacyValue={typeof original === "string" ? original : null}
        className={inputClass}
      />
    )
  } else if (typeof original === "number" || NUMBER_TYPES.includes(meta?.type || "")) {
    control = (
      <input
        type="number"
        step="any"
        value={value === null || value === undefined ? "" : String(value)}
        onChange={(e) =>
          onChange(e.target.value === "" ? (meta && !meta.required ? null : 0) : Number(e.target.value))
        }
        className={inputClass}
      />
    )
  } else {
    const text = value === null || value === undefined ? "" : String(value)
    control =
      text.length > 60 ? (
        <textarea value={text} rows={3} onChange={(e) => onChange(e.target.value)} className={inputClass} />
      ) : (
        <input type="text" value={text} onChange={(e) => onChange(e.target.value)} className={inputClass} />
      )
  }

  return (
    <label className="block">
      <span className="block text-[11px] font-semibold text-gray-500 mb-1">{label}</span>
      {control}
    </label>
  )
}

function ValueEditor({
  fieldKey,
  value,
  original,
  topLevel,
  meta,
  onChange,
}: {
  fieldKey: string
  value: Json
  original: Json
  topLevel: boolean
  meta?: GmpEditFieldMeta
  onChange: (v: Json) => void
}) {
  const label = gmpFieldLabel(fieldKey)
  // An empty JSON column has no rows to correct.
  if (meta?.type === "Json" && (original === null || original === undefined)) return null

  if (Array.isArray(original)) {
    const arr = Array.isArray(value) ? value : original
    if (arr.length === 0) return null
    return (
      <div className="sm:col-span-2 space-y-2">
        <p className="text-xs font-bold text-gray-700 uppercase tracking-wide">{label}</p>
        {arr.map((item, i) =>
          item && typeof item === "object" && !Array.isArray(item) ? (
            <div key={i} className="rounded-xl border border-gray-100 bg-gray-50/60 p-3">
              <p className="text-xs font-semibold text-gray-600 mb-2">{itemTitle(label, original[i], i)}</p>
              <ObjectFields
                value={item as Record<string, Json>}
                original={(original[i] ?? {}) as Record<string, Json>}
                topLevel={false}
                onChange={(next) => onChange(setAtPath(arr, [i], next))}
              />
            </div>
          ) : (
            <PrimitiveEditor
              key={i}
              fieldKey={`${fieldKey} ${i + 1}`}
              value={item}
              original={original[i]}
              topLevel={false}
              onChange={(next) => onChange(setAtPath(arr, [i], next))}
            />
          )
        )}
      </div>
    )
  }

  if (original && typeof original === "object") {
    return (
      <div className="sm:col-span-2 rounded-xl border border-gray-100 bg-gray-50/60 p-3">
        <p className="text-xs font-bold text-gray-700 uppercase tracking-wide mb-2">{label}</p>
        <ObjectFields
          value={(value ?? original) as Record<string, Json>}
          original={original as Record<string, Json>}
          topLevel={false}
          onChange={onChange}
        />
      </div>
    )
  }

  return (
    <PrimitiveEditor
      fieldKey={fieldKey}
      value={value}
      original={original}
      topLevel={topLevel}
      meta={meta}
      onChange={onChange}
    />
  )
}

function ObjectFields({
  value,
  original,
  topLevel,
  skipKeys = [],
  fieldMeta,
  onChange,
}: {
  value: Record<string, Json>
  original: Record<string, Json>
  topLevel: boolean
  skipKeys?: string[]
  fieldMeta?: Record<string, GmpEditFieldMeta>
  onChange: (next: Record<string, Json>) => void
}) {
  const keys = Object.keys(original).filter((k) => !isProtectedGmpEditKey(k) && !skipKeys.includes(k))
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
      {keys.map((k) => (
        <ValueEditor
          key={k}
          fieldKey={k}
          value={value[k]}
          original={original[k]}
          topLevel={topLevel}
          meta={topLevel ? fieldMeta?.[k] : undefined}
          onChange={(next) => onChange({ ...value, [k]: next })}
        />
      ))}
    </div>
  )
}

function GmpRecordEditModal({
  formType,
  id,
  onClose,
  onSaved,
}: {
  formType: string
  id: string
  onClose: () => void
  onSaved: () => void
}) {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const [original, setOriginal] = useState<Record<string, Json> | null>(null)
  const [draft, setDraft] = useState<Record<string, Json> | null>(null)
  const [readOnlyKeys, setReadOnlyKeys] = useState<string[]>([])
  const [fieldMeta, setFieldMeta] = useState<Record<string, GmpEditFieldMeta>>({})

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const res = await getGmpRecordForEdit(formType, id)
      if (cancelled) return
      if (res.success) {
        setOriginal(res.data)
        setDraft(res.data)
        setReadOnlyKeys(res.readOnlyKeys)
        setFieldMeta(res.fieldMeta)
      } else {
        setError(res.error)
      }
      setLoading(false)
    })()
    return () => {
      cancelled = true
    }
  }, [formType, id])

  const changedKeys = useMemo(() => {
    if (!original || !draft) return []
    return Object.keys(draft).filter(
      (k) => !readOnlyKeys.includes(k) && JSON.stringify(draft[k]) !== JSON.stringify(original[k])
    )
  }, [original, draft, readOnlyKeys])

  async function save() {
    if (!draft || changedKeys.length === 0) return onClose()
    setSaving(true)
    setError("")
    const changes = Object.fromEntries(changedKeys.map((k) => [k, draft[k]]))
    const res = await updateGmpReportRecord(formType, id, changes)
    setSaving(false)
    if (res.success) onSaved()
    else setError(res.error)
  }

  const recordDate = original?.date ? new Date(String(original.date)).toLocaleDateString("en-GB") : null
  const verifier = original
    ? (original.verifiedBy as string | null) || (original.isLocked ? "QC (locked)" : null)
    : null

  return (
    <div className="print:hidden fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div
        className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-gray-100 px-6 py-4">
          <div>
            <h2 className="text-lg font-bold text-gray-900">Edit Rekod</h2>
            <p className="text-xs text-gray-500 mt-0.5">
              {formType.toUpperCase()}
              {recordDate ? ` · ${recordDate}` : ""}
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {loading && (
            <div className="flex items-center justify-center py-12 text-gray-500 text-sm">
              <Loader2 className="h-5 w-5 animate-spin mr-2" /> Memuatkan rekod...
            </div>
          )}
          {verifier && (
            <div className="flex items-start gap-2 rounded-xl border border-blue-100 bg-blue-50 px-3 py-2.5 text-xs text-blue-800">
              <ShieldCheck className="h-4 w-4 mt-0.5 shrink-0" />
              <span>
                Rekod ini sudah disahkan oleh <strong>{verifier}</strong>. Pengesahan dan tandatangan kekal; print tetap
                sama. Edit ini direkod dalam audit log.
              </span>
            </div>
          )}
          {error && (
            <div className="rounded-xl border border-red-100 bg-red-50 px-3 py-2.5 text-sm text-red-700">{error}</div>
          )}
          {draft && original && (
            <ObjectFields
              value={draft}
              original={original}
              topLevel
              skipKeys={readOnlyKeys}
              fieldMeta={fieldMeta}
              onChange={(next) => setDraft(next)}
            />
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-gray-100 px-6 py-3">
          <span className="text-xs text-gray-500">
            {changedKeys.length > 0 ? `${changedKeys.length} medan diubah` : "Tiada perubahan"}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={save}
              disabled={saving || loading || changedKeys.length === 0}
              className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Simpan
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
