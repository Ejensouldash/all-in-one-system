import { redirect } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import {
  canAccessBdPoSubmission,
  canManageBdPoSubmissions,
  canSubmitBdPo,
  canUploadBdSo,
} from "@/lib/business-development/access"
import { malaysiaDayKey } from "@/lib/dateTime"
import { SubmitPoClient } from "./SubmitPoClient"

export const metadata = {
  title: "Submit PO — Business Development | Bubbles O2 AIO",
}

export default async function SubmitPoPage() {
  const access = await getAccessInfo()
  if (!access) redirect("/login")
  if (!canAccessBdPoSubmission(access)) redirect("/dashboard")

  const files = await prisma.bdPoSubmission.findMany({
    orderBy: { createdAt: "desc" },
    take: 150,
    select: {
      id: true,
      docType: true,
      category: true,
      destination: true,
      mirroredPath: true,
      fileName: true,
      fileSize: true,
      poNumber: true,
      customerName: true,
      poDate: true,
      totalAmount: true,
      runningNumber: true,
      aiModel: true,
      duplicateOverride: true,
      submittedByName: true,
      syncStatus: true,
      createdAt: true,
    },
  })

  return (
    <main className="mx-auto w-full max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8">
      <header className="mb-5">
        <p className="text-xs font-black uppercase tracking-[0.24em] text-teal-700">
          Business Development • BD Team Purchase Order Submission
        </p>
        <h1 className="mt-1 text-3xl font-black tracking-tight text-slate-950">Submit Purchase Order (PO)</h1>
        <p className="mt-1 text-sm text-slate-500">
          Drop your PO files into Smart AI Scan to auto-read Company Name, PO Number, Date, Category &amp; duplicate checks,
          or follow Step 1 to Step 6 manually into SharePoint (NORMAL ORDER &gt; Documents &gt; PURCHASE ORDER).
        </p>
      </header>
      <SubmitPoClient
        today={malaysiaDayKey(new Date())}
        submitterName={access.name || "Unknown User"}
        canSubmitPo={canSubmitBdPo(access)}
        canUploadSo={canUploadBdSo(access)}
        canManagePo={canManageBdPoSubmissions(access)}
        files={files.map((f) => ({ ...f, createdAt: f.createdAt.toISOString() }))}
      />
    </main>
  )
}
