import "server-only"

import { assertR2Object, createPdfUploadUrl, readR2Object } from "@/lib/sales-ordering/r2"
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

// ---------------------------------------------------------------------------------------------
// SharePoint sync (Microsoft Graph). Active only when every variable below is set.
//   SHAREPOINT_TENANT_ID, SHAREPOINT_CLIENT_ID, SHAREPOINT_CLIENT_SECRET, SHAREPOINT_DRIVE_ID
// The app registration needs the Sites.Selected (write) application permission on the NORMAL ORDER site.
// ---------------------------------------------------------------------------------------------

export interface SharePointSync {
  upload(segments: string[], fileName: string, body: Buffer, mimeType: string): Promise<{ itemId: string }>
}

function graphConfig() {
  const tenantId = process.env.SHAREPOINT_TENANT_ID
  const clientId = process.env.SHAREPOINT_CLIENT_ID
  const clientSecret = process.env.SHAREPOINT_CLIENT_SECRET
  const driveId = process.env.SHAREPOINT_DRIVE_ID
  if (!tenantId || !clientId || !clientSecret || !driveId) return null
  return { tenantId, clientId, clientSecret, driveId }
}

export function getSharePointSync(): SharePointSync | null {
  const cfg = graphConfig()
  if (!cfg) return null
  return {
    async upload(segments, fileName, body, mimeType) {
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
