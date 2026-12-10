import { compressImage } from "@/lib/compressImage"

export type ReceiptFile = { file: File; isTng: boolean }

export const RECEIPT_ACCEPT = "application/pdf,image/jpeg,image/png,image/webp,image/heic,image/heif"

/** The hosting platform refuses larger requests before they reach the app. */
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024

/** Uploads one by one and returns a line for every receipt that did not go through. */
export async function uploadReceipts(claimId: string, receipts: ReceiptFile[]): Promise<string[]> {
  const failures: string[] = []
  for (const { file: original, isTng } of receipts) {
    const file = await compressImage(original)
    if (file.size > MAX_UPLOAD_BYTES) {
      failures.push(`${original.name}: larger than 4 MB`)
      continue
    }
    const body = new FormData()
    body.append("claimId", claimId)
    body.append("category", isTng ? "TNG_STATEMENT" : "RECEIPT")
    body.append("isTngStatement", String(isTng))
    body.append("file", file)
    try {
      const res = await fetch("/api/business-development/claims/receipts/upload", { method: "POST", body })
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
