"use client"

import React, { useMemo, useState } from "react"
import {
  AlertCircle,
  AlertTriangle,
  Bell,
  BellOff,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Loader2,
  Mail,
  Pencil,
  Plus,
  RotateCw,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  X,
} from "lucide-react"
import {
  BD_NOTIFICATION_RECORD_TYPES,
  BD_NOTIFICATION_STAGES,
  BD_OUTBOX_STAGE_LABELS,
} from "@/lib/business-development/constants"
import { formatMalaysiaDateTime } from "@/lib/dateTime"
import {
  createBdNotificationRecipient,
  deleteBdNotificationRecipient,
  getBdOutboxPaginated,
  retryBdOutboxEmailAction,
  sendBdTestEmailAction,
  toggleBdNotificationRecipient,
  updateBdNotificationRecipient,
  updateBdNotificationSettingsAction,
} from "@/app/actions/bd-notifications"

type Recipient = {
  id: string
  name: string
  email: string
  recordType: string
  stage: string
  isEnabled: boolean
  createdAt: string
  updatedAt: string
}

type OutboxItem = {
  id: string
  referenceNo: string | null
  recordType: string
  stage: string
  to: string
  subject: string
  status: string
  error: string | null
  attempts: number
  sentAt: string | null
  createdAt: string
}

type SystemUserOption = {
  id: string
  name: string
  email: string
  role: string
}

type GlobalSettings = {
  masterEnabled: boolean
  notifyRequester: boolean
}

const COVERAGE_STAGES = [
  { id: "HOD", label: "HOD Approval", workflows: ["CLAIM", "ADVANCE", "PETTY_CASH"] as const },
  { id: "COO", label: "COO (Sample)", workflows: ["ADVANCE"] as const },
  { id: "HR", label: "HR Review", workflows: ["CLAIM"] as const },
  { id: "FINANCE", label: "Finance / Accountant", workflows: ["CLAIM", "ADVANCE", "PETTY_CASH"] as const },
  { id: "MD", label: "GM / MD Final", workflows: ["CLAIM"] as const },
  { id: "CAR_ADMIN", label: "Car Admin", workflows: ["CAR_REQUEST"] as const },
  { id: "CREDIT_HOLD", label: "Credit Hold Alert", workflows: ["CREDIT_CHECK"] as const },
  { id: "SOD_URGENT", label: "SOD Urgent Queue", workflows: ["EXPEDITE"] as const },
] as const

function getRecordTypeBadge(recordType: string) {
  switch (recordType) {
    case "CLAIM":
      return { label: "Claims & TEV", className: "bg-teal-50 text-teal-700 border-teal-200" }
    case "ADVANCE":
      return { label: "Advances", className: "bg-indigo-50 text-indigo-700 border-indigo-200" }
    case "PETTY_CASH":
      return { label: "Petty Cash", className: "bg-amber-50 text-amber-800 border-amber-200" }
    case "CAR_REQUEST":
      return { label: "Car Requests", className: "bg-sky-50 text-sky-700 border-sky-200" }
    case "CREDIT_CHECK":
      return { label: "Credit Check", className: "bg-rose-50 text-rose-700 border-rose-200" }
    case "EXPEDITE":
      return { label: "Expedite", className: "bg-orange-50 text-orange-700 border-orange-200" }
    case "TEST":
      return { label: "Test", className: "bg-slate-100 text-slate-700 border-slate-200" }
    default:
      return { label: "All BD Forms", className: "bg-slate-900 text-white border-slate-900" }
  }
}

function getStageBadge(stage: string) {
  const label = BD_OUTBOX_STAGE_LABELS[stage] || stage
  switch (stage) {
    case "ALL":
      return { label, className: "bg-slate-100 text-slate-800 border-slate-300" }
    case "ADMIN_CHECK":
      return { label, className: "bg-sky-50 text-sky-700 border-sky-200" }
    case "HOD":
      return { label, className: "bg-amber-50 text-amber-800 border-amber-200" }
    case "COO":
      return { label, className: "bg-purple-50 text-purple-700 border-purple-200" }
    case "HR":
      return { label, className: "bg-violet-50 text-violet-700 border-violet-200" }
    case "FINANCE":
      return { label, className: "bg-cyan-50 text-cyan-800 border-cyan-200" }
    case "MD":
      return { label, className: "bg-indigo-50 text-indigo-800 border-indigo-200" }
    case "CAR_ADMIN":
      return { label, className: "bg-blue-50 text-blue-700 border-blue-200" }
    case "CREDIT_HOLD":
      return { label, className: "bg-rose-50 text-rose-700 border-rose-200" }
    case "SOD_URGENT":
      return { label, className: "bg-orange-50 text-orange-700 border-orange-200" }
    case "REQUESTER":
      return { label, className: "bg-emerald-50 text-emerald-700 border-emerald-200" }
    default:
      return { label, className: "bg-slate-100 text-slate-700 border-slate-200" }
  }
}

export function BdNotificationSettingsClient({
  initialRecipients,
  initialSettings,
  initialOutbox = [],
  initialTotalCount = 0,
  initialSentCount = 0,
  initialFailedCount = 0,
  initialTotalPages = 1,
  systemUsers = [],
  userName,
  userEmail,
  migrationPending = false,
}: {
  initialRecipients: Recipient[]
  initialSettings: GlobalSettings
  initialOutbox?: OutboxItem[]
  initialTotalCount?: number
  initialSentCount?: number
  initialFailedCount?: number
  initialTotalPages?: number
  systemUsers?: SystemUserOption[]
  userName: string
  userEmail: string
  migrationPending?: boolean
}) {
  const [activeTab, setActiveTab] = useState<"RECIPIENTS" | "OUTBOX">("RECIPIENTS")
  const [recipients, setRecipients] = useState<Recipient[]>(initialRecipients)
  const [settings, setSettings] = useState<GlobalSettings>(initialSettings)
  const [isUpdatingSettings, setIsUpdatingSettings] = useState(false)

  // Outbox state
  const [outbox, setOutbox] = useState<OutboxItem[]>(initialOutbox)
  const [outboxPage, setOutboxPage] = useState<number>(1)
  const [totalCount, setTotalCount] = useState<number>(initialTotalCount)
  const [sentCount, setSentCount] = useState<number>(initialSentCount)
  const [failedCount, setFailedCount] = useState<number>(initialFailedCount)
  const [totalPages, setTotalPages] = useState<number>(initialTotalPages)
  const [isOutboxLoading, setIsOutboxLoading] = useState<boolean>(false)
  const [retryingId, setRetryingId] = useState<string | null>(null)

  // Feedback state
  const [error, setError] = useState("")
  const [success, setSuccess] = useState("")

  // Filters
  const [searchQuery, setSearchQuery] = useState("")
  const [recordTypeFilter, setRecordTypeFilter] = useState<string>("ALL")
  const [stageFilter, setStageFilter] = useState<string>("ALL")

  // Add/Edit Recipient Modal
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingRecipient, setEditingRecipient] = useState<Recipient | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [selectedUserId, setSelectedUserId] = useState<string>("")
  const [formState, setFormState] = useState({
    name: "",
    email: "",
    recordType: "ALL",
    stage: "ALL",
    isEnabled: true,
  })

  // Test Email Modal
  const [isTestModalOpen, setIsTestModalOpen] = useState(false)
  const [testEmail, setTestEmail] = useState(userEmail || "")
  const [testName, setTestName] = useState(userName || "BD Admin")
  const [isSendingTest, setIsSendingTest] = useState(false)
  const [testFeedback, setTestFeedback] = useState<{ success?: boolean; message?: string } | null>(null)

  const flashSuccess = (message: string) => {
    setSuccess(message)
    setError("")
    setTimeout(() => setSuccess(""), 3000)
  }

  // Filter stage options in modal based on selected record type
  const availableStagesForForm = useMemo(() => {
    if (formState.recordType === "ALL") return BD_NOTIFICATION_STAGES
    return BD_NOTIFICATION_STAGES.filter(
      (s) =>
        s.id === "ALL" ||
        (s.appliesTo as readonly string[]).includes(formState.recordType),
    )
  }, [formState.recordType])

  // Stage coverage matrix
  const stageCoverage = useMemo(() => {
    const active = recipients.filter((r) => r.isEnabled)
    const countFor = (
      recordType: "CLAIM" | "ADVANCE" | "PETTY_CASH" | "CAR_REQUEST" | "CREDIT_CHECK" | "EXPEDITE",
      stage: string,
    ) => {
      const uniqueEmails = new Set(
        active
          .filter(
            (r) =>
              (r.recordType === "ALL" || r.recordType === recordType) &&
              (r.stage === "ALL" || r.stage === stage),
          )
          .map((r) => r.email.trim().toLowerCase()),
      )
      return uniqueEmails.size
    }

    return COVERAGE_STAGES.map((st) => ({
      ...st,
      claimCount: (st.workflows as readonly string[]).includes("CLAIM") ? countFor("CLAIM", st.id) : null,
      advanceCount: (st.workflows as readonly string[]).includes("ADVANCE") ? countFor("ADVANCE", st.id) : null,
      pettyCashCount: (st.workflows as readonly string[]).includes("PETTY_CASH")
        ? countFor("PETTY_CASH", st.id)
        : null,
      carCount: (st.workflows as readonly string[]).includes("CAR_REQUEST")
        ? countFor("CAR_REQUEST", st.id)
        : null,
      creditCount: (st.workflows as readonly string[]).includes("CREDIT_CHECK")
        ? countFor("CREDIT_CHECK", st.id)
        : null,
      expediteCount: (st.workflows as readonly string[]).includes("EXPEDITE")
        ? countFor("EXPEDITE", st.id)
        : null,
    }))
  }, [recipients])

  // Filtered recipients list
  const filteredRecipients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return recipients.filter((r) => {
      const matchesSearch =
        !q || r.name.toLowerCase().includes(q) || r.email.toLowerCase().includes(q)
      const matchesRecordType = recordTypeFilter === "ALL" || r.recordType === recordTypeFilter
      const matchesStage = stageFilter === "ALL" || r.stage === stageFilter
      return matchesSearch && matchesRecordType && matchesStage
    })
  }, [recipients, searchQuery, recordTypeFilter, stageFilter])

  const activeRecipientsCount = recipients.filter((r) => r.isEnabled).length

  const handleGlobalSettingToggle = async (key: keyof GlobalSettings) => {
    if (isUpdatingSettings) return
    const nextValue = !settings[key]
    const prevSettings = settings
    setSettings({ ...settings, [key]: nextValue })
    setIsUpdatingSettings(true)
    setError("")

    const res = await updateBdNotificationSettingsAction({ [key]: nextValue })
    setIsUpdatingSettings(false)

    if (!res.success) {
      setSettings(prevSettings)
      setError(res.error || "Failed to update notification settings.")
    } else if (res.settings) {
      setSettings(res.settings)
      flashSuccess(
        key === "masterEnabled"
          ? nextValue
            ? "BD email notifications resumed."
            : "All BD email notifications paused."
          : nextValue
            ? "Requester status update emails enabled."
            : "Requester status update emails disabled.",
      )
    }
  }

  const openAddModal = () => {
    setEditingRecipient(null)
    setSelectedUserId("")
    setFormState({
      name: "",
      email: "",
      recordType: "ALL",
      stage: "ALL",
      isEnabled: true,
    })
    setError("")
    setIsModalOpen(true)
  }

  const openEditModal = (rec: Recipient) => {
    setEditingRecipient(rec)
    const matchedUser = systemUsers.find(
      (u) => u.email.toLowerCase() === rec.email.toLowerCase(),
    )
    setSelectedUserId(matchedUser?.id || "")
    setFormState({
      name: rec.name,
      email: rec.email,
      recordType: rec.recordType || "ALL",
      stage: rec.stage || "ALL",
      isEnabled: rec.isEnabled,
    })
    setError("")
    setIsModalOpen(true)
  }

  const handleQuickPickUser = (userId: string) => {
    setSelectedUserId(userId)
    if (!userId) return
    const found = systemUsers.find((u) => u.id === userId)
    if (found) {
      setFormState((prev) => ({
        ...prev,
        name: found.name,
        email: found.email,
      }))
    }
  }

  const handleRecordTypeChange = (nextRecordType: string) => {
    setFormState((prev) => {
      const stageMeta = BD_NOTIFICATION_STAGES.find((s) => s.id === prev.stage)
      const stageStillValid =
        nextRecordType === "ALL" ||
        prev.stage === "ALL" ||
        (stageMeta && (stageMeta.appliesTo as readonly string[]).includes(nextRecordType))
      return {
        ...prev,
        recordType: nextRecordType,
        stage: stageStillValid ? prev.stage : "ALL",
      }
    })
  }

  const handleSubmitRecipient = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsSubmitting(true)
    setError("")

    const fData = new FormData()
    fData.set("name", formState.name)
    fData.set("email", formState.email)
    fData.set("recordType", formState.recordType)
    fData.set("stage", formState.stage)
    fData.set("isEnabled", formState.isEnabled ? "true" : "false")

    if (editingRecipient) {
      const res = await updateBdNotificationRecipient(editingRecipient.id, fData)
      setIsSubmitting(false)
      if (res.success && res.recipient) {
        setRecipients((prev) =>
          prev.map((r) => (r.id === editingRecipient.id ? res.recipient! : r)),
        )
        setIsModalOpen(false)
        flashSuccess("Recipient rule updated successfully.")
      } else {
        setError(res.error || "Failed to update recipient.")
      }
    } else {
      const res = await createBdNotificationRecipient(fData)
      setIsSubmitting(false)
      if (res.success && res.recipient) {
        setRecipients((prev) => [...prev, res.recipient!])
        setIsModalOpen(false)
        flashSuccess("Recipient rule added successfully.")
      } else {
        setError(res.error || "Failed to add recipient.")
      }
    }
  }

  const handleToggleRecipient = async (id: string, currentStatus: boolean) => {
    const nextStatus = !currentStatus
    setRecipients((prev) =>
      prev.map((r) => (r.id === id ? { ...r, isEnabled: nextStatus } : r)),
    )

    const res = await toggleBdNotificationRecipient(id, nextStatus)
    if (!res.success) {
      setRecipients((prev) =>
        prev.map((r) => (r.id === id ? { ...r, isEnabled: currentStatus } : r)),
      )
      setError(res.error || "Failed to update recipient status.")
    } else {
      flashSuccess(nextStatus ? "Recipient enabled." : "Recipient disabled.")
    }
  }

  const handleDeleteRecipient = async (id: string, name: string) => {
    if (!confirm(`Remove ${name} from BD email notifications?`)) return

    const res = await deleteBdNotificationRecipient(id)
    if (res.success) {
      setRecipients((prev) => prev.filter((r) => r.id !== id))
      flashSuccess("Recipient removed.")
    } else {
      setError(res.error || "Failed to delete recipient.")
    }
  }

  const handlePageChange = async (newPage: number) => {
    if (newPage < 1 || (totalPages > 0 && newPage > totalPages) || isOutboxLoading) return
    setIsOutboxLoading(true)
    setError("")
    try {
      const res = await getBdOutboxPaginated(newPage, 10)
      setOutbox(res.items)
      setTotalCount(res.totalCount)
      setSentCount(res.sentCount)
      setFailedCount(res.failedCount)
      setTotalPages(res.totalPages)
      setOutboxPage(res.currentPage)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load outbox logs.")
    } finally {
      setIsOutboxLoading(false)
    }
  }

  const handleRetryOutbox = async (id: string) => {
    setRetryingId(id)
    setError("")
    const res = await retryBdOutboxEmailAction(id)
    setRetryingId(null)

    if (res.success) {
      flashSuccess("Email resent successfully via Resend.")
      await handlePageChange(outboxPage)
    } else {
      setError(res.error || "Retry failed. Email provider rejected delivery.")
      await handlePageChange(outboxPage)
    }
  }

  const handleSendTestEmail = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsSendingTest(true)
    setTestFeedback(null)

    const res = await sendBdTestEmailAction(testEmail, testName)
    setIsSendingTest(false)

    if (res.success) {
      setTestFeedback({
        success: true,
        message: res.message || "Test email dispatched successfully.",
      })
      await handlePageChange(1)
    } else {
      setTestFeedback({
        success: false,
        message: res.error || "Failed to send test email.",
      })
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 rounded-full bg-teal-50 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-teal-700">
            <ShieldCheck className="h-3.5 w-3.5" />
            Strict Opt-In Routing
          </div>
          <h1 className="text-2xl font-black tracking-tight text-slate-950">
            BD Email Notifications
          </h1>
          <p className="max-w-2xl text-sm text-slate-600">
            Control exactly who receives automated workflow emails for BD Claims / TEV, Advance Requests, Petty Cash, Car Requests, and Credit Check Rejections. SuperAdmins and unconfigured stages will not receive emails unless explicitly listed below.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setTestFeedback(null)
              setIsTestModalOpen(true)
            }}
            disabled={migrationPending}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5 text-teal-600" />
            Send Test Email
          </button>
          <button
            type="button"
            onClick={openAddModal}
            disabled={migrationPending}
            className="inline-flex items-center gap-2 rounded-xl bg-slate-950 px-4 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            Add Recipient
          </button>
        </div>
      </div>

      {/* Migration Pending Warning */}
      {migrationPending && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div>
            <p className="font-bold">Database Migration Pending</p>
            <p className="mt-0.5 text-xs leading-relaxed text-amber-800">
              The <code className="rounded bg-amber-100 px-1 py-0.5 font-mono">BdNotificationRecipient</code> and{" "}
              <code className="rounded bg-amber-100 px-1 py-0.5 font-mono">BdNotificationOutbox</code> tables are not created yet. Apply{" "}
              <code className="rounded bg-amber-100 px-1 py-0.5 font-mono">prisma/bd_notifications_migration.sql</code> in Supabase SQL Editor and refresh this page. No emails are being sent in the meantime (fail-closed).
            </p>
          </div>
        </div>
      )}

      {/* Alerts */}
      {error && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError("")} className="text-rose-500 hover:text-rose-700">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {success && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{success}</span>
        </div>
      )}

      {/* Global Switches */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* Master Switch */}
        <div className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-start gap-3.5">
            <div
              className={`rounded-xl p-2.5 ${
                settings.masterEnabled
                  ? "bg-teal-50 text-teal-700"
                  : "bg-rose-50 text-rose-600"
              }`}
            >
              {settings.masterEnabled ? (
                <Bell className="h-5 w-5" />
              ) : (
                <BellOff className="h-5 w-5" />
              )}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-black text-slate-950">Master Email Switch</h2>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                    settings.masterEnabled
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-rose-100 text-rose-700"
                  }`}
                >
                  {settings.masterEnabled ? "Active" : "Paused"}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                When paused, all automated BD Claim and Advance emails (including requester alerts) are silenced immediately.
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={settings.masterEnabled}
            disabled={isUpdatingSettings}
            onClick={() => handleGlobalSettingToggle("masterEnabled")}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none disabled:opacity-50 ${
              settings.masterEnabled ? "bg-teal-600" : "bg-slate-300"
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition ${
                settings.masterEnabled ? "translate-x-5" : "translate-x-0"
              }`}
            />
          </button>
        </div>

        {/* Notify Requester Switch */}
        <div className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-start gap-3.5">
            <div
              className={`rounded-xl p-2.5 ${
                settings.notifyRequester
                  ? "bg-sky-50 text-sky-700"
                  : "bg-slate-100 text-slate-500"
              }`}
            >
              <UserCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-black text-slate-950">
                  Notify Requester on Status Updates
                </h2>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                    settings.notifyRequester
                      ? "bg-sky-100 text-sky-700"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {settings.notifyRequester ? "Enabled" : "Off"}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Send email updates directly to the staff requester when their Claim, Advance, Petty Cash, or Car Request is Approved, Rejected, Cancelled, or Returned for Amendment.
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={settings.notifyRequester}
            disabled={isUpdatingSettings}
            onClick={() => handleGlobalSettingToggle("notifyRequester")}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none disabled:opacity-50 ${
              settings.notifyRequester ? "bg-sky-600" : "bg-slate-300"
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition ${
                settings.notifyRequester ? "translate-x-5" : "translate-x-0"
              }`}
            />
          </button>
        </div>
      </div>

      {/* Stage Coverage Summary */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-black text-slate-950">Approval Stage Coverage</h2>
            <p className="text-xs text-slate-500">
              Active configured recipients per approval stage. Stages showing <strong>0</strong> will not trigger any emails.
            </p>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700">
            {activeRecipientsCount} Active / {recipients.length} Total Rules
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
          {stageCoverage.map((st) => (
            <div
              key={st.id}
              className="rounded-xl border border-slate-200 bg-slate-50/70 p-3"
            >
              <p className="truncate text-xs font-black text-slate-900">{st.label}</p>
              <div className="mt-2 space-y-1">
                {st.claimCount !== null && (
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-500">Claims</span>
                    <span
                      className={`rounded-md px-1.5 py-0.5 font-bold ${
                        st.claimCount > 0
                          ? "bg-teal-100 text-teal-800"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {st.claimCount}
                    </span>
                  </div>
                )}
                {st.advanceCount !== null && (
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-500">Advances</span>
                    <span
                      className={`rounded-md px-1.5 py-0.5 font-bold ${
                        st.advanceCount > 0
                          ? "bg-indigo-100 text-indigo-800"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {st.advanceCount}
                    </span>
                  </div>
                )}
                {st.pettyCashCount !== null && (
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-500">Petty Cash</span>
                    <span
                      className={`rounded-md px-1.5 py-0.5 font-bold ${
                        st.pettyCashCount > 0
                          ? "bg-amber-200 text-amber-900"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {st.pettyCashCount}
                    </span>
                  </div>
                )}
                {st.carCount !== null && (
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-500">Car Req</span>
                    <span
                      className={`rounded-md px-1.5 py-0.5 font-bold ${
                        st.carCount > 0
                          ? "bg-sky-100 text-sky-800"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {st.carCount}
                    </span>
                  </div>
                )}
                {st.creditCount !== null && (
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-500">Credit Hold</span>
                    <span
                      className={`rounded-md px-1.5 py-0.5 font-bold ${
                        st.creditCount > 0
                          ? "bg-rose-100 text-rose-800"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {st.creditCount}
                    </span>
                  </div>
                )}
                {st.expediteCount !== null && (
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-500">Expedite</span>
                    <span
                      className={`rounded-md px-1.5 py-0.5 font-bold ${
                        st.expediteCount > 0
                          ? "bg-orange-100 text-orange-800"
                          : "bg-amber-100 text-amber-800"
                      }`}
                    >
                      {st.expediteCount}
                    </span>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Tabs Container */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 pt-4">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setActiveTab("RECIPIENTS")}
              className={`inline-flex items-center gap-2 border-b-2 px-4 py-3 text-xs font-black transition ${
                activeTab === "RECIPIENTS"
                  ? "border-slate-950 text-slate-950"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <Users className="h-4 w-4" />
              Configured Recipients
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700">
                {recipients.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab("OUTBOX")
                handlePageChange(1)
              }}
              className={`inline-flex items-center gap-2 border-b-2 px-4 py-3 text-xs font-black transition ${
                activeTab === "OUTBOX"
                  ? "border-slate-950 text-slate-950"
                  : "border-transparent text-slate-500 hover:text-slate-800"
              }`}
            >
              <Mail className="h-4 w-4" />
              Outbox &amp; Delivery Logs
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700">
                {totalCount}
              </span>
            </button>
          </div>
        </div>

        {/* TAB 1: RECIPIENTS */}
        {activeTab === "RECIPIENTS" && (
          <div className="p-5">
            {/* Search & Filters */}
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by recipient name or email..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-teal-500 focus:bg-white focus:outline-none"
                />
              </div>

              <select
                value={recordTypeFilter}
                onChange={(e) => setRecordTypeFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 focus:border-teal-500 focus:bg-white focus:outline-none"
              >
                <option value="ALL">All Record Types</option>
                <option value="CLAIM">Claims &amp; TEV Only</option>
                <option value="ADVANCE">Advances Only</option>
                <option value="PETTY_CASH">Petty Cash Only</option>
                <option value="CAR_REQUEST">Car Requests Only</option>
                <option value="CREDIT_CHECK">Credit Check Rejected Only</option>
                <option value="EXPEDITE">Expedite Delivery Only</option>
              </select>

              <select
                value={stageFilter}
                onChange={(e) => setStageFilter(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-700 focus:border-teal-500 focus:bg-white focus:outline-none"
              >
                <option value="ALL">All Stages</option>
                {BD_NOTIFICATION_STAGES.filter((s) => s.id !== "ALL").map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Table */}
            {filteredRecipients.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 px-6 py-12 text-center">
                <Mail className="mx-auto h-9 w-9 text-slate-400" />
                <h3 className="mt-3 text-sm font-black text-slate-900">
                  {recipients.length === 0
                    ? "No Email Recipients Configured Yet"
                    : "No Matching Recipients Found"}
                </h3>
                <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
                  {recipients.length === 0
                    ? "Under Strict Opt-In mode, zero approval emails will be dispatched until you add specific recipients for each BD approval stage."
                    : "Try adjusting your search keyword, record type, or stage filter."}
                </p>
                {recipients.length === 0 && !migrationPending && (
                  <button
                    type="button"
                    onClick={openAddModal}
                    className="mt-4 inline-flex items-center gap-2 rounded-xl bg-slate-950 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add First Recipient
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      <th className="py-3 pr-4">Recipient</th>
                      <th className="px-3 py-3">Record Type</th>
                      <th className="px-3 py-3">Approval Stage</th>
                      <th className="px-3 py-3">Status</th>
                      <th className="py-3 pl-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredRecipients.map((rec) => {
                      const recBadge = getRecordTypeBadge(rec.recordType)
                      const stageBadge = getStageBadge(rec.stage)
                      return (
                        <tr
                          key={rec.id}
                          className={`transition hover:bg-slate-50/80 ${
                            !rec.isEnabled ? "opacity-60" : ""
                          }`}
                        >
                          <td className="py-3.5 pr-4">
                            <p className="font-bold text-slate-900">{rec.name}</p>
                            <p className="text-xs text-slate-500">{rec.email}</p>
                          </td>
                          <td className="px-3 py-3.5">
                            <span
                              className={`inline-flex rounded-lg border px-2.5 py-1 text-[11px] font-bold ${recBadge.className}`}
                            >
                              {recBadge.label}
                            </span>
                          </td>
                          <td className="px-3 py-3.5">
                            <span
                              className={`inline-flex rounded-lg border px-2.5 py-1 text-[11px] font-bold ${stageBadge.className}`}
                            >
                              {stageBadge.label}
                            </span>
                          </td>
                          <td className="px-3 py-3.5">
                            <button
                              type="button"
                              onClick={() => handleToggleRecipient(rec.id, rec.isEnabled)}
                              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                                rec.isEnabled
                                  ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                              }`}
                            >
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${
                                  rec.isEnabled ? "bg-emerald-500" : "bg-slate-400"
                                }`}
                              />
                              {rec.isEnabled ? "Active" : "Disabled"}
                            </button>
                          </td>
                          <td className="py-3.5 pl-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditModal(rec)}
                                title="Edit recipient"
                                className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteRecipient(rec.id, rec.name)}
                                title="Delete recipient"
                                className="rounded-lg p-1.5 text-slate-500 transition hover:bg-rose-50 hover:text-rose-600"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: OUTBOX LOGS */}
        {activeTab === "OUTBOX" && (
          <div className="p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                <span className="rounded-lg bg-slate-100 px-3 py-1.5 text-slate-700">
                  Total: {totalCount}
                </span>
                <span className="rounded-lg bg-emerald-50 px-3 py-1.5 text-emerald-700">
                  Sent: {sentCount}
                </span>
                <span className="rounded-lg bg-rose-50 px-3 py-1.5 text-rose-700">
                  Failed: {failedCount}
                </span>
              </div>

              <button
                type="button"
                onClick={() => handlePageChange(outboxPage)}
                disabled={isOutboxLoading}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <RotateCw className={`h-3.5 w-3.5 ${isOutboxLoading ? "animate-spin" : ""}`} />
                Refresh
              </button>
            </div>

            {isOutboxLoading ? (
              <div className="flex items-center justify-center py-14 text-slate-500">
                <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                <span className="text-sm font-medium">Loading delivery logs...</span>
              </div>
            ) : outbox.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 px-6 py-12 text-center">
                <Clock className="mx-auto h-9 w-9 text-slate-400" />
                <h3 className="mt-3 text-sm font-black text-slate-900">
                  No Outbox Logs Recorded Yet
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Every BD workflow email and test email sent through this system will appear here with its delivery status.
                </p>
              </div>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        <th className="py-3 pr-3">Reference</th>
                        <th className="px-3 py-3">Routing</th>
                        <th className="px-3 py-3">Recipient &amp; Subject</th>
                        <th className="px-3 py-3">Status</th>
                        <th className="px-3 py-3">Timestamp (MYT)</th>
                        <th className="py-3 pl-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {outbox.map((item) => {
                        const recBadge = getRecordTypeBadge(item.recordType)
                        const stageBadge = getStageBadge(item.stage)
                        return (
                          <tr key={item.id} className="hover:bg-slate-50/80">
                            <td className="py-3 pr-3 font-mono text-xs font-bold text-slate-900">
                              {item.referenceNo || "-"}
                            </td>
                            <td className="px-3 py-3">
                              <div className="flex flex-wrap gap-1">
                                <span
                                  className={`inline-flex rounded-md border px-2 py-0.5 text-[10px] font-bold ${recBadge.className}`}
                                >
                                  {recBadge.label}
                                </span>
                                <span
                                  className={`inline-flex rounded-md border px-2 py-0.5 text-[10px] font-bold ${stageBadge.className}`}
                                >
                                  {stageBadge.label}
                                </span>
                              </div>
                            </td>
                            <td className="max-w-xs px-3 py-3">
                              <p className="truncate text-xs font-bold text-slate-900">
                                {item.to}
                              </p>
                              <p className="truncate text-xs text-slate-500" title={item.subject}>
                                {item.subject}
                              </p>
                              {item.error && (
                                <p className="mt-1 line-clamp-2 text-[11px] text-rose-600">
                                  {item.error}
                                </p>
                              )}
                            </td>
                            <td className="px-3 py-3">
                              <span
                                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                                  item.status === "SENT"
                                    ? "bg-emerald-50 text-emerald-700"
                                    : item.status === "FAILED"
                                      ? "bg-rose-50 text-rose-700"
                                      : "bg-amber-50 text-amber-700"
                                }`}
                              >
                                {item.status}
                              </span>
                              <span className="ml-1.5 text-[10px] text-slate-400">
                                ({item.attempts}x)
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-3 py-3 text-xs text-slate-600">
                              {formatMalaysiaDateTime(item.sentAt || item.createdAt)}
                            </td>
                            <td className="py-3 pl-3 text-right">
                              {item.status === "FAILED" && (
                                <button
                                  type="button"
                                  onClick={() => handleRetryOutbox(item.id)}
                                  disabled={retryingId === item.id}
                                  className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-rose-700 disabled:opacity-50"
                                >
                                  {retryingId === item.id ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    <RotateCw className="h-3 w-3" />
                                  )}
                                  Retry
                                </button>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Pagination */}
                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4 text-xs text-slate-600">
                  <span>
                    Page <strong>{outboxPage}</strong> of <strong>{totalPages}</strong> ({totalCount} records)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handlePageChange(outboxPage - 1)}
                      disabled={outboxPage <= 1 || isOutboxLoading}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 font-bold hover:bg-slate-50 disabled:opacity-40"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      Previous
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePageChange(outboxPage + 1)}
                      disabled={outboxPage >= totalPages || isOutboxLoading}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 font-bold hover:bg-slate-50 disabled:opacity-40"
                    >
                      Next
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* ADD / EDIT RECIPIENT MODAL */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="mb-5 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-black text-slate-950">
                  {editingRecipient ? "Edit Notification Recipient" : "Add Notification Recipient"}
                </h3>
                <p className="text-xs text-slate-500">
                  Assign an email address to receive alerts for specific BD forms and approval stages.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitRecipient} className="space-y-4">
              {/* Quick-pick from existing system users */}
              {systemUsers.length > 0 && (
                <div>
                  <label className="mb-1.5 block text-xs font-bold text-slate-700">
                    Quick-Pick System User (Optional)
                  </label>
                  <select
                    value={selectedUserId}
                    onChange={(e) => handleQuickPickUser(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 focus:border-teal-500 focus:bg-white focus:outline-none"
                  >
                    <option value="">-- Enter name &amp; email manually --</option>
                    {systemUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} ({u.email})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-bold text-slate-700">
                    Recipient Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={formState.name}
                    onChange={(e) => setFormState({ ...formState, name: e.target.value })}
                    placeholder="e.g. Finance Approver"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900 focus:border-teal-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-bold text-slate-700">
                    Email Address *
                  </label>
                  <input
                    type="email"
                    required
                    value={formState.email}
                    onChange={(e) => setFormState({ ...formState, email: e.target.value })}
                    placeholder="name@bubbleso2.com"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900 focus:border-teal-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-bold text-slate-700">
                    Record Type *
                  </label>
                  <select
                    value={formState.recordType}
                    onChange={(e) => handleRecordTypeChange(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-medium text-slate-900 focus:border-teal-500 focus:outline-none"
                  >
                    {BD_NOTIFICATION_RECORD_TYPES.map((rt) => (
                      <option key={rt.id} value={rt.id}>
                        {rt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-bold text-slate-700">
                    Approval Stage *
                  </label>
                  <select
                    value={formState.stage}
                    onChange={(e) => setFormState({ ...formState, stage: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-medium text-slate-900 focus:border-teal-500 focus:outline-none"
                  >
                    {availableStagesForForm.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-bold text-slate-700">
                <input
                  type="checkbox"
                  checked={formState.isEnabled}
                  onChange={(e) => setFormState({ ...formState, isEnabled: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                />
                Enable this recipient immediately
              </label>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex items-center gap-2 rounded-xl bg-slate-950 px-5 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {editingRecipient ? "Save Changes" : "Add Recipient"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* SEND TEST EMAIL MODAL */}
      {isTestModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-black text-slate-950">Send Test Email</h3>
                <p className="text-xs text-slate-500">
                  Verify Resend email delivery for the BD notification system.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsTestModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {testFeedback && (
              <div
                className={`mb-4 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                  testFeedback.success
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-rose-200 bg-rose-50 text-rose-800"
                }`}
              >
                {testFeedback.message}
              </div>
            )}

            <form onSubmit={handleSendTestEmail} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700">
                  Recipient Name
                </label>
                <input
                  type="text"
                  value={testName}
                  onChange={(e) => setTestName(e.target.value)}
                  placeholder="BD Admin"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900 focus:border-teal-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-700">
                  Destination Email *
                </label>
                <input
                  type="email"
                  required
                  value={testEmail}
                  onChange={(e) => setTestEmail(e.target.value)}
                  placeholder="you@bubbleso2.com"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900 focus:border-teal-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setIsTestModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={isSendingTest}
                  className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-5 py-2 text-xs font-bold text-white hover:bg-teal-700 disabled:opacity-50"
                >
                  {isSendingTest ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  Send Test
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
