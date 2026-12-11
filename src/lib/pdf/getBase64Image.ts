/**
 * Loads an image from a data URI, public asset path, or authenticated same-origin
 * API route (with session cookies) and resolves a base64 Data URL for jsPDF.
 */
export async function getBase64Image(url?: string | null): Promise<string | null> {
  if (!url) return null
  const trimmed = url.trim()
  if (!trimmed) return null

  if (trimmed.startsWith("data:image/")) {
    return trimmed
  }

  try {
    const response = await fetch(trimmed, { credentials: "same-origin" })
    if (!response.ok) return null
    const blob = await response.blob()
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader()
      reader.onloadend = () => resolve(typeof reader.result === "string" ? reader.result : null)
      reader.onerror = () => resolve(null)
      reader.readAsDataURL(blob)
    })
  } catch (e) {
    console.warn("Could not load image for PDF generation:", e)
    return null
  }
}
