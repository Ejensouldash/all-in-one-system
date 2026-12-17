"use server"

import { revalidatePath } from "next/cache"
import { prisma } from "@/lib/prisma"
import { getAccessInfo, canEditGmpReports } from "@/lib/access"
import { isAllowedGmpStaffNameFromDb } from "@/lib/gmpStaffServer"
import { GMP_REPORT_EDIT_MODELS, isGmpStaffEditKey } from "@/lib/gmp/reportEdit"
import {
  EditError,
  auditValue,
  coerceColumn,
  getFieldMeta,
  isEditableField,
  sameValue,
  toPlain,
} from "@/lib/gmp/reportEditCoerce"
import { PMIR_MACHINE_FIELDS, PMR_MACHINE_FIELDS } from "@/lib/reminders/pm-pmr-map"
import { syncPmcFromPmirRecord, syncPmcFromPmrRecord } from "@/lib/reminders/pm-pmr-sync"

/**
 * Edits made from the GMP Reports pages ("Edit Mode").
 *
 * Unlike updateMaintenanceRecord (GMP Summary), this works on records that were already
 * verified / approved and on FUV records locked by QC, as the GMP team asked: a wrong tick can be
 * corrected in place instead of deleting the whole day's record. The verifier's name and
 * signature are never touched, so the printed report looks exactly as before.
 *
 * Only values change; the shape never does. A field must already exist on the record, keeps its
 * type, and JSON columns (SEF batches, FPIR rows, ...) keep their rows and keys. Every save writes
 * one AuditLog entry with the old and new values.
 */

type Delegate = {
  findUnique: (args: { where: { id: string } }) => Promise<Record<string, unknown> | null>
  update: (args: { where: { id: string }; data: Record<string, unknown> }) => Promise<unknown>
}

function getDelegate(formType: string): Delegate | null {
  const modelKey = GMP_REPORT_EDIT_MODELS[formType]
  if (!modelKey) return null
  const delegate = (prisma as unknown as Record<string, Delegate | undefined>)[modelKey]
  return delegate ?? null
}

async function requireEditAccess() {
  const access = await getAccessInfo()
  if (!access) return { ok: false as const, error: "Sila log masuk terlebih dahulu." }
  if (!canEditGmpReports(access)) {
    return { ok: false as const, error: "Anda tiada kebenaran GMP Report Edit." }
  }
  return { ok: true as const, access }
}

export async function getGmpRecordForEdit(formType: string, id: string) {
  try {
    const guard = await requireEditAccess()
    if (!guard.ok) return { success: false as const, error: guard.error }
    const delegate = getDelegate(formType)
    if (!delegate) return { success: false as const, error: "Borang ini belum boleh diedit dari report." }
    const record = await delegate.findUnique({ where: { id } })
    if (!record) return { success: false as const, error: "Rekod tidak dijumpai." }
    // Dates, signatures, verifier fields and workflow status are never edited here.
    const fieldMeta = getFieldMeta(formType)
    const readOnlyKeys = Object.keys(record).filter((k) => !isEditableField(k, fieldMeta[k]))
    return {
      success: true as const,
      data: toPlain(record) as Record<string, unknown>,
      readOnlyKeys,
      fieldMeta,
    }
  } catch (error: unknown) {
    console.error("getGmpRecordForEdit failed:", error)
    return { success: false as const, error: error instanceof Error ? error.message : "Gagal memuatkan rekod." }
  }
}

export async function updateGmpReportRecord(
  formType: string,
  id: string,
  changes: Record<string, unknown>
) {
  try {
    const guard = await requireEditAccess()
    if (!guard.ok) return { success: false as const, error: guard.error }
    const { access } = guard

    const delegate = getDelegate(formType)
    if (!delegate) return { success: false as const, error: "Borang ini belum boleh diedit dari report." }

    const existingRaw = await delegate.findUnique({ where: { id } })
    if (!existingRaw) return { success: false as const, error: "Rekod tidak dijumpai." }
    const existing = toPlain(existingRaw) as Record<string, unknown>

    const fieldMeta = getFieldMeta(formType)
    const data: Record<string, unknown> = {}
    const diff: { field: string; from: string; to: string }[] = []

    for (const [key, rawValue] of Object.entries(changes || {})) {
      const meta = fieldMeta[key]
      if (!(key in existing) || !isEditableField(key, meta)) {
        return { success: false as const, error: `Medan ${key} tidak boleh diedit dari report.` }
      }
      const before = existing[key]
      let next = coerceColumn(key, meta, before, rawValue)

      if (isGmpStaffEditKey(key)) {
        const trimmed = String(next ?? "").trim()
        const legacy = typeof before === "string" ? before : null
        if (!trimmed) {
          if (legacy && legacy.trim()) {
            return { success: false as const, error: `Nama staf untuk ${key} diperlukan.` }
          }
          next = before
        } else if (!(await isAllowedGmpStaffNameFromDb(trimmed, legacy))) {
          return { success: false as const, error: `Pilihan staf untuk ${key} tidak sah.` }
        } else {
          next = trimmed
        }
      }

      if (sameValue(before, next)) continue
      data[key] = next
      diff.push({ field: key, from: auditValue(before), to: auditValue(next) })
    }

    if (diff.length === 0) return { success: true as const, changed: 0 }

    await delegate.update({ where: { id }, data })

    // Bidirectional PMR/PMIR -> PMC sync with strict false -> true diff check so editing
    // a shared-column record never accidentally auto-completes sibling uncompleted tasks.
    if (formType === "pmr") {
      const newlyTicked = PMR_MACHINE_FIELDS.filter(f => existing[f] === false && data[f] === true)
      if (newlyTicked.length > 0) {
        await syncPmcFromPmrRecord(id, {
          actorUserId: access.userId,
          newlyTickedFields: newlyTicked,
          isEdit: true,
        }).catch((err: unknown) => console.error("PMR edit -> PMC sync failed:", err))
      }
    } else if (formType === "pmir") {
      const newlyTicked = PMIR_MACHINE_FIELDS.filter(f => existing[f] === false && data[f] === true)
      if (newlyTicked.length > 0) {
        await syncPmcFromPmirRecord(id, {
          actorUserId: access.userId,
          newlyTickedFields: newlyTicked,
          isEdit: true,
        }).catch((err: unknown) => console.error("PMIR edit -> PMC sync failed:", err))
      }
    }

    await prisma.auditLog.create({
      data: {
        userId: access.userId,
        userName: access.name || "Unknown",
        action: "GMP_REPORT_EDIT",
        details: JSON.stringify({
          formType,
          recordId: id,
          recordDate: existing.date ?? existing.createdAt ?? null,
          wasVerified: Boolean(existing.verifiedBy || existing.verifiedSignature || existing.isLocked),
          changes: diff,
        }),
      },
    }).catch((err: unknown) => console.error("GMP report edit audit log failed:", err))

    revalidatePath(`/forms/maintenance/reports/${formType}`)
    revalidatePath(`/forms/maintenance/${formType}`)
    revalidatePath("/forms/maintenance/summary")
    revalidatePath("/forms/maintenance/compliance")
    return { success: true as const, changed: diff.length }
  } catch (error: unknown) {
    if (error instanceof EditError) return { success: false as const, error: error.message }
    if (typeof error === "object" && error !== null && (error as { code?: string }).code === "P2002") {
      return { success: false as const, error: "Rekod dengan nilai yang sama sudah wujud (tarikh/line/syif)." }
    }
    console.error("updateGmpReportRecord failed:", error)
    return { success: false as const, error: error instanceof Error ? error.message : "Gagal menyimpan." }
  }
}
