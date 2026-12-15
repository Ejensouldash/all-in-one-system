import "server-only"

import React from "react"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { renderToBuffer, type DocumentProps } from "@react-pdf/renderer"

export async function loadBdLogoDataUrl(): Promise<string | undefined> {
  try {
    const buf = await readFile(path.join(process.cwd(), "public", "assets", "BubblesO2_Logo.png"))
    return `data:image/png;base64,${buf.toString("base64")}`
  } catch {
    return undefined
  }
}

export async function renderBdPdf<P>(component: React.ComponentType<P>, props: P): Promise<Buffer> {
  return renderToBuffer(
    React.createElement(component as React.ComponentType<object>, props as object) as unknown as React.ReactElement<DocumentProps>,
  )
}

export function pdfResponseHeaders(fileName: string, download: boolean): Headers {
  const headers = new Headers()
  headers.set("Content-Type", "application/pdf")
  headers.set("Content-Disposition", `${download ? "attachment" : "inline"}; filename="${fileName.replace(/"/g, "")}"`)
  headers.set("Cache-Control", "private, no-cache, no-store, must-revalidate")
  return headers
}

/** RFC 4180 CSV with a BOM so Excel opens it as UTF-8. */
export function toCsv(rows: (string | number | null | undefined)[][]): string {
  const cell = (v: string | number | null | undefined) => {
    const s = v == null ? "" : String(v)
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return "﻿" + rows.map((r) => r.map(cell).join(",")).join("\r\n")
}

export function csvResponse(csv: string, fileName: string): Response {
  return new Response(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${fileName.replace(/"/g, "")}"`,
      "Cache-Control": "private, no-store",
    },
  })
}
