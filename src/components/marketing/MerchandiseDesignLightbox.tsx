"use client"

import React, { useEffect, useState } from "react"
import { X, ChevronLeft, ChevronRight, ExternalLink, Image as ImageIcon } from "lucide-react"

interface MerchandiseDesignLightboxProps {
  isOpen: boolean
  onClose: () => void
  title: string
  subtitle?: string | null
  images: string[]
  initialIndex?: number
}

function LightboxContent({
  onClose,
  title,
  subtitle,
  images,
  initialIndex,
}: Omit<MerchandiseDesignLightboxProps, "isOpen">) {
  const [currentIndex, setCurrentIndex] = useState(() =>
    Math.max(0, Math.min(initialIndex ?? 0, Math.max(0, images.length - 1)))
  )

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose()
      } else if (e.key === "ArrowLeft" && images.length > 1) {
        setCurrentIndex((prev) => (prev - 1 + images.length) % images.length)
      } else if (e.key === "ArrowRight" && images.length > 1) {
        setCurrentIndex((prev) => (prev + 1) % images.length)
      }
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [images.length, onClose])

  const activeUrl = images[currentIndex] || images[0]
  const hasMultiple = images.length > 1

  return (
    <div
      className="fixed inset-0 z-[70] flex flex-col items-center justify-center bg-slate-950/90 backdrop-blur-sm p-3 sm:p-6 animate-in fade-in print:hidden"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Design preview for ${title}`}
    >
      {/* Top Bar */}
      <div
        className="w-full max-w-5xl flex items-start justify-between gap-4 text-white mb-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <h3 className="text-sm sm:text-base font-black tracking-tight truncate">{title}</h3>
            {hasMultiple && (
              <span className="px-2 py-0.5 rounded-full bg-white/15 text-[11px] font-bold tabular-nums shrink-0">
                {currentIndex + 1} / {images.length}
              </span>
            )}
          </div>
          {subtitle && (
            <p className="text-xs text-slate-300 mt-0.5 line-clamp-2">{subtitle}</p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <a
            href={activeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white transition"
            title="Open original image in new tab"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Open Original</span>
          </a>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition cursor-pointer"
            aria-label="Close image preview"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Main Stage */}
      <div
        className="relative w-full max-w-5xl flex-1 min-h-0 flex items-center justify-center"
        onClick={(e) => e.stopPropagation()}
      >
        {hasMultiple && (
          <button
            type="button"
            onClick={() => setCurrentIndex((prev) => (prev - 1 + images.length) % images.length)}
            className="absolute left-1 sm:left-3 z-10 p-2.5 rounded-full bg-slate-900/80 hover:bg-slate-900 text-white border border-white/15 shadow-lg transition cursor-pointer"
            aria-label="Previous image"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        <div className="w-full h-full flex items-center justify-center bg-white rounded-2xl border border-white/20 shadow-2xl p-3 sm:p-5 overflow-hidden">
          {activeUrl ? (
            <img
              src={activeUrl}
              alt={`${title} - image ${currentIndex + 1}`}
              className="max-h-[70vh] max-w-full w-auto h-auto object-contain select-none"
            />
          ) : (
            <div className="flex flex-col items-center justify-center text-slate-400 py-16">
              <ImageIcon className="w-10 h-10 mb-2" />
              <span className="text-xs font-semibold">Image unavailable</span>
            </div>
          )}
        </div>

        {hasMultiple && (
          <button
            type="button"
            onClick={() => setCurrentIndex((prev) => (prev + 1) % images.length)}
            className="absolute right-1 sm:right-3 z-10 p-2.5 rounded-full bg-slate-900/80 hover:bg-slate-900 text-white border border-white/15 shadow-lg transition cursor-pointer"
            aria-label="Next image"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Thumbnail Strip */}
      {hasMultiple && (
        <div
          className="w-full max-w-5xl mt-3 flex items-center justify-center gap-2 overflow-x-auto py-1"
          onClick={(e) => e.stopPropagation()}
        >
          {images.map((url, idx) => (
            <button
              key={`${url}-${idx}`}
              type="button"
              onClick={() => setCurrentIndex(idx)}
              className={`h-14 w-20 rounded-xl overflow-hidden bg-white p-1 border-2 transition shrink-0 cursor-pointer ${
                idx === currentIndex
                  ? "border-indigo-400 ring-2 ring-indigo-400/50 scale-105"
                  : "border-white/20 opacity-70 hover:opacity-100"
              }`}
              aria-label={`View image ${idx + 1}`}
            >
              <img
                src={url}
                alt={`Thumbnail ${idx + 1}`}
                className="w-full h-full object-contain"
              />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function MerchandiseDesignLightbox({
  isOpen,
  onClose,
  title,
  subtitle,
  images,
  initialIndex = 0,
}: MerchandiseDesignLightboxProps) {
  const safeImages = images.filter((url) => typeof url === "string" && url.trim().length > 0)
  if (!isOpen || safeImages.length === 0) return null

  return (
    <LightboxContent
      key={`${title}-${initialIndex}-${safeImages[0]}`}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      images={safeImages}
      initialIndex={initialIndex}
    />
  )
}
