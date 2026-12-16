"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import Image from "next/image"
import { QRCodeSVG } from "qrcode.react"
import {
  Activity,
  BookmarkCheck,
  Boxes,
  Brush,
  Bug,
  CalendarClock,
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  Droplets,
  ExternalLink,
  Factory,
  FileClock,
  FlaskConical,
  Lightbulb,
  Printer,
  QrCode,
  RotateCcw,
  Search,
  SearchX,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Utensils,
  Warehouse,
  Wrench,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react"

export type GmpIconName =
  | "activity"
  | "bookmark-check"
  | "boxes"
  | "brush"
  | "bug"
  | "calendar-clock"
  | "clipboard-check"
  | "clipboard-list"
  | "droplets"
  | "factory"
  | "flask-conical"
  | "lightbulb"
  | "rotate-ccw"
  | "shield-alert"
  | "shield-check"
  | "sparkles"
  | "trash-2"
  | "utensils"
  | "warehouse"
  | "wrench"
  | "zap"

const ICON_MAP: Record<GmpIconName, LucideIcon> = {
  activity: Activity,
  "bookmark-check": BookmarkCheck,
  boxes: Boxes,
  brush: Brush,
  bug: Bug,
  "calendar-clock": CalendarClock,
  "clipboard-check": ClipboardCheck,
  "clipboard-list": ClipboardList,
  droplets: Droplets,
  factory: Factory,
  "flask-conical": FlaskConical,
  lightbulb: Lightbulb,
  "rotate-ccw": RotateCcw,
  "shield-alert": ShieldAlert,
  "shield-check": ShieldCheck,
  sparkles: Sparkles,
  "trash-2": Trash2,
  utensils: Utensils,
  warehouse: Warehouse,
  wrench: Wrench,
  zap: Zap,
}

export type GmpFormItem = {
  code: string
  name: string
  iconName: GmpIconName
  href: string
}

export type GmpFormCategory = {
  id: string
  name: string
  iconName: GmpIconName
  iconClass: string
  forms: GmpFormItem[]
}

export function MaintenanceFormsGrid({
  categories,
  draftHrefs = [],
}: {
  categories: GmpFormCategory[]
  /** Form hrefs the current user has an unfinished draft for. */
  draftHrefs?: string[]
}) {
  const [qrForm, setQrForm] = useState<GmpFormItem | null>(null)
  const [query, setQuery] = useState("")
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>("ALL")
  const [openCategories, setOpenCategories] = useState<Record<string, boolean>>({})

  const draftSet = useMemo(() => new Set(draftHrefs), [draftHrefs])

  const totalFormsCount = useMemo(
    () => categories.reduce((sum, cat) => sum + cat.forms.length, 0),
    [categories]
  )

  const totalDraftsCount = useMemo(
    () =>
      categories.reduce(
        (sum, cat) => sum + cat.forms.filter(f => draftSet.has(f.href)).length,
        0
      ),
    [categories, draftSet]
  )

  const filteredCategories = useMemo(() => {
    let cats = categories
    if (selectedCategoryFilter !== "ALL") {
      cats = cats.filter(cat => cat.id === selectedCategoryFilter)
    }
    const q = query.trim().toLowerCase()
    if (!q) return cats
    return cats
      .map(cat => ({
        ...cat,
        forms: cat.forms.filter(
          f =>
            f.code.toLowerCase().includes(q) ||
            f.name.toLowerCase().includes(q)
        ),
      }))
      .filter(cat => cat.forms.length > 0)
  }, [categories, query, selectedCategoryFilter])

  const toggleCategoryDropdown = (catId: string) => {
    setOpenCategories(prev => ({
      ...prev,
      [catId]: !prev[catId],
    }))
  }

  const allExpanded = useMemo(() => {
    return (
      filteredCategories.length > 0 &&
      filteredCategories.every(cat => Boolean(openCategories[cat.id]))
    )
  }, [filteredCategories, openCategories])

  const toggleExpandAll = () => {
    if (allExpanded) {
      setOpenCategories({})
    } else {
      const allOpen: Record<string, boolean> = {}
      categories.forEach(c => {
        allOpen[c.id] = true
      })
      setOpenCategories(allOpen)
    }
  }

  const origin = typeof window !== "undefined" ? window.location.origin : ""
  const qrUrl = qrForm ? `${origin}${qrForm.href}` : ""

  return (
    <>
      <div className="space-y-4">
        {/* Summary & Controls */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-4 sm:p-5">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-3 flex-wrap">
              <h2 className="font-semibold text-gray-800">GMP Checklists</h2>
              <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-gray-100 text-gray-600 border border-gray-200">
                {totalFormsCount} {totalFormsCount === 1 ? "form" : "forms"}
              </span>
              {totalDraftsCount > 0 && (
                <span className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                  <FileClock className="h-3.5 w-3.5" />
                  {totalDraftsCount} {totalDraftsCount === 1 ? "draft" : "drafts"}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Category Filter */}
              <select
                value={selectedCategoryFilter}
                onChange={e => {
                  const val = e.target.value
                  setSelectedCategoryFilter(val)
                  if (val !== "ALL") {
                    setOpenCategories(prev => ({ ...prev, [val]: true }))
                  }
                }}
                aria-label="Filter by category"
                className="pl-3 pr-8 py-2 text-sm rounded-lg border border-gray-200 bg-gray-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 font-medium text-gray-700 transition-colors"
              >
                <option value="ALL">All Categories ({categories.length})</option>
                {categories.map(cat => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name} ({cat.forms.length})
                  </option>
                ))}
              </select>

              {/* Search Input */}
              <div className="relative flex-1 sm:flex-none">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                <input
                  type="text"
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                  placeholder="Search code or form..."
                  className="w-full sm:w-56 pl-9 pr-3 py-2 text-sm rounded-lg border border-gray-200 bg-gray-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 transition-colors"
                />
              </div>

              {/* Expand / Collapse All */}
              <button
                type="button"
                onClick={toggleExpandAll}
                className="text-xs font-semibold px-3 py-2 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-50 transition-colors cursor-pointer"
              >
                {allExpanded ? "Collapse All" : "Expand All"}
              </button>
            </div>
          </div>
        </div>

        {/* Category Dropdown Sections */}
        {filteredCategories.length === 0 ? (
          <div className="bg-white rounded-xl shadow-sm border border-gray-100 py-16 flex flex-col items-center justify-center text-center px-4">
            <SearchX className="h-10 w-10 text-gray-300 mb-3" />
            <p className="font-semibold text-gray-700">No forms found</p>
            <p className="text-sm text-gray-500 mt-1">
              No checklist matches &quot;{query}&quot;. Try a different code or keyword.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredCategories.map(cat => {
              const CatIcon = ICON_MAP[cat.iconName]
              const draftsInCat = cat.forms.filter(f => draftSet.has(f.href)).length
              const isSearching = Boolean(query.trim())
              const isExpanded = isSearching || Boolean(openCategories[cat.id])

              return (
                <div
                  key={cat.id}
                  className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden transition-all duration-200"
                >
                  {/* Collapsible Category Header */}
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => toggleCategoryDropdown(cat.id)}
                    className="w-full px-5 py-3.5 bg-gray-50/60 hover:bg-gray-100/70 cursor-pointer flex items-center justify-between gap-3 transition-colors select-none text-left"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`h-8 w-8 rounded-lg border flex items-center justify-center shrink-0 ${cat.iconClass}`}
                      >
                        <CatIcon className="h-4 w-4" />
                      </div>
                      <div className="flex items-center gap-2 min-w-0 flex-wrap">
                        <h3 className="font-semibold text-gray-800 text-sm truncate">
                          {cat.name}
                        </h3>
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full shrink-0 bg-gray-100 text-gray-500 border border-gray-200">
                          {cat.forms.length} {cat.forms.length === 1 ? "form" : "forms"}
                        </span>
                        {draftsInCat > 0 && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full shrink-0 bg-amber-50 text-amber-700 border border-amber-200">
                            <FileClock className="h-3 w-3" />
                            {draftsInCat} {draftsInCat === 1 ? "draft" : "drafts"}
                          </span>
                        )}
                      </div>
                    </div>

                    <div
                      className={`text-gray-400 transition-transform duration-200 shrink-0 ${
                        isExpanded ? "rotate-180" : ""
                      }`}
                    >
                      <ChevronDown className="h-5 w-5" />
                    </div>
                  </button>

                  {/* Expanded Forms List */}
                  {isExpanded && (
                    <div className="border-t border-gray-100 divide-y divide-gray-100">
                      {cat.forms.map(form => {
                        const FormIcon = ICON_MAP[form.iconName]
                        const hasDraft = draftSet.has(form.href)

                        return (
                          <div
                            key={form.href}
                            className="group flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3.5 hover:bg-gray-50/80 transition-colors"
                          >
                            <div className="flex items-center gap-3.5 min-w-0 flex-1">
                              <div className="h-10 w-10 shrink-0 rounded-lg border border-gray-200 bg-gray-50 text-gray-500 group-hover:bg-blue-50 group-hover:border-blue-200 group-hover:text-blue-600 flex items-center justify-center transition-colors">
                                <FormIcon className="h-5 w-5" />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <p className="text-sm font-bold text-gray-900 tracking-tight">
                                    {form.code}
                                  </p>
                                  {hasDraft && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-bold uppercase tracking-wider">
                                      <FileClock className="h-3 w-3" />
                                      Draft
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-gray-500 mt-0.5 line-clamp-2 sm:truncate">
                                  {form.name}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0 sm:ml-4 self-end sm:self-center">
                              <Link
                                href={form.href}
                                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold uppercase tracking-wider transition-colors shadow-xs"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                                Open Form
                              </Link>
                              <button
                                type="button"
                                onClick={() => setQrForm(form)}
                                title={`Show QR Code for ${form.code}`}
                                aria-label={`Show QR Code for ${form.code}`}
                                className="inline-flex items-center justify-center h-[34px] w-[34px] rounded-lg border border-gray-200 bg-white hover:bg-gray-50 hover:border-gray-300 text-gray-600 hover:text-gray-900 transition-colors shadow-xs cursor-pointer"
                              >
                                <QrCode className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {qrForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 print:hidden">
          {/* Screen preview modal */}
          <div className="bg-white rounded-2xl p-8 w-full max-w-sm shadow-2xl relative flex flex-col items-center">
            <button
              type="button"
              onClick={() => setQrForm(null)}
              className="absolute top-4 right-4 text-gray-400 hover:text-gray-900 p-1 rounded-full hover:bg-gray-100 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <Image
              src="/assets/BubblesO2_Logo.png"
              alt="BubblesO2"
              width={3508}
              height={921}
              className="h-10 w-auto object-contain mb-4"
            />

            <h2 className="text-lg font-black uppercase tracking-tight mb-1 text-center">
              {qrForm.code}
            </h2>
            <p className="text-xs text-gray-500 text-center mb-1">{qrForm.name}</p>
            <p className="text-[11px] font-bold text-gray-400 uppercase tracking-widest mb-6 text-center">
              Scan to Fill
            </p>

            <div className="border-4 border-gray-900 p-4 bg-white">
              <QRCodeSVG value={qrUrl} size={220} level="H" includeMargin={false} />
            </div>

            <p className="text-[10px] text-gray-400 mt-4 break-all text-center font-mono">
              {qrUrl}
            </p>

            <button
              type="button"
              onClick={() => window.print()}
              className="mt-6 w-full flex items-center justify-center px-5 py-3 bg-blue-700 hover:bg-blue-800 text-white rounded-xl font-black uppercase tracking-wider text-sm transition-colors shadow-md cursor-pointer"
            >
              <Printer className="w-4 h-4 mr-2" /> Print A4 QR Poster
            </button>
          </div>
        </div>
      )}

      {qrForm && (
        <>
          <style>{`
            @media print {
              @page { size: A4 portrait; margin: 0; }
              body * { visibility: hidden; }
              #qr-a4-poster, #qr-a4-poster * { visibility: visible; }
              #qr-a4-poster {
                position: fixed;
                inset: 0;
                margin: 0;
                width: 210mm;
                height: 297mm;
              }
            }
          `}</style>
          {/* Print-only A4 poster */}
          <div
            id="qr-a4-poster"
            className="hidden print:flex flex-col items-center justify-between bg-white text-black"
            style={{ padding: "22mm 18mm" }}
          >
            <div className="w-full flex flex-col items-center">
              <img
                src="/assets/BubblesO2_Logo.png"
                alt="BubblesO2"
                style={{ height: "22mm" }}
                className="object-contain mb-3"
              />
              <p className="text-[13px] font-black uppercase tracking-widest text-center">
                BubblesO2 Sdn Bhd
              </p>
              <p className="text-[9px] text-gray-500 uppercase tracking-wide text-center mt-1">
                Kompleks Al-Ammar, Kg Kanchong, 71200 Rantau, Negeri Sembilan
              </p>
            </div>

            <div className="w-full flex flex-col items-center">
              <div className="w-full border-t-2 border-black mb-8" />
              <p className="text-[11px] font-black uppercase tracking-[0.3em] text-gray-500 mb-2">
                GMP Form QR Access
              </p>
              <h1 className="text-4xl font-black uppercase tracking-tight text-center mb-2">
                {qrForm.code}
              </h1>
              <p className="text-base font-semibold text-gray-700 text-center mb-4 max-w-md">
                {qrForm.name}
              </p>
              <p className="text-sm font-medium text-gray-600 text-center mb-10 max-w-md">
                Scan the QR code below with your phone camera to open this inspection form directly.
              </p>

              <div className="border-[6px] border-black p-6 bg-white">
                <QRCodeSVG value={qrUrl} size={420} level="H" includeMargin={false} />
              </div>

              <p className="text-xs text-gray-500 mt-8 break-all text-center font-mono">
                {qrUrl}
              </p>
            </div>

            <div className="w-full flex flex-col items-center">
              <div className="w-full border-t-2 border-black mb-3" />
              <p className="text-[9px] font-bold text-gray-400 uppercase tracking-widest text-center">
                Please log in before scanning &middot; Digitalized Forms &amp; Records &middot; Bubbles O2 Marketing
              </p>
            </div>
          </div>
        </>
      )}
    </>
  )
}
