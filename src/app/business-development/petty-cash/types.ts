import type { RequestLog } from "@/components/business-development/request-ui"
import type { PettyCashMethod, summarisePettyCashMonth } from "@/lib/business-development/petty-cash"

export type PettyCashRow = {
  id: string
  referenceNo: string
  requesterId: string
  requesterName: string
  department: string
  category: string
  description: string
  /** yyyy-mm-dd */
  expenseDate: string
  amount: number
  paymentMethod: PettyCashMethod
  status: string
  decisionNote: string | null
  receiptFileName: string
  submittedAt: string
  logs: RequestLog[]
}

export type LedgerRow = {
  id: string
  date: string
  referenceNo: string
  type: "TOP_UP" | "PAYMENT" | "ADJUSTMENT"
  method: PettyCashMethod
  description: string
  amount: number
}

export type MoneyFlow = ReturnType<typeof summarisePettyCashMonth>

export type PettyCashUser = {
  id: string
  isHod: boolean
  isFinance: boolean
  /** Sees everyone's requests. */
  isReviewer: boolean
}
