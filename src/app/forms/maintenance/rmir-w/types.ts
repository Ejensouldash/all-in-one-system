export type LabelsStatus = "PRESENT" | "NOT_PRESENT"
export type PackagingCleanliness = "CLEAN" | "NOT_CLEAN"
export type PackagingIntegrityOption =
  | "PROPERLY_SEALED"
  | "SEAL_BROKEN"
  | "SPILLAGE"
  | "DAMAGED"

export const PACKAGING_INTEGRITY_OPTIONS: Array<{
  value: PackagingIntegrityOption
  label: string
  isGood: boolean
}> = [
  { value: "PROPERLY_SEALED", label: "Properly Sealed", isGood: true },
  { value: "SEAL_BROKEN", label: "Seal Broken", isGood: false },
  { value: "SPILLAGE", label: "Spillage", isGood: false },
  { value: "DAMAGED", label: "Damaged", isGood: false },
]

export interface RMIRWRecord {
  id: string
  date: Date | string
  itemName: string
  batchNo: string
  purchaseOrderNo?: string | null
  invoiceNo?: string | null
  dateReceived: Date | string
  quantityReceived: string
  labelsOnPackaging: LabelsStatus | string
  quantityBalance?: string | null
  packagingCleanliness: PackagingCleanliness | string
  packagingIntegrity: string[]
  packagingOthers?: string | null
  transporterName?: string | null
  coaReceived: boolean
  msdsReceived: boolean
  supplierName: string
  supplierAddress?: string | null
  toBeStoredAt?: string | null
  typeOfPacking?: string | null
  preparedBy: string
  preparedSignature?: string | null
  verifiedBy?: string | null
  verifiedSignature?: string | null
  verifiedAt?: Date | string | null
  createdAt: Date | string
  updatedAt: Date | string
}
