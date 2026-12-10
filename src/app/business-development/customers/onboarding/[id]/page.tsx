import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import {
  canAccessBdCustomers,
  canApproveBdCustomerRegistration,
} from "@/lib/business-development/access"
import { findPotentialDuplicateCustomers } from "@/lib/business-development/customer-onboarding"
import {
  BdCustomerOnboardingReview,
  type OnboardingReviewRegistration,
  type PreviewDocItem,
} from "@/components/business-development/BdCustomerOnboardingReview"

export const metadata = {
  title: "New Customer Onboarding Review — Business Development | Bubbles O2 AIO",
}

function asArray<T>(val: unknown): T[] {
  return Array.isArray(val) ? (val as T[]) : []
}

function getDriveEmbedUrl(url?: string, fileId?: string, previewUrl?: string) {
  if (previewUrl) return previewUrl
  if (fileId) return `https://drive.google.com/file/d/${fileId}/preview`
  if (!url) return ""
  if (url.includes("drive.google.com")) {
    return url.replace(/\/view.*$/, "/preview").replace(/\/edit.*$/, "/preview")
  }
  return url
}

export default async function BdCustomerOnboardingReviewPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const access = await getAccessInfo()
  if (!access) redirect("/login")
  if (!canAccessBdCustomers(access)) redirect("/dashboard")

  const { id } = await params
  const [registration, staffUsers] = await Promise.all([
    prisma.customerRegistration.findUnique({
      where: { id },
      include: {
        createdCustomer: { select: { id: true, customerCode: true, legalName: true } },
        bdDocuments: { orderBy: { createdAt: "desc" } },
      },
    }),
    prisma.user.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true, unit: { select: { name: true } } },
    }),
  ])

  if (!registration) notFound()

  const duplicateMatches = await findPotentialDuplicateCustomers({
    companyName: registration.companyName,
    companyRegNoNew: registration.companyRegNoNew,
    companyRegNoOld: registration.companyRegNoOld,
    excludeRegistrationId: registration.id,
  })

  const financial =
    registration.financial && typeof registration.financial === "object"
      ? (registration.financial as Record<string, unknown>)
      : {}

  const latestBdDoc = registration.bdDocuments[0] || null

  const previewDocs: PreviewDocItem[] = []
  for (const doc of registration.bdDocuments) {
    if (doc.r2ObjectKey) {
      previewDocs.push({
        id: doc.id,
        label: doc.category === "PERSONAL_DATA_SSM" ? "SSM PDF" : "Uploaded PDF",
        fileName: doc.fileName,
        previewUrl: `/api/business-development/documents/${doc.id}/file`,
        directUrl: `/api/business-development/documents/${doc.id}/file`,
        isInternalR2: true,
      })
    }
  }

  const supportingDocs = asArray<Record<string, unknown>>(registration.supportingDocuments)
  supportingDocs.forEach((doc, idx) => {
    const r2DocId = typeof doc.r2DocumentId === "string" ? doc.r2DocumentId : ""
    if (r2DocId && previewDocs.some((p) => p.id === r2DocId)) return
    const driveUrl = typeof doc.driveUrl === "string" ? doc.driveUrl : undefined
    const fileId = typeof doc.fileId === "string" ? doc.fileId : undefined
    const previewUrl = typeof doc.previewUrl === "string" ? doc.previewUrl : undefined
    const embedUrl = getDriveEmbedUrl(driveUrl, fileId, previewUrl)
    if (!embedUrl) return
    previewDocs.push({
      id: `ext-${idx}`,
      label: typeof doc.docType === "string" ? doc.docType : `Attachment #${idx + 1}`,
      fileName: typeof doc.fileName === "string" ? doc.fileName : "Attachment",
      previewUrl: embedUrl,
      directUrl: driveUrl || previewUrl || embedUrl,
      isInternalR2: embedUrl.startsWith("/api/"),
    })
  })

  const initialData: OnboardingReviewRegistration = {
    id: registration.id,
    registrationNo: registration.registrationNo,
    companyName: registration.companyName,
    companyRegNoNew: registration.companyRegNoNew || "",
    companyRegNoOld: registration.companyRegNoOld || "",
    tinNo: registration.tinNo || "",
    sstNo: registration.sstNo || "",
    msicCode: registration.msicCode || "",
    businessType: registration.businessType || "",
    natureOfBusiness: registration.natureOfBusiness || "",
    businessAddress: registration.businessAddress || "",
    registeredAddress: registration.registeredAddress || "",
    businessCommencementDate: registration.businessCommencementDate || "",
    annualTurnover: registration.annualTurnover || "",
    paidUpCapital: registration.paidUpCapital || "",
    contactOffice: registration.contactOffice || "",
    contactFax: registration.contactFax || "",
    emailInvoice: registration.emailInvoice || "",
    tradingName: typeof financial.tradingName === "string" ? financial.tradingName : "",
    pic: typeof financial.primaryPic === "string" ? financial.primaryPic : "",
    zone: typeof financial.zone === "string" ? financial.zone : "",
    sageCustomerId: typeof financial.sageCustomerId === "string" ? financial.sageCustomerId : "",
    deliveryAddress: typeof financial.deliveryAddress === "string" ? financial.deliveryAddress : "",
    contacts: asArray(registration.contacts),
    financial: {
      paymentTermsRequested:
        typeof financial.paymentTermsRequested === "string" ? financial.paymentTermsRequested : "",
      creditTermDays:
        typeof financial.creditTermDays === "number" ? financial.creditTermDays : null,
      officeOperatingHours:
        typeof financial.officeOperatingHours === "string" ? financial.officeOperatingHours : "",
      preferredDeliveryTime:
        typeof financial.preferredDeliveryTime === "string" ? financial.preferredDeliveryTime : "",
      bankName: typeof financial.bankName === "string" ? financial.bankName : "",
      accountNo: typeof financial.accountNo === "string" ? financial.accountNo : "",
      bankAddress: typeof financial.bankAddress === "string" ? financial.bankAddress : "",
      bankType: typeof financial.bankType === "string" ? financial.bankType : "",
      swiftCode: typeof financial.swiftCode === "string" ? financial.swiftCode : "",
    },
    directors: asArray(registration.directors),
    tradeReferences: asArray(registration.tradeReferences),
    status: registration.status,
    rejectionReason: registration.rejectionReason || "",
    assignedPicId: registration.assignedPicId || "",
    onboardingStatus: registration.onboardingStatus || "PENDING",
    documentStatus: registration.documentStatus || "INCOMPLETE",
    bdRemarks: registration.bdRemarks || "",
    createdCustomer: registration.createdCustomer,
    aiConfidence:
      latestBdDoc?.aiConfidence ??
      (typeof financial.aiConfidence === "number" ? financial.aiConfidence : null),
    aiWarnings: Array.isArray(financial.aiWarnings)
      ? (financial.aiWarnings as string[])
      : [],
    createdAt: registration.createdAt.toISOString().slice(0, 10),
  }

  return (
    <main className="mx-auto w-full max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8">
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link
            href="/business-development/customers?tab=ONBOARDING"
            className="inline-flex items-center gap-1.5 text-xs font-black text-teal-700 hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Customer Filing &amp; Onboarding
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-black tracking-tight text-slate-950">
              {registration.companyName}
            </h1>
            <span className="rounded-lg bg-cyan-50 px-2.5 py-1 font-mono text-xs font-black text-cyan-800">
              {registration.registrationNo}
            </span>
            <span
              className={`rounded-full px-3 py-1 text-[11px] font-black uppercase ${
                registration.status === "APPROVED"
                  ? "bg-emerald-100 text-emerald-800"
                  : registration.status === "REJECTED"
                    ? "bg-rose-100 text-rose-800"
                    : "bg-amber-100 text-amber-800"
              }`}
            >
              {registration.status}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Submitted {registration.createdAt.toISOString().slice(0, 10)} · Review AI-extracted customer details against the PDF before saving or approving into Customer Master.
          </p>
        </div>
      </div>

      <BdCustomerOnboardingReview
        initialData={initialData}
        previewDocs={previewDocs}
        initialDuplicateCustomers={duplicateMatches.customers}
        initialDuplicateRegistrations={duplicateMatches.registrations}
        staffOptions={staffUsers.map((u) => ({
          id: u.id,
          name: u.name,
          unitName: u.unit?.name || "",
        }))}
        canApprove={canApproveBdCustomerRegistration(access)}
        hasR2Pdf={Boolean(latestBdDoc?.r2ObjectKey)}
      />
    </main>
  )
}
