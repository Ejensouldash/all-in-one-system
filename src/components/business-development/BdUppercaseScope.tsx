"use client"

import { usePathname } from "next/navigation"

/** Shows everything typed in the BD module in capitals (see .bd-uppercase in globals.css). */
export function BdUppercaseScope({ children }: { children: React.ReactNode }) {
  // Marketing has its pages under the same path but is a different department.
  const isMarketing = usePathname().startsWith("/business-development/marketing")
  return <div className={isMarketing ? "contents" : "bd-uppercase contents"}>{children}</div>
}
