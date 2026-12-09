"use client"

import { useState } from "react"
import { X, Plus, Trash2, Loader2, AlertCircle, Globe } from "lucide-react"
import {
  CATEGORY_LABELS,
  EXTRACTION_MODE_LABELS,
  SOURCE_ROLE_LABELS,
  type CorporateExtractionModeValue,
  type CorporateSourceRoleValue,
} from "@/lib/corporate/types"

export interface EditableOrganization {
  id?: string
  code?: string
  name: string
  shortName: string
  category: string
  officialDomain: string | null
  extractionMode: CorporateExtractionModeValue
  includeOnlyExecutives: boolean
  customInstructions: string | null
  isActive: boolean
  sourceUrls: Array<{
    id?: string
    url: string
    role: CorporateSourceRoleValue
    adapterKey?: string | null
    isActive?: boolean
  }>
}

interface OrganizationModalProps {
  isOpen: boolean
  onClose: () => void
  onSaved: () => void
  organization: EditableOrganization | null
}

export function OrganizationModal(props: OrganizationModalProps) {
  if (!props.isOpen) return null
  return (
    <OrganizationModalForm
      key={props.organization?.id ?? "new-org"}
      {...props}
    />
  )
}

function OrganizationModalForm({
  onClose,
  onSaved,
  organization,
}: OrganizationModalProps) {
  const isEditing = Boolean(organization?.id)
  const [name, setName] = useState(organization?.name || "")
  const [shortName, setShortName] = useState(organization?.shortName || "")
  const [category, setCategory] = useState(organization?.category || "GOVERNMENT_AGENCY")
  const [officialDomain, setOfficialDomain] = useState(organization?.officialDomain || "")
  const [extractionMode, setExtractionMode] = useState<CorporateExtractionModeValue>(
    organization?.extractionMode || "AUTO_HYBRID"
  )
  const [includeOnlyExecutives, setIncludeOnlyExecutives] = useState(
    organization ? organization.includeOnlyExecutives : true
  )
  const [customInstructions, setCustomInstructions] = useState(
    organization?.customInstructions || ""
  )
  const [isActive, setIsActive] = useState(organization ? organization.isActive : true)
  const [sourceUrls, setSourceUrls] = useState<
    Array<{ url: string; role: CorporateSourceRoleValue; adapterKey?: string | null }>
  >(
    organization
      ? organization.sourceUrls.map((s) => ({
          url: s.url,
          role: s.role,
          adapterKey: s.adapterKey ?? null,
        }))
      : [{ url: "", role: "MANAGEMENT_TEAM" }]
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")

  const addSourceRow = () => {
    setSourceUrls((prev) => [...prev, { url: "", role: "STAFF_DIRECTORY" }])
  }

  const removeSourceRow = (index: number) => {
    setSourceUrls((prev) => prev.filter((_, i) => i !== index))
  }

  const updateSourceRow = (
    index: number,
    field: "url" | "role",
    value: string
  ) => {
    setSourceUrls((prev) =>
      prev.map((row, i) => (i === index ? { ...row, [field]: value } : row))
    )
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError("")
    setSaving(true)

    try {
      const cleanedUrls = sourceUrls
        .map((s) => ({ ...s, url: s.url.trim() }))
        .filter((s) => s.url.length > 0)

      const endpoint = isEditing
        ? `/api/corporate/organizations/${organization!.id}`
        : "/api/corporate/organizations"
      const method = isEditing ? "PATCH" : "POST"

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          shortName: shortName.trim() || name.trim(),
          category,
          officialDomain: officialDomain.trim() || null,
          extractionMode,
          includeOnlyExecutives,
          customInstructions: customInstructions.trim() || null,
          isActive,
          sourceUrls: cleanedUrls,
        }),
      })

      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to save organization.")

      onSaved()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save organization.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
      <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center border border-indigo-100">
              <Globe className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {isEditing ? `Configure ${organization?.shortName}` : "Add Customer Organization"}
              </h2>
              <p className="text-xs text-slate-500">
                Add direct directory URLs or rely on AI Web Search Grounding via the official domain.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Full Organization Name *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Majlis Amanah Rakyat"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Short Name / Acronym *
              </label>
              <input
                type="text"
                required
                value={shortName}
                onChange={(e) => setShortName(e.target.value)}
                placeholder="e.g. MARA"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              >
                {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Official Domain
              </label>
              <input
                type="text"
                value={officialDomain}
                onChange={(e) => setOfficialDomain(e.target.value)}
                placeholder="e.g. mara.gov.my"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Extraction Mode
              </label>
              <select
                value={extractionMode}
                onChange={(e) =>
                  setExtractionMode(e.target.value as CorporateExtractionModeValue)
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              >
                {Object.entries(EXTRACTION_MODE_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Source URLs */}
          <div className="space-y-2 pt-2 border-t border-slate-100">
            <div className="flex items-center justify-between">
              <div>
                <label className="block text-xs font-bold text-slate-800">
                  Directory &amp; Management Team URLs
                </label>
                <p className="text-[11px] text-slate-500">
                  Optional if using AI Web Search Grounding. You can add multiple links (e.g. Management Team + Staff Directory).
                </p>
              </div>
              <button
                type="button"
                onClick={addSourceRow}
                className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 bg-indigo-50 hover:bg-indigo-100 px-2.5 py-1.5 rounded-lg flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Add URL
              </button>
            </div>

            {sourceUrls.length === 0 ? (
              <p className="text-xs text-slate-400 italic py-2">
                No direct URLs configured — AI Web Search Grounding will search the official domain.
              </p>
            ) : (
              <div className="space-y-2">
                {sourceUrls.map((row, idx) => (
                  <div key={idx} className="flex flex-col sm:flex-row gap-2">
                    <select
                      value={row.role}
                      onChange={(e) => updateSourceRow(idx, "role", e.target.value)}
                      className="sm:w-44 px-2.5 py-2 text-xs border border-slate-300 rounded-xl bg-white"
                    >
                      {Object.entries(SOURCE_ROLE_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="url"
                      value={row.url}
                      onChange={(e) => updateSourceRow(idx, "url", e.target.value)}
                      placeholder="https://..."
                      className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                    />
                    <button
                      type="button"
                      onClick={() => removeSourceRow(idx)}
                      className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-xl self-end sm:self-center"
                      title="Remove URL"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              AI Extraction Guidance (Optional)
            </label>
            <textarea
              rows={2}
              value={customInstructions}
              onChange={(e) => setCustomInstructions(e.target.value)}
              placeholder="e.g. Focus on Pengurusan Tertinggi, CEO, Deputy CEOs, and Division Directors..."
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>

          <div className="flex flex-wrap gap-5 pt-1">
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={includeOnlyExecutives}
                onChange={(e) => setIncludeOnlyExecutives(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Extract executives / directors / division heads only</span>
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Include in one-click &ldquo;Sync All&rdquo;</span>
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-xl"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-sm disabled:opacity-60 flex items-center gap-2"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              {isEditing ? "Save Organization" : "Add Organization"}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
