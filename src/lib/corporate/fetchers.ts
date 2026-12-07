import "server-only"

import * as cheerio from "cheerio"
import type { CorporateSourceRoleValue } from "./types"

const FETCH_TIMEOUT_MS = 20_000
const MAX_MEDIA_BYTES = 8 * 1024 * 1024 // 8 MB cap for org chart images/PDFs
const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"

export interface FetchedMediaAsset {
  url: string
  mimeType: string
  base64Data: string
}

export interface FetchedSourceResult {
  url: string
  httpStatus: number | null
  ok: boolean
  blocked: boolean
  blockReason?: string
  cleanedText: string
  mediaAssets: FetchedMediaAsset[]
  warnings: string[]
}

export function validateExternalHttpUrl(rawUrl: string): URL {
  let parsed: URL
  try {
    parsed = new URL(rawUrl.trim())
  } catch {
    throw new Error(`Invalid URL: ${rawUrl}`)
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only http:// and https:// URLs are allowed.")
  }

  const host = parsed.hostname.toLowerCase()
  if (
    host === "localhost" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  ) {
    throw new Error("Internal or loopback addresses are not permitted.")
  }

  return parsed
}

function detectWafOrChallenge(status: number, html: string): string | null {
  const lower = html.toLowerCase()
  if (status === 403) {
    return "Website returned HTTP 403 (access restricted or WAF blocked)."
  }
  if (status === 429) {
    return "Website returned HTTP 429 (rate limited)."
  }
  if (
    lower.includes("cf-browser-verification") ||
    lower.includes("attention required! | cloudflare") ||
    lower.includes("just a moment...") ||
    lower.includes("checking your browser before accessing")
  ) {
    return "Website is protected by an anti-bot/Cloudflare challenge."
  }
  if (
    (lower.includes("g-recaptcha") || lower.includes("hcaptcha") || lower.includes("cf-turnstile")) &&
    html.length < 15_000
  ) {
    return "Website requires a CAPTCHA verification."
  }
  return null
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = FETCH_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "User-Agent": BROWSER_USER_AGENT,
        Accept:
          "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,application/pdf,*/*;q=0.8",
        "Accept-Language": "en-MY,ms-MY;q=0.9,en;q=0.8",
        "Cache-Control": "no-cache",
        ...(init.headers ?? {}),
      },
    })
  } finally {
    clearTimeout(timer)
  }
}

export function extractStructuredTextFromHtml(html: string, baseUrl: string): {
  text: string
  candidateMediaUrls: string[]
} {
  const $ = cheerio.load(html)

  // Remove non-content elements
  $(
    "script, style, noscript, iframe, svg, canvas, video, audio, form.search, .cookie-banner, #cookie-notice"
  ).remove()
  $("nav, footer, .site-footer, #footer, .breadcrumb, .breadcrumbs").remove()

  // Preserve mailto/tel links explicitly so obfuscated icons still show the email/phone
  $("a[href^='mailto:']").each((_, el) => {
    const href = $(el).attr("href") || ""
    const email = href.replace(/^mailto:/i, "").split("?")[0].trim()
    if (email && !$(el).text().includes(email)) {
      $(el).append(` (${email})`)
    }
  })
  $("a[href^='tel:']").each((_, el) => {
    const href = $(el).attr("href") || ""
    const tel = href.replace(/^tel:/i, "").trim()
    if (tel && !$(el).text().includes(tel)) {
      $(el).append(` (${tel})`)
    }
  })

  // Prefer main content container if present and substantial
  const mainCandidates = [
    "main",
    "article",
    "#content",
    "#main-content",
    ".entry-content",
    ".item-page",
    ".com-content-article",
    ".sp-main-body",
    "#sp-component",
    ".elementor",
    "body",
  ]
  let $root: ReturnType<typeof $> = $("body")
  for (const selector of mainCandidates) {
    const found = $(selector).first()
    if (found.length && found.text().trim().length > 200) {
      $root = found
      break
    }
  }

  // Collect candidate org-chart images or linked PDFs
  const mediaUrls = new Set<string>()
  $root.find("img[src]").each((_, el) => {
    const src = $(el).attr("src") || $(el).attr("data-src") || ""
    const alt = ($(el).attr("alt") || "").toLowerCase()
    const combined = `${src.toLowerCase()} ${alt}`
    if (!src || src.startsWith("data:")) return
    if (
      /carta|organi|chart|struktur|pengurusan|management|direktori|leadership|board/.test(
        combined
      )
    ) {
      try {
        mediaUrls.add(new URL(src, baseUrl).toString())
      } catch {
        // Ignore malformed relative URLs
      }
    }
  })

  $root.find("a[href]").each((_, el) => {
    const href = $(el).attr("href") || ""
    const linkText = $(el).text().toLowerCase()
    if (!href) return
    if (
      /\.pdf($|\?)/i.test(href) &&
      /carta|organi|chart|pengurusan|management|direktori|directory|struktur/.test(
        `${href.toLowerCase()} ${linkText}`
      )
    ) {
      try {
        mediaUrls.add(new URL(href, baseUrl).toString())
      } catch {
        // Ignore malformed URLs
      }
    }
  })

  // Render tables cleanly as pipe-delimited rows for much higher AI extraction fidelity
  const lines: string[] = []
  $root.find("table").each((_, table) => {
    const tableLines: string[] = []
    $(table)
      .find("tr")
      .each((__, tr) => {
        const cells: string[] = []
        $(tr)
          .find("th, td")
          .each((___, cell) => {
            const cellText = $(cell).text().replace(/\s+/g, " ").trim()
            if (cellText) cells.push(cellText)
          })
        if (cells.length > 0) {
          tableLines.push(cells.join(" | "))
        }
      })
    if (tableLines.length > 0) {
      lines.push("--- TABLE ---")
      lines.push(...tableLines)
      lines.push("--- END TABLE ---")
    }
    $(table).remove()
  })

  // Extract remaining structured block text (cards, headings, list items, paragraphs)
  const blockText = $root
    .find("h1, h2, h3, h4, h5, h6, p, li, dt, dd, .card, .team-member, .staff-item, div")
    .map((_, el) => {
      // Only take leaf-ish blocks to avoid duplicating nested containers
      if ($(el).children("div, section, article, ul, ol").length > 0) return ""
      return $(el).text().replace(/\s+/g, " ").trim()
    })
    .get()
    .filter((t) => t.length > 1)

  // Deduplicate adjacent identical strings
  const dedupedBlocks: string[] = []
  for (const line of blockText) {
    if (dedupedBlocks[dedupedBlocks.length - 1] !== line) {
      dedupedBlocks.push(line)
    }
  }

  const combinedText = [...dedupedBlocks, ...lines].join("\n").trim()
  const fallbackText =
    combinedText.length > 120
      ? combinedText
      : $root.text().replace(/\s+/g, " ").trim()

  return {
    text: fallbackText,
    candidateMediaUrls: Array.from(mediaUrls).slice(0, 3),
  }
}

async function fetchMediaAsset(url: string): Promise<FetchedMediaAsset | null> {
  try {
    validateExternalHttpUrl(url)
    const res = await fetchWithTimeout(url, {}, 15_000)
    if (!res.ok) return null
    const contentType = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase()
    const allowed = [
      "application/pdf",
      "image/png",
      "image/jpeg",
      "image/jpg",
      "image/webp",
    ]
    if (!allowed.includes(contentType)) return null

    const arrayBuffer = await res.arrayBuffer()
    if (arrayBuffer.byteLength === 0 || arrayBuffer.byteLength > MAX_MEDIA_BYTES) {
      return null
    }

    return {
      url,
      mimeType: contentType === "image/jpg" ? "image/jpeg" : contentType,
      base64Data: Buffer.from(arrayBuffer).toString("base64"),
    }
  } catch {
    return null
  }
}

/**
 * Specialized polite ASP.NET WebForms handler for MARA's direktoritelefon.aspx.
 * Reads initial HTML + ViewState hidden inputs and queries top-management/HQ
 * division options when dropdown filters are present.
 */
async function fetchAspNetDirectoryPages(
  url: string,
  initialHtml: string,
  warnings: string[]
): Promise<string[]> {
  const extraChunks: string[] = []
  const $ = cheerio.load(initialHtml)

  const viewState = $("input[name='__VIEWSTATE']").val()
  const eventValidation = $("input[name='__EVENTVALIDATION']").val()
  const viewStateGenerator = $("input[name='__VIEWSTATEGENERATOR']").val()

  if (typeof viewState !== "string" || !viewState) {
    return extraChunks
  }

  // Locate a division/bahagian dropdown if present
  const $select = $("select")
    .filter((_, el) => {
      const name = ($(el).attr("name") || $(el).attr("id") || "").toLowerCase()
      return (
        name.includes("bahagian") ||
        name.includes("pusat") ||
        name.includes("jabatan") ||
        name.includes("ddl") ||
        name.includes("dept")
      )
    })
    .first()

  const selectName = $select.attr("name")
  if (!selectName) return extraChunks

  // Prioritize executive/HQ divisions (capped at 4 polite requests)
  const targetOptions: Array<{ value: string; label: string }> = []
  $select.find("option").each((_, opt) => {
    const value = ($(opt).attr("value") || "").trim()
    const label = $(opt).text().replace(/\s+/g, " ").trim()
    if (!value || value === "0" || /^--|^sila|^pilih/i.test(label)) return
    if (
      /ketua pengarah|pengerusi|timbalan|pengurusan|pejabat|korporat|ibu pejabat|strategik|kewangan|khidmat/i.test(
        label
      )
    ) {
      targetOptions.push({ value, label })
    }
  })

  const toQuery = targetOptions.slice(0, 4)
  if (toQuery.length === 0) return extraChunks

  const submitButton = $("input[type='submit'], button[type='submit']").first()
  const submitName = submitButton.attr("name")
  const submitValue = submitButton.attr("value") || "Cari"

  for (const option of toQuery) {
    try {
      const form = new URLSearchParams()
      form.set("__VIEWSTATE", viewState)
      if (typeof viewStateGenerator === "string" && viewStateGenerator) {
        form.set("__VIEWSTATEGENERATOR", viewStateGenerator)
      }
      if (typeof eventValidation === "string" && eventValidation) {
        form.set("__EVENTVALIDATION", eventValidation)
      }
      form.set("__EVENTTARGET", selectName)
      form.set("__EVENTARGUMENT", "")
      form.set(selectName, option.value)
      if (submitName) {
        form.set(submitName, submitValue)
      }

      const res = await fetchWithTimeout(
        url,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            Referer: url,
          },
          body: form.toString(),
        },
        15_000
      )

      if (res.ok) {
        const postHtml = await res.text()
        const { text } = extractStructuredTextFromHtml(postHtml, url)
        if (text.length > 100) {
          extraChunks.push(`=== DIVISION: ${option.label} ===\n${text}`)
        }
      }
      // Polite delay between postbacks
      await new Promise((resolve) => setTimeout(resolve, 600))
    } catch {
      warnings.push(`Could not query ASP.NET division "${option.label}" on ${url}.`)
    }
  }

  return extraChunks
}

export async function fetchCorporateSourceUrl(
  rawUrl: string,
  role: CorporateSourceRoleValue,
  adapterKey?: string | null
): Promise<FetchedSourceResult> {
  const warnings: string[] = []
  let parsedUrl: URL
  try {
    parsedUrl = validateExternalHttpUrl(rawUrl)
  } catch (err) {
    return {
      url: rawUrl,
      httpStatus: null,
      ok: false,
      blocked: false,
      blockReason: err instanceof Error ? err.message : "Invalid URL",
      cleanedText: "",
      mediaAssets: [],
      warnings: [err instanceof Error ? err.message : "Invalid URL"],
    }
  }

  try {
    const res = await fetchWithTimeout(parsedUrl.toString())
    const contentType = (res.headers.get("content-type") || "").toLowerCase()

    // Direct PDF or image URL
    if (
      res.ok &&
      (contentType.includes("application/pdf") || contentType.startsWith("image/"))
    ) {
      const arrayBuffer = await res.arrayBuffer()
      if (arrayBuffer.byteLength > MAX_MEDIA_BYTES) {
        return {
          url: rawUrl,
          httpStatus: res.status,
          ok: false,
          blocked: false,
          cleanedText: "",
          mediaAssets: [],
          warnings: ["Document exceeded the 8 MB download limit."],
        }
      }
      const mimeType = contentType.split(";")[0].trim()
      return {
        url: rawUrl,
        httpStatus: res.status,
        ok: true,
        blocked: false,
        cleanedText: "",
        mediaAssets: [
          {
            url: rawUrl,
            mimeType: mimeType === "image/jpg" ? "image/jpeg" : mimeType,
            base64Data: Buffer.from(arrayBuffer).toString("base64"),
          },
        ],
        warnings,
      }
    }

    const html = await res.text()
    const blockReason = detectWafOrChallenge(res.status, html)
    if (blockReason) {
      return {
        url: rawUrl,
        httpStatus: res.status,
        ok: false,
        blocked: true,
        blockReason,
        cleanedText: "",
        mediaAssets: [],
        warnings: [blockReason],
      }
    }

    if (!res.ok) {
      return {
        url: rawUrl,
        httpStatus: res.status,
        ok: false,
        blocked: false,
        cleanedText: "",
        mediaAssets: [],
        warnings: [`HTTP ${res.status} returned when fetching ${rawUrl}.`],
      }
    }

    const { text, candidateMediaUrls } = extractStructuredTextFromHtml(
      html,
      parsedUrl.toString()
    )

    const textParts = [text]

    // ASP.NET WebForms directory enrichment (e.g., MARA direktoritelefon.aspx)
    if (
      adapterKey === "mara_aspx" ||
      parsedUrl.pathname.toLowerCase().endsWith(".aspx")
    ) {
      const extraAspNetText = await fetchAspNetDirectoryPages(
        parsedUrl.toString(),
        html,
        warnings
      )
      textParts.push(...extraAspNetText)
    }

    // Fetch org-chart images/PDFs when this is an ORG_CHART page or when HTML text is sparse
    const mediaAssets: FetchedMediaAsset[] = []
    if (
      candidateMediaUrls.length > 0 &&
      (role === "ORG_CHART" || text.length < 1500)
    ) {
      for (const mediaUrl of candidateMediaUrls.slice(0, 2)) {
        const asset = await fetchMediaAsset(mediaUrl)
        if (asset) mediaAssets.push(asset)
      }
    }

    return {
      url: rawUrl,
      httpStatus: res.status,
      ok: true,
      blocked: false,
      cleanedText: textParts.filter(Boolean).join("\n\n"),
      mediaAssets,
      warnings,
    }
  } catch (err) {
    const message =
      err instanceof Error
        ? err.name === "AbortError"
          ? `Request timed out after ${FETCH_TIMEOUT_MS / 1000}s for ${rawUrl}.`
          : err.message
        : "Network fetch error"
    return {
      url: rawUrl,
      httpStatus: null,
      ok: false,
      blocked: false,
      cleanedText: "",
      mediaAssets: [],
      warnings: [message],
    }
  }
}
