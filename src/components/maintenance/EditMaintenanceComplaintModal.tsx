"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import {
  X,
  Save,
  Loader2,
  AlertCircle,
  MapPin,
  Cog,
  Building,
  Zap,
  HelpCircle,
  Edit3,
  UserCheck,
  ShieldAlert,
} from "lucide-react"
import { updateMaintenanceTicketComplaint } from "@/app/actions/maintenance-ticket"
import {
  buildFmsLocationDropdownOptions,
  findMatchingFmsLocation,
  FMS_OTHER_LOCATION,
} from "@/lib/fms-locations-shared"

interface EditMaintenanceComplaintModalProps {
  ticket: {
    id: string
    ticketNumber: number
    title: string
    reasonOfWork?: string | null
    location: string
    specificArea?: string | null
    ticketType: string
    priority: string
    requesterName: string
    requesterPhone: string
    requesterEmail?: string | null
  }
  locations?: string[]
  onClose: () => void
  onSaved?: (updated: {
    id: string
    title: string
    reasonOfWork: string | null
    location: string
    specificArea: string | null
    ticketType: string
    priority: string
    requesterName: string
    requesterPhone: string
    requesterEmail: string | null
  }) => void
}

const CATEGORIES = [
  { id: "MECHANICAL", label: "Mechanical", icon: Cog },
  { id: "CIVIL", label: "Civil & Facility", icon: Building },
  { id: "ELECTRICAL", label: "Electrical", icon: Zap },
  { id: "OTHERS", label: "Others", icon: HelpCircle },
] as const

const PRIORITIES = [
  { id: "LOW", label: "Low" },
  { id: "MEDIUM", label: "Medium" },
  { id: "HIGH", label: "High" },
  { id: "URGENT", label: "Urgent" },
] as const

export function EditMaintenanceComplaintModal({
  ticket,
  locations,
  onClose,
  onSaved,
}: EditMaintenanceComplaintModalProps) {
  const router = useRouter()
  const formattedLog = `BO2-MT-${ticket.ticketNumber.toString().padStart(4, "0")}`
  const locationOptions = buildFmsLocationDropdownOptions(locations)
  const matchedInitialLocation = findMatchingFmsLocation(ticket.location, locationOptions)

  const [title, setTitle] = useState(ticket.title || "")
  const [reasonOfWork, setReasonOfWork] = useState(ticket.reasonOfWork || "")
  const [selectedLocation, setSelectedLocation] = useState<string>(
    matchedInitialLocation ? matchedInitialLocation : FMS_OTHER_LOCATION
  )
  const [customLocation, setCustomLocation] = useState<string>(
    matchedInitialLocation ? "" : ticket.location || ""
  )
  const [specificArea, setSpecificArea] = useState(ticket.specificArea || "")
  const [ticketType, setTicketType] = useState(ticket.ticketType || "MECHANICAL")
  const [priority, setPriority] = useState(ticket.priority || "MEDIUM")
  const [requesterName, setRequesterName] = useState(ticket.requesterName || "")
  const [requesterPhone, setRequesterPhone] = useState(ticket.requesterPhone || "")
  const [requesterEmail, setRequesterEmail] = useState(ticket.requesterEmail || "")

  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState("")

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setError("")

    const finalLocation =
      selectedLocation === FMS_OTHER_LOCATION
        ? customLocation.trim()
        : selectedLocation.trim()

    if (!title.trim()) {
      setError("Work description is required.")
      return
    }
    if (!finalLocation) {
      setError("Please select or specify a plant location.")
      return
    }
    if (!requesterName.trim() || !requesterPhone.trim()) {
      setError("Requester name and phone number are required.")
      return
    }

    setIsSaving(true)
    const formData = new FormData()
    formData.set("title", title.trim())
    formData.set("reasonOfWork", reasonOfWork.trim())
    formData.set("location", finalLocation)
    formData.set("specificArea", specificArea.trim())
    formData.set("ticketType", ticketType)
    formData.set("priority", priority)
    formData.set("requesterName", requesterName.trim())
    formData.set("requesterPhone", requesterPhone.trim())
    formData.set("requesterEmail", requesterEmail.trim())

    const res = await updateMaintenanceTicketComplaint(ticket.id, formData)
    setIsSaving(false)

    if (!res.success) {
      setError(res.error || "Failed to update user complaint.")
      return
    }

    if (res.ticket && onSaved) {
      onSaved(res.ticket)
    }
    router.refresh()
    onClose()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
      <div
        className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm transition-opacity"
        onClick={onClose}
      />

      <div className="relative bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-2xl w-full overflow-hidden animate-in zoom-in-95 duration-200 z-10 my-8 max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="bg-gradient-to-r from-amber-900 via-amber-800 to-slate-900 p-5 text-white flex items-start justify-between shrink-0">
          <div>
            <div className="flex items-center gap-2 mb-1.5">
              <span className="bg-amber-400/20 text-amber-200 font-mono font-bold text-xs px-2.5 py-0.5 rounded-md border border-amber-300/30">
                {formattedLog}
              </span>
              <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-white/10 text-amber-100 border border-white/20 inline-flex items-center gap-1">
                <ShieldAlert className="h-3 w-3" />
                Admin Complaint Edit
              </span>
            </div>
            <h2 className="text-lg font-bold text-white flex items-center gap-2">
              <Edit3 className="h-4 w-4 text-amber-300" />
              Edit User Complaint Details
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-amber-200 hover:text-white bg-white/10 hover:bg-white/20 p-2 rounded-full transition-colors ml-4 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="p-5 sm:p-6 overflow-y-auto space-y-5 flex-1">
            {error && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs font-semibold text-red-700 flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Location & Specific Area */}
            <div className="p-4 bg-amber-50/50 border border-amber-200/80 rounded-xl space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-amber-600" />
                  Location Details
                </span>
                {!matchedInitialLocation && ticket.location && (
                  <span className="text-[11px] text-amber-700 font-medium">
                    Current saved: &ldquo;{ticket.location}&rdquo;
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Plant Location <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={selectedLocation}
                    onChange={(e) => setSelectedLocation(e.target.value)}
                    className="w-full text-xs px-3 py-2.5 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 font-medium text-slate-800"
                  >
                    {locationOptions.map((loc) => (
                      <option key={loc} value={loc}>
                        {loc}
                      </option>
                    ))}
                  </select>
                  {selectedLocation === FMS_OTHER_LOCATION && (
                    <input
                      type="text"
                      required
                      value={customLocation}
                      onChange={(e) => setCustomLocation(e.target.value)}
                      placeholder="Specify exact plant / custom location"
                      className="mt-2 w-full text-xs px-3 py-2 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 text-slate-800"
                    />
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
                    Specific Area / Line / Asset
                  </label>
                  <input
                    type="text"
                    value={specificArea}
                    onChange={(e) => setSpecificArea(e.target.value)}
                    placeholder="e.g. Blow Moulder BM3, Changing Room"
                    className="w-full text-xs px-3 py-2.5 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 text-slate-800"
                  />
                </div>
              </div>
            </div>

            {/* Work Description & Symptoms */}
            <div className="space-y-3.5">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
                  Work Description / Complaint Title <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Describe the breakdown or repair request"
                  className="w-full text-xs px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 font-medium text-slate-900"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1">
                  Reported Symptoms / Reason of Work
                </label>
                <textarea
                  rows={3}
                  value={reasonOfWork}
                  onChange={(e) => setReasonOfWork(e.target.value)}
                  placeholder="Detailed symptoms, observations, or justification..."
                  className="w-full text-xs px-3.5 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 text-slate-800"
                />
              </div>
            </div>

            {/* Category & Priority */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                  Category of Issue
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {CATEGORIES.map((cat) => {
                    const Icon = cat.icon
                    const isSelected = ticketType === cat.id
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setTicketType(cat.id)}
                        className={`p-2 rounded-xl border text-left flex items-center gap-1.5 transition-all cursor-pointer ${
                          isSelected
                            ? "bg-amber-50 border-amber-500 text-amber-900 font-bold ring-2 ring-amber-500/20"
                            : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <Icon className={`h-3.5 w-3.5 shrink-0 ${isSelected ? "text-amber-600" : "text-slate-400"}`} />
                        <span className="text-xs truncate">{cat.label}</span>
                      </button>
                    )
                  })}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                  Urgency / Priority
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {PRIORITIES.map((p) => {
                    const isSelected = priority === p.id
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setPriority(p.id)}
                        className={`py-2 px-3 rounded-xl border text-center text-xs transition-all cursor-pointer ${
                          isSelected
                            ? p.id === "URGENT"
                              ? "bg-red-50 border-red-500 text-red-700 font-bold ring-2 ring-red-500/20"
                              : p.id === "HIGH"
                              ? "bg-orange-50 border-orange-500 text-orange-700 font-bold ring-2 ring-orange-500/20"
                              : "bg-amber-50 border-amber-500 text-amber-900 font-bold ring-2 ring-amber-500/20"
                            : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                        }`}
                      >
                        {p.label}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>

            {/* Requester Info */}
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                <UserCheck className="h-3.5 w-3.5 text-slate-500" />
                Requester Info
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={requesterName}
                    onChange={(e) => setRequesterName(e.target.value)}
                    className="w-full text-xs px-3 py-2 rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Phone <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={requesterPhone}
                    onChange={(e) => setRequesterPhone(e.target.value)}
                    className="w-full text-xs px-3 py-2 rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Email
                  </label>
                  <input
                    type="email"
                    value={requesterEmail}
                    onChange={(e) => setRequesterEmail(e.target.value)}
                    placeholder="Optional"
                    className="w-full text-xs px-3 py-2 rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 text-slate-800"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3 shrink-0">
            <p className="text-[11px] text-slate-500">
              All changes are logged automatically in the ticket activity timeline.
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onClose}
                disabled={isSaving}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-200 rounded-xl transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="px-5 py-2 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 rounded-xl shadow-sm transition-colors flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                <span>Save Complaint</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}
