export const CCLR_DOC_META = {
  title: "CHEMICAL CONTROL LIST RECORD",
  recNo: "SGMP/17/CCLR",
  issueNo: "1/10/2022",
  revNo: "1",
  effectiveDate: "17/4/2023",
} as const

export const CCLR_LEGACY_DOC_ID = "__LEGACY__"

export interface CCLRRowInput {
  no?: number | null
  date: string // "YYYY-MM-DD"
  chemicalName: string
  hazardClassification?: string
  useInstruction?: string
  storageLocation?: string
  responsiblePerson?: string
}

export interface CCLRItemRecord {
  id: string
  listId?: string | null
  date: Date | string
  no: number | null
  chemicalName: string
  hazardClassification?: string | null
  useInstruction?: string | null
  storageLocation?: string | null
  responsiblePerson?: string | null
  preparedBy?: string | null
  performedSignature?: string | null
  verifiedBy?: string | null
  verifiedSignature?: string | null
  verifiedAt?: Date | string | null
  createdAt: Date | string
  updatedAt: Date | string
}

export interface CCLRSubmissionDoc {
  id: string
  title: string
  date: Date | string
  preparedBy?: string | null
  performedSignature?: string | null
  verifiedBy?: string | null
  verifiedSignature?: string | null
  verifiedAt?: Date | string | null
  createdAt: Date | string
  updatedAt: Date | string
  items: CCLRItemRecord[]
}
