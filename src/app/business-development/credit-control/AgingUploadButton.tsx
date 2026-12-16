"use client"

import { useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Loader2, Upload, X } from "lucide-react"
import { isExpiredRedTab, listAgingTabs, parseAgingSheet, pickGreenTab, type AgingTab, type DebtorParseResult } from "@/lib/business-development/debtor-aging-parse"
import { EXCEL_AGING_BUCKETS, formatDay, formatRM, sumTotals, type DebtorTotals } from "@/lib/business-development/debtor-aging-shared"
import {
  appendDebtorRows,
  cancelDebtorImport,
  commitDebtorImport,
  getDebtorImportBaseline,
  startDebtorImport,
} from "@/app/actions/bd-debtor-aging"

const CHUNK = 1000

type Preview = {
  tab: AgingTab
  parsed: DebtorParseResult
  totals: DebtorTotals
  existing: { fileName: string; importedByName: string; committedAt: string | null } | null
  previous: { statementDate: string; balance: number; newCustomers: number; changed: number; removed: number } | null
}

const TAB_TONE: Record<AgingTab["color"], string> = {
  GREEN: "border-emerald-300 bg-emerald-50 text-emerald-800",
  RED: "border-rose-200 bg-rose-50 text-rose-700",
  OTHER: "border-slate-200 bg-slate-50 text-slate-600",
  NONE: "border-slate-200 bg-slate-50 text-slate-600",
}

export function AgingUploadButton({ latestDate }: { latestDate: string | null }) {
  const router = useRouter()
  const input = useRef<HTMLInputElement>(null)
  const fileRef = useRef<{ name: string; buffer: ArrayBuffer } | null>(null)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tabs, setTabs] = useState<AgingTab[]>([])
  const [selected, setSelected] = useState<string>("")
  const [preview, setPreview] = useState<Preview | null>(null)
  const [done, setDone] = useState<{ rows: number; balance: number; date: string } | null>(null)
  const [fileName, setFileName] = useState<string | null>(null)

  const reset = () => {
    fileRef.current = null
    setFileName(null)
    setTabs([])
    setSelected("")
    setPreview(null)
    setError(null)
    setBusy(null)
    setDone(null)
    if (input.current) input.current.value = ""
  }

  const close = () => {
    if (busy) return
    setOpen(false)
    reset()
  }

  const buildPreview = async (tabName: string, allTabs: AgingTab[]) => {
    const file = fileRef.current
    const tab = allTabs.find((t) => t.name === tabName)
    if (!file || !tab) return
    setError(null)
    setPreview(null)
    if (!tab.statementDate) {
      setError(`Tab "${tab.name}" is not named as a date (e.g. 10.12.2026), so its week is unknown.`)
      return
    }
    if (isExpiredRedTab(tab)) {
      setError(`Tab "${tab.name}" is marked RED (expired previous week) and cannot be imported. Please colour the latest week tab GREEN in Excel.`)
      return
    }
    setBusy(`Reading tab ${tab.name}…`)
    try {
      const XLSX = await import("xlsx")
      const wb = XLSX.read(file.buffer, { type: "array", cellDates: true, sheets: [tab.name] })
      const ws = wb.Sheets[tab.name]
      if (!ws) throw new Error(`Tab "${tab.name}" could not be read.`)
      const parsed = parseAgingSheet(XLSX, ws)
      if (parsed.rows.length === 0) throw new Error(parsed.warnings[0] || "No customer rows found in this tab.")
      setBusy("Comparing with last week…")
      const base = await getDebtorImportBaseline({ statementDate: tab.statementDate })
      if (!base.success) throw new Error(base.error)
      let previous: Preview["previous"] = null
      if (base.previous) {
        const prevMap = new Map(base.previous.balances)
        let newCustomers = 0
        let changed = 0
        for (const r of parsed.rows) {
          const p = prevMap.get(r.customerCode)
          if (p === undefined) newCustomers++
          else if (Math.abs(p - r.balance) > 0.005) changed++
        }
        const codes = new Set(parsed.rows.map((r) => r.customerCode))
        const removed = base.previous.balances.filter(([c]) => !codes.has(c)).length
        previous = {
          statementDate: base.previous.statementDate,
          balance: base.previous.totals?.balance ?? base.previous.balances.reduce((s, [, b]) => s + b, 0),
          newCustomers,
          changed,
          removed,
        }
      }
      setPreview({ tab, parsed, totals: sumTotals(parsed.rows), existing: base.existing, previous })
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read the Excel file.")
    } finally {
      setBusy(null)
    }
  }

  const onFile = async (file: File) => {
    reset()
    setOpen(true)
    if (!/\.xlsx$/i.test(file.name)) {
      setError("Please choose the .xlsx Debtors Aging workbook.")
      return
    }
    setBusy("Opening the workbook…")
    try {
      const XLSX = await import("xlsx")
      const buffer = await file.arrayBuffer()
      fileRef.current = { name: file.name, buffer }
      setFileName(file.name)
      const found = listAgingTabs(XLSX, buffer).filter((t) => !t.hidden)
      if (found.length === 0) throw new Error("No tabs found in this workbook.")
      setTabs(found)
      const green = pickGreenTab(found)
      const greens = found.filter((t) => t.color === "GREEN")
      if (!green) {
        setBusy(null)
        setError(
          greens.length > 1
            ? `${greens.length} green tabs found (${greens.map((g) => g.name).join(", ")}). Keep only the latest week green, or select one green tab below.`
            : "No green tab found in this workbook. Red tabs are expired and skipped — colour the latest week's tab GREEN in Excel before uploading.",
        )
        return
      }
      setSelected(green.name)
      await buildPreview(green.name, found)
    } catch (e) {
      setBusy(null)
      setError(e instanceof Error ? e.message : "Could not open the Excel file.")
    }
  }

  const commit = async () => {
    const file = fileRef.current
    if (!file || !preview?.tab.statementDate) return
    if (preview.existing && !window.confirm(`Week ${formatDay(preview.tab.statementDate)} was already uploaded (${preview.existing.fileName}). Replace it?`)) return
    setError(null)
    let snapshotId: string | null = null
    const rows = preview.parsed.rows
    try {
      setBusy("Starting import…")
      const started = await startDebtorImport({ fileName: file.name, sheetName: preview.tab.name, statementDate: preview.tab.statementDate })
      if (!started.success) throw new Error(started.error)
      snapshotId = started.snapshotId
      for (let i = 0; i < rows.length; i += CHUNK) {
        setBusy(`Saving customers ${(i + 1).toLocaleString("en-MY")}–${Math.min(i + CHUNK, rows.length).toLocaleString("en-MY")} of ${rows.length.toLocaleString("en-MY")}…`)
        const res = await appendDebtorRows({ snapshotId, rows: rows.slice(i, i + CHUNK) })
        if (!res.success) throw new Error(res.error)
      }
      setBusy("Finalising…")
      const res = await commitDebtorImport({ snapshotId, expectedRows: rows.length })
      if (!res.success) {
        snapshotId = null
        throw new Error(res.error)
      }
      setDone({ rows: res.rowCount, balance: res.totals.balance, date: preview.tab.statementDate })
      setPreview(null)
      router.refresh()
    } catch (e) {
      if (snapshotId) await cancelDebtorImport(snapshotId).catch(() => undefined)
      setError(e instanceof Error ? e.message : "Import failed.")
    } finally {
      setBusy(null)
    }
  }

  const datedTabs = tabs.filter((t) => t.statementDate)
  const importableTabs = datedTabs.filter((t) => !isExpiredRedTab(t))
  const greenTabs = importableTabs.filter((t) => t.color === "GREEN")
  const selectableTabs = greenTabs.length > 0 ? greenTabs : importableTabs
  const redCount = tabs.filter((t) => isExpiredRedTab(t)).length

  return (
    <>
      <input
        ref={input}
        type="file"
        accept=".xlsx"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void onFile(f)
        }}
      />
      <button
        type="button"
        onClick={() => input.current?.click()}
        className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-xs font-black text-white shadow-sm hover:bg-teal-700"
      >
        <Upload className="h-4 w-4" /> Upload Weekly Aging
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-950/40 p-4 pt-[6vh]" onClick={close}>
          <div className="w-full max-w-3xl rounded-2xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div className="flex items-center gap-3">
                <span className="rounded-xl bg-teal-50 p-2 text-teal-700">
                  <FileSpreadsheet className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="text-base font-black text-slate-950">Upload Weekly Debtors Aging</h2>
                  <p className="text-xs text-slate-500">{fileName ?? "Choose the workbook"}</p>
                </div>
              </div>
              <button type="button" onClick={close} disabled={!!busy} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 disabled:opacity-40">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-5 px-6 py-5">
              {tabs.length > 0 && (
                <section>
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-xs font-black uppercase tracking-wide text-slate-500">Workbook tabs</p>
                    <p className="text-[11px] text-slate-400">
                      <span className="font-bold text-emerald-700">Green</span> = latest week (imported) ·{" "}
                      <span className="font-bold text-rose-600">Red ({redCount})</span> = expired (skipped)
                    </p>
                  </div>
                  <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
                    {[...tabs].reverse().slice(0, 12).map((t) => (
                      <span
                        key={t.name}
                        className={`rounded-lg border px-2 py-1 text-[11px] font-bold ${TAB_TONE[t.color]} ${
                          t.name === selected ? "ring-2 ring-teal-500" : isExpiredRedTab(t) ? "opacity-60 line-through" : ""
                        }`}
                      >
                        {t.name}
                        {t.color === "GREEN" ? " ✓ Latest" : isExpiredRedTab(t) ? " (expired)" : ""}
                      </span>
                    ))}
                    {tabs.length > 12 && <span className="px-2 py-1 text-[11px] text-slate-400">+{tabs.length - 12} older</span>}
                  </div>
                  {selectableTabs.length > 1 && (
                    <label className="mt-3 flex items-center gap-2 text-xs text-slate-600">
                      Week to import (green / non-expired only):
                      <select
                        value={selected}
                        disabled={!!busy}
                        onChange={(e) => {
                          setSelected(e.target.value)
                          void buildPreview(e.target.value, tabs)
                        }}
                        className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-bold text-slate-900"
                      >
                        <option value="">— choose —</option>
                        {[...selectableTabs].reverse().map((t) => (
                          <option key={t.name} value={t.name}>
                            {t.name} ({t.color === "GREEN" ? "green — latest" : "uncoloured"})
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </section>
              )}

              {busy && (
                <p className="flex items-center gap-2 rounded-xl bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-600">
                  <Loader2 className="h-4 w-4 animate-spin text-teal-600" /> {busy}
                </p>
              )}
              {error && (
                <p className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
                </p>
              )}

              {preview && !busy && (
                <section className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Stat label="Statement week" value={formatDay(preview.tab.statementDate)} hint={`Green tab ${preview.tab.name}`} />
                    <Stat label="Customers" value={preview.parsed.rows.length.toLocaleString("en-MY")} hint={`${preview.totals.debtors.toLocaleString("en-MY")} owe money · ${preview.totals.creditAccounts} in credit`} />
                    <Stat
                      label="Total outstanding (Net)"
                      value={formatRM(preview.totals.balance)}
                      hint={`Positive: ${formatRM(preview.totals.positiveBalance)} · Credit: ${formatRM(preview.totals.creditBalance)}`}
                      tone={preview.previous ? (preview.totals.balance <= preview.previous.balance ? "good" : "bad") : undefined}
                    />
                  </div>

                  <div className="overflow-hidden rounded-xl border border-slate-200">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                        <tr>
                          {EXCEL_AGING_BUCKETS.map((b) => (
                            <th key={b.key} className="px-3 py-2 text-right font-black">{b.label}</th>
                          ))}
                          <th className="px-3 py-2 text-right font-black text-slate-900">Balance</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          {EXCEL_AGING_BUCKETS.map((b) => (
                            <td key={b.key} className="px-3 py-2.5 text-right font-bold tabular-nums text-slate-800">
                              {formatRM(preview.totals[b.key], { compact: true })}
                            </td>
                          ))}
                          <td className="px-3 py-2.5 text-right font-black tabular-nums text-slate-950">
                            {formatRM(preview.totals.balance, { compact: true })}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  <ul className="space-y-1.5 text-xs text-slate-600">
                    <Check ok>Totals are recomputed from every row (the Excel&apos;s own SUBTOTAL only counts filtered rows).</Check>
                    <Check ok={preview.parsed.bucketMismatches.length === 0}>
                      {preview.parsed.bucketMismatches.length === 0
                        ? "Every row: Current + 30…150 days = Balance."
                        : `${preview.parsed.bucketMismatches.length} rows where the buckets do not add up to Balance.`}
                    </Check>
                    <Check ok={preview.parsed.duplicates.length === 0}>
                      {preview.parsed.duplicates.length === 0 ? "No duplicate customer codes." : `${preview.parsed.duplicates.length} duplicate codes skipped.`}
                    </Check>
                    {preview.previous && (
                      <Check ok>
                        vs {formatDay(preview.previous.statementDate)}: {preview.previous.newCustomers} new customers, {preview.previous.changed} balances changed
                        {preview.previous.removed ? `, ${preview.previous.removed} no longer listed` : ""}.
                      </Check>
                    )}
                    {preview.existing && (
                      <Check ok={false}>This week was already uploaded by {preview.existing.importedByName}; saving replaces that week.</Check>
                    )}
                    {latestDate && preview.tab.statementDate && preview.tab.statementDate < latestDate && (
                      <Check ok={false}>This week is older than the latest week in the system ({formatDay(latestDate)}); it is saved as history.</Check>
                    )}
                    {preview.parsed.warnings
                      .filter((w) => !/duplicate|do not add up/.test(w))
                      .map((w) => (
                        <Check key={w} ok={false}>{w}</Check>
                      ))}
                  </ul>
                </section>
              )}

              {done && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-4 text-sm text-emerald-800">
                  <p className="flex items-center gap-2 font-black">
                    <CheckCircle2 className="h-5 w-5" /> Week {formatDay(done.date)} saved
                  </p>
                  <p className="mt-1 text-xs">
                    {done.rows.toLocaleString("en-MY")} customers · total outstanding {formatRM(done.balance)}
                  </p>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 px-6 py-4">
              <button type="button" onClick={close} disabled={!!busy} className="rounded-xl px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-40">
                {done ? "Close" : "Cancel"}
              </button>
              {!done && (
                <button
                  type="button"
                  onClick={() => void commit()}
                  disabled={!preview || !!busy}
                  className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2 text-xs font-black text-white hover:bg-teal-700 disabled:opacity-40"
                >
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                  Save this week
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}

function Stat({ label, value, hint, tone }: { label: string; value: string; hint: string; tone?: "good" | "bad" }) {
  return (
    <div className="rounded-xl border border-slate-200 p-3">
      <p className="text-[10px] font-black uppercase tracking-wide text-slate-500">{label}</p>
      <p className={`mt-1 text-lg font-black ${tone === "good" ? "text-emerald-700" : tone === "bad" ? "text-rose-700" : "text-slate-950"}`}>{value}</p>
      <p className="text-[11px] text-slate-500">{hint}</p>
    </div>
  )
}

function Check({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2">
      {ok ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" /> : <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />}
      <span>{children}</span>
    </li>
  )
}
