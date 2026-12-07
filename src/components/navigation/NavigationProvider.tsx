"use client"

import {
  createContext,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react"
import { usePathname, useSearchParams } from "next/navigation"

interface NavigationContextValue {
  /** Optimistic target pathname while a client navigation is in flight. */
  pendingPath: string | null
  /** True while an internal route navigation is actively loading. */
  isNavigating: boolean
  /** Immediately mark a target href as pending for optimistic UI feedback. */
  startNavigation: (href: string) => void
}

const NavigationContext = createContext<NavigationContextValue>({
  pendingPath: null,
  isNavigating: false,
  startNavigation: () => {},
})

export function useNavigationFeedback() {
  return useContext(NavigationContext)
}

function normalizePathname(href: string): string | null {
  try {
    if (typeof window === "undefined") {
      const [base] = href.split(/[?#]/)
      return base || "/"
    }
    const url = new URL(href, window.location.origin)
    if (url.origin !== window.location.origin) return null
    return url.pathname || "/"
  } catch {
    return null
  }
}

function NavigationCommitWatcher({ onCommit }: { onCommit: () => void }) {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const searchKey = searchParams?.toString() ?? ""

  useEffect(() => {
    onCommit()
  }, [pathname, searchKey, onCommit])

  return null
}

export function NavigationProvider({ children }: { children: React.ReactNode }) {
  const [pendingPath, setPendingPath] = useState<string | null>(null)
  const [navSeq, setNavSeq] = useState(0)
  const [finishing, setFinishing] = useState(false)

  const safetyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const finishTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const isNavigatingRef = useRef(false)

  const clearPending = useCallback(() => {
    if (safetyTimerRef.current) {
      clearTimeout(safetyTimerRef.current)
      safetyTimerRef.current = null
    }
    if (!isNavigatingRef.current) return

    isNavigatingRef.current = false
    setPendingPath(null)
    setFinishing(true)

    if (finishTimerRef.current) clearTimeout(finishTimerRef.current)
    finishTimerRef.current = setTimeout(() => {
      setFinishing(false)
    }, 220)
  }, [])

  const startNavigation = useCallback((href: string) => {
    const nextPath = normalizePathname(href)
    if (!nextPath) return

    if (typeof window !== "undefined") {
      try {
        const target = new URL(href, window.location.origin)
        const current = window.location
        if (target.pathname === current.pathname && target.search === current.search) {
          return
        }
      } catch {
        // Proceed with optimistic feedback
      }
    }

    if (finishTimerRef.current) {
      clearTimeout(finishTimerRef.current)
      finishTimerRef.current = null
    }
    if (safetyTimerRef.current) {
      clearTimeout(safetyTimerRef.current)
    }

    isNavigatingRef.current = true
    setFinishing(false)
    setPendingPath(nextPath)
    setNavSeq((seq) => seq + 1)

    // Safety fallback in case navigation is cancelled or redirects back to the exact same URL
    safetyTimerRef.current = setTimeout(() => {
      clearPending()
    }, 12000)
  }, [clearPending])

  // Global capture listener so every internal <Link> / <a> across all 192 pages
  // automatically drives the top progress bar and optimistic feedback.
  useEffect(() => {
    const handleDocumentClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0) return
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return

      const target = e.target as HTMLElement | null
      const anchor = target?.closest?.("a[href]") as HTMLAnchorElement | null
      if (!anchor) return
      if (anchor.target && anchor.target !== "_self") return
      if (anchor.hasAttribute("download")) return

      const rawHref = anchor.getAttribute("href")
      if (!rawHref || rawHref.startsWith("#") || rawHref.startsWith("mailto:") || rawHref.startsWith("tel:") || rawHref.startsWith("javascript:")) {
        return
      }

      startNavigation(anchor.href)
    }

    document.addEventListener("click", handleDocumentClick, true)
    return () => {
      document.removeEventListener("click", handleDocumentClick, true)
      if (safetyTimerRef.current) clearTimeout(safetyTimerRef.current)
      if (finishTimerRef.current) clearTimeout(finishTimerRef.current)
    }
  }, [startNavigation])

  const isNavigating = pendingPath !== null

  return (
    <NavigationContext.Provider value={{ pendingPath, isNavigating, startNavigation }}>
      <Suspense fallback={null}>
        <NavigationCommitWatcher onCommit={clearPending} />
      </Suspense>

      {/* Slim Global Top Progress Bar */}
      {(isNavigating || finishing) && (
        <div
          aria-hidden="true"
          className="fixed top-0 inset-x-0 z-[9999] h-[3px] pointer-events-none overflow-hidden print:hidden"
        >
          {isNavigating ? (
            <div
              key={navSeq}
              className="h-full w-full bg-gradient-to-r from-blue-500 via-cyan-400 to-emerald-400 shadow-[0_0_10px_rgba(59,130,246,0.65)] nav-progress-bar"
            />
          ) : (
            <div className="h-full w-full bg-gradient-to-r from-blue-500 via-cyan-400 to-emerald-400 opacity-0 transition-opacity duration-200" />
          )}
        </div>
      )}

      {children}
    </NavigationContext.Provider>
  )
}
