import "server-only"

import { createHash } from "crypto"
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  HeadObjectCommand,
} from "@aws-sdk/client-s3"
import { getR2Client, getR2Config } from "@/lib/sales-ordering/r2"

const VALID_VERSION_REGEX = /^[a-zA-Z0-9_-]{1,64}$/

export function getSignatureObjectKey(userId: string): string {
  return `signatures/${userId}.png`
}

export function getVersionedSignatureObjectKey(userId: string, version: string): string {
  return `signatures/${userId}/${version}.png`
}

export function isValidSignatureVersion(version?: string | null): version is string {
  return Boolean(version && VALID_VERSION_REGEX.test(version))
}

/**
 * Uploads a base64 encoded PNG signature to an immutable versioned R2 key
 * so previously signed GMP records never mutate when users update profiles later.
 */
export async function uploadSignatureToR2(userId: string, base64DataUrl: string): Promise<string> {
  const { bucket } = getR2Config()
  const client = getR2Client()

  // Strip metadata prefix if present (e.g. data:image/png;base64,...)
  const base64Data = base64DataUrl.replace(/^data:image\/\w+;base64,/, "")
  const buffer = Buffer.from(base64Data, "base64")
  const version = createHash("sha256").update(buffer).digest("hex").slice(0, 16)
  const objectKey = getVersionedSignatureObjectKey(userId, version)

  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: objectKey,
      Body: buffer,
      ContentType: "image/png",
    })
  )

  return `/api/users/${userId}/signature?v=${version}`
}

/**
 * Retrieves the signature image buffer from Cloudflare R2 (versioned key when `version`
 * is provided, or legacy unversioned object key otherwise).
 */
export async function getSignatureBufferFromR2(
  userId: string,
  version?: string | null
): Promise<Buffer | null> {
  const { bucket } = getR2Config()
  const client = getR2Client()
  const objectKey = version
    ? getVersionedSignatureObjectKey(userId, version)
    : getSignatureObjectKey(userId)

  try {
    const response = await client.send(
      new GetObjectCommand({
        Bucket: bucket,
        Key: objectKey,
      })
    )

    if (!response.Body) return null
    return Buffer.from(await response.Body.transformToByteArray())
  } catch (error: any) {
    if (error.name === "NotFound" || error.$metadata?.httpStatusCode === 404) {
      return null
    }
    throw error
  }
}

/**
 * Checks if a user's signature exists in Cloudflare R2.
 */
export async function hasSignatureInR2(userId: string): Promise<boolean> {
  const { bucket } = getR2Config()
  const client = getR2Client()
  const objectKey = getSignatureObjectKey(userId)

  try {
    await client.send(
      new HeadObjectCommand({
        Bucket: bucket,
        Key: objectKey,
      })
    )
    return true
  } catch (error: any) {
    return false
  }
}

/**
 * Deletes a user's signature from Cloudflare R2.
 */
export async function deleteSignatureFromR2(userId: string): Promise<void> {
  const { bucket } = getR2Config()
  const client = getR2Client()
  const objectKey = getSignatureObjectKey(userId)

  try {
    await client.send(
      new DeleteObjectCommand({
        Bucket: bucket,
        Key: objectKey,
      })
    )
  } catch (error: any) {
    console.error("Error deleting signature from R2:", error)
  }
}
