import { compressImage } from "@/lib/compressImage"

export const ADVANCE_RECEIPT_ACCEPT = "application/pdf,image/jpeg,image/png,image/webp,image/heic,image/heif"

/** The hosting platform refuses larger requests before they reach the app. */
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024

/** Uploads supporting documents / receipts one by one and returns any failures. */
export async function uploadAdvanceReceipts(advanceId: string, files: File[]): Promise<string[]> {
  const failures: string[] = []
  for (const original of files) {
    const file = await compressImage(original)
    if (file.size > MAX_UPLOAD_BYTES) {
      failures.push(`${original.name}: larger than 4 MB`)
      continue
    }
    const body = new FormData()
    body.append("advanceId", advanceId)
    body.append("category", "SUPPORTING_DOC")
    body.append("file", file)
    try {
      const res = await fetch("/api/business-development/advances/receipts/upload", { method: "POST", body })
      if (!res.ok) {
        const data = await res.json().catch(() => null)
        failures.push(`${original.name}: ${data?.error || `upload failed (${res.status})`}`)
      }
    } catch {
      failures.push(`${original.name}: no connection`)
    }
  }
  return failures
}
