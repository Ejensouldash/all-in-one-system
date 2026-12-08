"use client"

import Link, { useLinkStatus, type LinkProps } from "next/link"
import { Loader2 } from "lucide-react"
import { useNavigationFeedback } from "./NavigationProvider"

function LinkPendingSpinner({
  fallbackPending,
  spinnerClassName,
}: {
  fallbackPending: boolean
  spinnerClassName?: string
}) {
  const { pending } = useLinkStatus()
  if (!pending && !fallbackPending) return null

  return (
    <Loader2
      aria-hidden="true"
      className={`animate-spin shrink-0 pending-spinner-delayed ${spinnerClassName ?? "h-3.5 w-3.5 ml-1.5 opacity-80"}`}
    />
  )
}

export interface NavLinkProps
  extends Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, keyof LinkProps>,
    LinkProps {
  children: React.ReactNode
  /** Show a subtle delayed inline spinner when this link's route is pending. */
  showSpinner?: boolean
  spinnerClassName?: string
}

export function NavLink({
  href,
  children,
  className = "",
  onClick,
  showSpinner = true,
  spinnerClassName,
  ...rest
}: NavLinkProps) {
  const { pendingPath, startNavigation } = useNavigationFeedback()
  const hrefStr = typeof href === "string" ? href : href.pathname || ""
  const targetBase = hrefStr.split(/[?#]/)[0] || "/"
  const isTargetPending = pendingPath !== null && pendingPath === targetBase

  return (
    <Link
      href={href}
      onClick={(e) => {
        onClick?.(e)
        if (!e.defaultPrevented && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
          startNavigation(hrefStr)
        }
      }}
      className={`active:scale-[0.98] ${className}`}
      {...rest}
    >
      {children}
      {showSpinner && (
        <LinkPendingSpinner
          fallbackPending={isTargetPending}
          spinnerClassName={spinnerClassName}
        />
      )}
    </Link>
  )
}
