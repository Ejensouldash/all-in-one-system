import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { redirect } from "next/navigation"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { ReturnForm } from "./ReturnForm"

export default async function NewReturnPage({
  searchParams,
}: {
  searchParams: Promise<{ doId?: string }>
}) {
  const session = await auth()
  if (!session) redirect("/login")
  const user = session.user as any

  const { doId } = await searchParams
  let doOrder = null
  if (doId) {
    doOrder = await prisma.distributionOrder.findUnique({
      where: { id: doId },
      include: { items: true },
    })
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <Link
        href="/forms/warehouse/quarantine"
        className="inline-flex items-center text-xs font-black uppercase tracking-wider border-2 border-black px-3 py-1.5 hover:bg-black hover:text-white transition"
      >
        <ArrowLeft className="w-4 h-4 mr-1.5" /> Back to Quarantine / Returns
      </Link>

      <div>
        <h2 className="text-2xl font-black uppercase tracking-tighter">Log Customer Return / Goods In</h2>
        <p className="text-sm font-medium text-gray-500 mt-1">
          {doOrder
            ? `Linked to DO ${doOrder.doNumber} (${doOrder.destination})`
            : "Standalone Customer Return (no DO required — e.g. RETURN MYNEWS or previous delivery return)."}
        </p>
      </div>

      <ReturnForm
        doOrder={doOrder}
        userId={user.id}
        userName={user.name || "Warehouse Staff"}
      />
    </div>
  )
}
