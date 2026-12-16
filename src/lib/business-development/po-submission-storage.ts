import "server-only"

import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { assertR2Object, createPdfUploadUrl, deleteR2Object, putR2Object, readR2Object } from "@/lib/sales-ordering/r2"
import {
  PO_CATEGORIES,
  PO_DESTINATIONS,
  buildMirroredPath,
  sharepointDateFolder,
  sharepointMonthFolder,
  type PoDocType,
} from "@/lib/business-development/ops-shared"

// Files submitted through the Guided PO Submission portal are stored in R2 under the same folder path
// they have in SharePoint. When Microsoft Graph credentials are configured, each file is also pushed
// to the real SharePoint folder; until then it stays LOCAL_ONLY and nothing else changes.

export const PO_SUBMISSION_MAX_BYTES = 25 * 1024 * 1024

export type PoFolderInput = {
  docType: PoDocType
  year: number
  month: number
  day: number
  category: string
  destination: string
}

export type ResolvedPoFolder = {
  docType: PoDocType
  year: number
  monthFolder: string
  dateFolder: string
  category: string
  destination: string
  segments: string[]
}

/** Validates the six steps and builds the folder names on the server, never trusting a client path. */
export function resolvePoFolder(input: PoFolderInput): ResolvedPoFolder | { error: string } {
  const { year, month, day } = input
  if (!Number.isInteger(year) || year < 2025 || year > 2100) return { error: "Invalid year." }
  if (!Number.isInteger(month) || month < 1 || month > 12) return { error: "Invalid month." }
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
  if (!Number.isInteger(day) || day < 1 || day > lastDay) return { error: "Invalid date." }
  if (input.docType !== "PO" && input.docType !== "SO") return { error: "Invalid document type." }
  const category = PO_CATEGORIES.find((c) => c.id === input.category)
  if (!category) return { error: "Invalid customer category." }
  const destination = PO_DESTINATIONS.find((d) => d.id === input.destination)
  if (!destination) return { error: "Invalid destination folder." }
  if (!(destination.categories as readonly string[]).includes(category.id)) {
    return { error: `${destination.label} is not available under ${category.label}.` }
  }
  if (!(destination.docTypes as readonly string[]).includes(input.docType)) {
    return { error: `${input.docType === "SO" ? "Sales Orders" : "Purchase Orders"} cannot be filed in ${destination.label}.` }
  }
  const monthFolder = sharepointMonthFolder(year, month)
  const dateFolder = sharepointDateFolder(month, day)
  return {
    docType: input.docType,
    year,
    monthFolder,
    dateFolder,
    category: category.id,
    destination: destination.id,
    segments: buildMirroredPath({ year, monthFolder, dateFolder, category: category.id, destination: destination.id }),
  }
}

export function cleanUploadFileName(name: string): string {
  const cleaned = name.replace(/[\\/:*?"<>|#%]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 150)
  return cleaned || "document.pdf"
}

/** bd-po-submissions/<user>/PURCHASE ORDER/2026/DEC 2026/15 DEC/NORMAL ORDER/PO ILA/<time>-<file> */
export function buildPoSubmissionKey(userId: string, segments: string[], fileName: string): string {
  const safeUser = userId.replace(/[^a-zA-Z0-9-]/g, "").slice(0, 48)
  return ["bd-po-submissions", safeUser, ...segments, `${Date.now()}-${cleanUploadFileName(fileName)}`].join("/")
}

export function isOwnPoSubmissionKey(userId: string, key: string): boolean {
  const safeUser = userId.replace(/[^a-zA-Z0-9-]/g, "").slice(0, 48)
  return key.startsWith(`bd-po-submissions/${safeUser}/`) && !key.includes("..")
}

export async function createPoSubmissionUploadUrl(objectKey: string, mimeType: string) {
  return createPdfUploadUrl(objectKey, mimeType)
}

/** Size of the uploaded object, or null when it never arrived in R2. */
export async function confirmUploadedObject(objectKey: string): Promise<number | null> {
  try {
    const head = await assertR2Object(objectKey)
    return head.ContentLength ?? 0
  } catch {
    return null
  }
}

/** Upload buffer directly from server to R2 (used as CORS-safe fallback when browser PUT fails). */
export async function uploadPoSubmissionBuffer(objectKey: string, body: Buffer | Uint8Array, mimeType: string) {
  await putR2Object(objectKey, body, mimeType)
}

/** Delete an uploaded PO/SO file from R2 (best-effort if already absent). */
export async function deletePoSubmissionObject(objectKey: string) {
  try {
    await deleteR2Object(objectKey)
  } catch (error) {
    console.warn("[BD PO Submission] R2 delete warning:", error)
  }
}

/** Preview next daily running number (1, 2, 3...) for a docType + YYYY-MM-DD date. */
export async function peekNextDailyPoRunningNumber(params: { docType: PoDocType; poDate: string; year: number; monthFolder: string; dateFolder: string }): Promise<number> {
  const [maxByDate, countByDate] = await Promise.all([
    prisma.bdPoSubmission.aggregate({
      where: {
        docType: params.docType,
        OR: [
          { poDate: params.poDate },
          { poDate: null, year: params.year, monthFolder: params.monthFolder, dateFolder: params.dateFolder },
        ],
      },
      _max: { runningNumber: true },
    }),
    prisma.bdPoSubmission.count({
      where: {
        docType: params.docType,
        OR: [
          { poDate: params.poDate },
          { poDate: null, year: params.year, monthFolder: params.monthFolder, dateFolder: params.dateFolder },
        ],
      },
    }),
  ])
  return Math.max(maxByDate._max.runningNumber ?? 0, countByDate) + 1
}

/**
 * Atomically allocates the next daily running number inside a Prisma transaction using a Postgres
 * advisory transaction lock so concurrent uploads on the same day never collide on 0001.
 */
export async function allocateDailyPoRunningNumber(
  tx: Prisma.TransactionClient,
  params: { docType: PoDocType; poDate: string; year: number; monthFolder: string; dateFolder: string },
): Promise<number> {
  const lockKey = `bd_po_seq:${params.docType}:${params.poDate}`
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`
  const [maxByDate, countByDate] = await Promise.all([
    tx.bdPoSubmission.aggregate({
      where: {
        docType: params.docType,
        OR: [
          { poDate: params.poDate },
          { poDate: null, year: params.year, monthFolder: params.monthFolder, dateFolder: params.dateFolder },
        ],
      },
      _max: { runningNumber: true },
    }),
    tx.bdPoSubmission.count({
      where: {
        docType: params.docType,
        OR: [
          { poDate: params.poDate },
          { poDate: null, year: params.year, monthFolder: params.monthFolder, dateFolder: params.dateFolder },
        ],
      },
    }),
  ])
  return Math.max(maxByDate._max.runningNumber ?? 0, countByDate) + 1
}

// ---------------------------------------------------------------------------------------------
// SharePoint sync (Microsoft Graph). Active only when every variable below is set.
//   SHAREPOINT_TENANT_ID, SHAREPOINT_CLIENT_ID, SHAREPOINT_CLIENT_SECRET, SHAREPOINT_DRIVE_ID
// The app registration needs the Sites.Selected (write) application permission on the NORMAL ORDER site.
// ---------------------------------------------------------------------------------------------

export interface SharePointSync {
  upload(segments: string[], fileName: string, body: Buffer, mimeType: string): Promise<{ itemId: string }>
  rename(itemId: string, newFileName: string): Promise<void>
  remove(itemId: string): Promise<void>
}

function graphConfig() {
  const tenantId = process.env.SHAREPOINT_TENANT_ID
  const clientId = process.env.SHAREPOINT_CLIENT_ID
  const clientSecret = process.env.SHAREPOINT_CLIENT_SECRET
  const driveId = process.env.SHAREPOINT_DRIVE_ID
  if (!tenantId || !clientId || !clientSecret || !driveId) return null
  return { tenantId, clientId, clientSecret, driveId }
}

async function fetchGraphToken(cfg: { tenantId: string; clientId: string; clientSecret: string }): Promise<string> {
  const tokenRes = await fetch(`https://login.microsoftonline.com/${cfg.tenantId}/oauth2/v2.0/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      scope: "https://graph.microsoft.com/.default",
      grant_type: "client_credentials",
    }),
  })
  if (!tokenRes.ok) throw new Error(`Graph token request failed (${tokenRes.status})`)
  const { access_token: token } = (await tokenRes.json()) as { access_token: string }
  return token
}

export function getSharePointSync(): SharePointSync | null {
  const cfg = graphConfig()
  if (!cfg) return null
  return {
    async upload(segments, fileName, body, mimeType) {
      const token = await fetchGraphToken(cfg)
      const itemPath = [...segments, cleanUploadFileName(fileName)].map(encodeURIComponent).join("/")
      const base = `https://graph.microsoft.com/v1.0/drives/${cfg.driveId}/root:/${itemPath}`
      // Simple upload handles up to 250 MB on Graph; never overwrite a file already in SharePoint.
      const res = await fetch(`${base}:/content?@microsoft.graph.conflictBehavior=rename`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": mimeType },
        body: new Uint8Array(body),
      })
      if (!res.ok) throw new Error(`SharePoint upload failed (${res.status}): ${(await res.text()).slice(0, 300)}`)
      const item = (await res.json()) as { id: string }
      return { itemId: item.id }
    },
    async rename(itemId, newFileName) {
      const token = await fetchGraphToken(cfg)
      const res = await fetch(`https://graph.microsoft.com/v1.0/drives/${cfg.driveId}/items/${encodeURIComponent(itemId)}`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ name: cleanUploadFileName(newFileName) }),
      })
      if (!res.ok) throw new Error(`SharePoint rename failed (${res.status}): ${(await res.text()).slice(0, 300)}`)
    },
    async remove(itemId) {
      const token = await fetchGraphToken(cfg)
      const res = await fetch(`https://graph.microsoft.com/v1.0/drives/${cfg.driveId}/items/${encodeURIComponent(itemId)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!res.ok && res.status !== 404) {
        throw new Error(`SharePoint delete failed (${res.status}): ${(await res.text()).slice(0, 300)}`)
      }
    },
  }
}

export async function renameSubmissionInSharePoint(itemId: string | null | undefined, newFileName: string): Promise<{ ok: boolean; error?: string }> {
  if (!itemId) return { ok: true }
  const sync = getSharePointSync()
  if (!sync) return { ok: true }
  try {
    await sync.rename(itemId, newFileName)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "SharePoint rename failed." }
  }
}

export async function deleteSubmissionFromSharePoint(itemId: string | null | undefined): Promise<{ ok: boolean; error?: string }> {
  if (!itemId) return { ok: true }
  const sync = getSharePointSync()
  if (!sync) return { ok: true }
  try {
    await sync.remove(itemId)
    return { ok: true }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "SharePoint delete failed." }
  }
}

export async function syncSubmissionToSharePoint(params: {
  objectKey: string
  segments: string[]
  fileName: string
  mimeType: string
}): Promise<{ status: "LOCAL_ONLY" | "SYNCED" | "FAILED"; itemId?: string; error?: string }> {
  const sync = getSharePointSync()
  if (!sync) return { status: "LOCAL_ONLY" }
  try {
    const body = await readR2Object(params.objectKey)
    const { itemId } = await sync.upload(params.segments, params.fileName, body, params.mimeType)
    return { status: "SYNCED", itemId }
  } catch (error) {
    return { status: "FAILED", error: error instanceof Error ? error.message : "SharePoint sync failed." }
  }
}
