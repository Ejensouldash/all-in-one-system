"use client"

import { usePathname } from "next/navigation"

/** Shows everything typed in the BD module in capitals (see .bd-uppercase in globals.css). */
export function BdUppercaseScope({ children }: { children: React.ReactNode }) {
  // Marketing is a different department, and Email Notifications needs natural casing for names, emails, and search.
  const pathname = usePathname()
  const skipUppercase =
    pathname.startsWith("/business-development/marketing") ||
    pathname.startsWith("/business-development/notifications")
  return <div className={skipUppercase ? "contents" : "bd-uppercase contents"}>{children}</div>
}
