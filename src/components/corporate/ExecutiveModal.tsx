"use client"

import { useState } from "react"
import { X, Loader2, AlertCircle, Lock, Unlock, UserCheck } from "lucide-react"
import { SENIORITY_LABELS, type ExecutiveSeniorityValue } from "@/lib/corporate/types"

export interface OrgOption {
  id: string
  shortName: string
  name: string
}

export interface EditableExecutive {
  id?: string
  organizationId: string
  salutation: string | null
  fullName: string
  designation: string
  division: string | null
  seniority: ExecutiveSeniorityValue
  email: string | null
  phone: string | null
  officeLocation: string | null
  sourceUrl: string | null
  status: "ACTIVE" | "NEEDS_VERIFICATION" | "INACTIVE"
  manuallyEdited: boolean
  notes: string | null
}

interface ExecutiveModalProps {
  isOpen: boolean
  onClose: () => void
  onSaved: () => void
  organizations: OrgOption[]
  executive: EditableExecutive | null
  defaultOrganizationId?: string
}

export function ExecutiveModal(props: ExecutiveModalProps) {
  if (!props.isOpen) return null
  return (
    <ExecutiveModalForm
      key={props.executive?.id ?? `new-${props.defaultOrganizationId ?? "default"}`}
      {...props}
    />
  )
}

function ExecutiveModalForm({
  onClose,
  onSaved,
  organizations,
  executive,
  defaultOrganizationId,
}: ExecutiveModalProps) {
  const isEditing = Boolean(executive?.id)
  const initialOrgId = executive
    ? executive.organizationId
    : defaultOrganizationId && defaultOrganizationId !== "ALL"
      ? defaultOrganizationId
      : organizations[0]?.id || ""

  const [organizationId, setOrganizationId] = useState(initialOrgId)
  const [salutation, setSalutation] = useState(executive?.salutation || "")
  const [fullName, setFullName] = useState(executive?.fullName || "")
  const [designation, setDesignation] = useState(executive?.designation || "")
  const [division, setDivision] = useState(executive?.division || "")
  const [seniority, setSeniority] = useState<ExecutiveSeniorityValue>(
    executive?.seniority || "SENIOR_MANAGEMENT"
  )
  const [email, setEmail] = useState(executive?.email || "")
  const [phone, setPhone] = useState(executive?.phone || "")
  const [officeLocation, setOfficeLocation] = useState(executive?.officeLocation || "")
  const [sourceUrl, setSourceUrl] = useState(executive?.sourceUrl || "")
  const [status, setStatus] = useState<"ACTIVE" | "NEEDS_VERIFICATION" | "INACTIVE">(
    executive?.status || "ACTIVE"
  )
  const [manuallyEdited, setManuallyEdited] = useState(
    executive ? executive.manuallyEdited : true
  )
  const [notes, setNotes] = useState(executive?.notes || "")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError("")
    setSaving(true)

    try {
      const endpoint = isEditing
        ? `/api/corporate/executives/${executive!.id}`
        : "/api/corporate/executives"
      const method = isEditing ? "PATCH" : "POST"

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationId,
          salutation: salutation.trim() || null,
          fullName: fullName.trim(),
          designation: designation.trim(),
          division: division.trim() || null,
          seniority,
          email: email.trim() || null,
          phone: phone.trim() || null,
          officeLocation: officeLocation.trim() || null,
          sourceUrl: sourceUrl.trim() || null,
          status,
          manuallyEdited,
          notes: notes.trim() || null,
        }),
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || "Failed to save executive.")
      }

      onSaved()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save executive.")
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
              <UserCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {isEditing ? "Edit Executive Record" : "Add Executive Manually"}
              </h2>
              <p className="text-xs text-slate-500">
                Curated edits can be locked so future auto-syncs do not overwrite them.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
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
                Customer Organization *
              </label>
              <select
                value={organizationId}
                onChange={(e) => setOrganizationId(e.target.value)}
                disabled={isEditing}
                required
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white disabled:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              >
                {organizations.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.shortName} — {o.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Salutation / Honorific
              </label>
              <input
                type="text"
                value={salutation}
                onChange={(e) => setSalutation(e.target.value)}
                placeholder="e.g. YBhg. Datuk Dr."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Full Name *
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                placeholder="e.g. Rizal bin Dato' Nainy"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Designation / Title *
              </label>
              <input
                type="text"
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                required
                placeholder="e.g. Chief Executive Officer"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Seniority Tier
              </label>
              <select
                value={seniority}
                onChange={(e) => setSeniority(e.target.value as ExecutiveSeniorityValue)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              >
                {Object.entries(SENIORITY_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Division / Department
              </label>
              <input
                type="text"
                value={division}
                onChange={(e) => setDivision(e.target.value)}
                placeholder="e.g. Pejabat Ketua Pengarah"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Status
              </label>
              <select
                value={status}
                onChange={(e) =>
                  setStatus(e.target.value as "ACTIVE" | "NEEDS_VERIFICATION" | "INACTIVE")
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              >
                <option value="ACTIVE">Active</option>
                <option value="NEEDS_VERIFICATION">Needs Verification</option>
                <option value="INACTIVE">Inactive / Departed</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Official Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@agency.gov.my"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Phone / Extension
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="e.g. 03-2775 6000 ext. 123"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Office Location
              </label>
              <input
                type="text"
                value={officeLocation}
                onChange={(e) => setOfficeLocation(e.target.value)}
                placeholder="e.g. Putrajaya / Kuala Lumpur"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Reference URL
              </label>
              <input
                type="url"
                value={sourceUrl}
                onChange={(e) => setSourceUrl(e.target.value)}
                placeholder="https://..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Internal Corporate Notes
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. PA contact, courtesy visit notes, preferred invitation protocol..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>
          </div>

          <label className="flex items-start gap-3 p-3 rounded-xl bg-amber-50/70 border border-amber-200/80 cursor-pointer">
            <input
              type="checkbox"
              checked={manuallyEdited}
              onChange={(e) => setManuallyEdited(e.target.checked)}
              className="mt-0.5 rounded border-amber-300 text-indigo-600 focus:ring-indigo-500"
            />
            <div className="text-xs">
              <span className="font-semibold text-amber-950 flex items-center gap-1.5">
                {manuallyEdited ? (
                  <Lock className="w-3.5 h-3.5 text-amber-600" />
                ) : (
                  <Unlock className="w-3.5 h-3.5 text-slate-400" />
                )}
                Lock record against automatic sync overwrites
              </span>
              <p className="text-amber-800/80 mt-0.5">
                When enabled, future one-click website syncs will preserve your manual edits on this executive.
              </p>
            </div>
          </label>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-xl transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-sm transition-colors disabled:opacity-60 flex items-center gap-2"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              {isEditing ? "Save Changes" : "Add Executive"}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
