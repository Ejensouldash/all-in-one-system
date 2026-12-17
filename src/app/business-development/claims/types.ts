import type { RequestLog } from "@/components/business-development/request-ui"

export type ClaimRow = {
  id: string
  referenceNo: string
  companyEntity: string
  advanceRequestId: string
  advanceReferenceNo: string | null
  requesterId: string
  requesterName: string
  department: string
  personTeamLabel: string
  eventName: string
  venue: string
  eventDateFrom: string
  eventDateTo: string
  totalExpenses: number
  advanceClaimTotal: number
  balanceToClaim: number
  remarks: string
  status: string
  rejectionReason: string | null
  amendmentNotes: string | null
  submittedAt: string
  hodApproverName: string | null
  hodApprovedAt: string | null
  hrReviewerName: string | null
  hrReviewedAt: string | null
  accountantName: string | null
  accountantApprovedAt: string | null
  mdApproverName: string | null
  mdApprovedAt: string | null
  items: Array<{
    id: string
    expenseDate: string
    category: string
    description: string
    staffName: string
    amount: number
  }>
  receipts: Array<{ id: string; fileName: string; mimeType: string; fileSize: number; isTngStatement: boolean }>
  logs: RequestLog[]
}

export type AdvanceOption = {
  id: string
  referenceNo: string
  companyEntity: string
  requesterName: string
  department: string
  personLabel: string
  eventName: string
  destination: string
  activityDateFrom: string
  activityDateTo: string
  accommodationAmount: number
  accommodationNote: string
  tollParkingAmount: number
  tollParkingNote: string
  petrolDieselAmount: number
  petrolDieselNote: string
  mealAllowanceTotal: number
  sampleAllocationAmount: number
  otherAmount: number
  totalAmount: number
  participants: Array<{ staffName: string; dailyRate: number; daysCount: number; amount: number }>
  usedInClaimId: string | null
}

export type CurrentUser = {
  id: string
  name: string
  department: string
  hasSignature: boolean
  isHod: boolean
  isHr: boolean
  isFinance: boolean
  isMd: boolean
  isAdmin: boolean
  isSuperAdmin: boolean
}
