import "server-only"

import { GetObjectCommand } from "@aws-sdk/client-s3"
import { getSignedUrl } from "@aws-sdk/s3-request-presigner"
import {
  deleteR2Object,
  getR2Client,
  getR2Config,
  putR2Object,
  readR2Object,
} from "@/lib/sales-ordering/r2"

export function sanitizeBdFileName(fileName: string) {
  const extMatch = fileName.match(/(\.[a-zA-Z0-9]{1,8})$/)
  const ext = extMatch ? extMatch[1].toLowerCase() : ".pdf"
  const base = fileName
    .replace(/(\.[a-zA-Z0-9]{1,8})$/, "")
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
  return `${base || "bd-document"}${ext}`
}

export function buildBdObjectKey(
  folder: "filing" | "advances" | "claims" | "quotations",
  scopeId: string,
  fileName: string,
) {
  const safeScope = scopeId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 48) || "general"
  const safeName = sanitizeBdFileName(fileName)
  return `bd-${folder}/${safeScope}/${Date.now()}-${safeName}`
}

export async function uploadBdFileToR2(
  objectKey: string,
  body: Buffer | Uint8Array,
  contentType: string = "application/pdf",
) {
  await putR2Object(objectKey, body, contentType)
  return objectKey
}

export async function readBdFileFromR2(objectKey: string) {
  return readR2Object(objectKey)
}

export async function deleteBdFileFromR2(objectKey: string) {
  return deleteR2Object(objectKey)
}

export async function createBdSignedUrl(
  objectKey: string,
  options: { download?: boolean; fileName?: string; mimeType?: string } = {},
) {
  const { bucket } = getR2Config()
  const safeName = sanitizeBdFileName(options.fileName || "document.pdf")
  const disposition = options.download
    ? `attachment; filename="${safeName}"`
    : `inline; filename="${safeName}"`

  return getSignedUrl(
    getR2Client(),
    new GetObjectCommand({
      Bucket: bucket,
      Key: objectKey,
      ResponseContentType: options.mimeType || "application/pdf",
      ResponseContentDisposition: disposition,
    }),
    { expiresIn: 3600 },
  )
}
