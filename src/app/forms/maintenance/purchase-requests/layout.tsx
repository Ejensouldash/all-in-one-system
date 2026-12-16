import type { ReactNode } from "react"
import { FmsAccessGate } from "../_components/FmsAccessGate"

export default function FmsSegmentLayout({ children }: { children: ReactNode }) {
  return <FmsAccessGate callbackUrl="/forms/maintenance/purchase-requests">{children}</FmsAccessGate>
}
