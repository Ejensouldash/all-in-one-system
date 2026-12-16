import { auth } from "@/auth"
import { redirect } from "next/navigation"
import { getAvailableInventory, getOpenSalesOrdersForDispatch } from "@/app/actions/warehouse"
import { CreateDOForm } from "./CreateDOForm"
import { ArrowLeft } from "lucide-react"
import Link from "next/link"

export default async function NewDistributionOrderPage() {
  const session = await auth()
  if (!session) redirect("/login")
  const user = session.user as any

  const [availableInventory, openSalesOrders] = await Promise.all([
    getAvailableInventory(),
    getOpenSalesOrdersForDispatch(),
  ])

  const serializedSalesOrders = openSalesOrders.map((so) => ({
    id: so.id,
    internalSoNo: so.internalSoNo,
    poNumber: so.poNumber,
    customerName: so.customer.legalName,
    items: so.items.map((item) => ({
      sku: item.sku,
      description: item.descriptionSnapshot,
      qtyOrdered: Number(item.qtyOrdered),
      qtyDelivered: Number(item.qtyDelivered),
    })),
  }))

  return (
    <div className="max-w-4xl">
      <Link
        href="/forms/warehouse/distribution"
        className="inline-flex items-center text-sm font-black uppercase tracking-wider border-2 border-black px-4 py-2 mb-6 hover:bg-black hover:text-white transition-all shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] hover:shadow-none hover:translate-y-[2px] hover:translate-x-[2px]"
      >
        <ArrowLeft className="h-4 w-4 mr-2" /> Back to DO List
      </Link>

      <div className="bg-white border-4 border-black p-4 sm:p-10 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] sm:shadow-[8px_8px_0px_0px_rgba(0,0,0,1)] relative">
        <div className="absolute -top-4 -right-2 sm:-right-4 bg-yellow-400 border-4 border-black px-2 sm:px-4 py-1 sm:py-2 rotate-3 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] z-10">
          <span className="font-black uppercase tracking-widest text-[10px] sm:text-sm">Transfer Out</span>
        </div>

        <h2 className="text-xl sm:text-3xl font-black uppercase tracking-tight mb-6 sm:mb-8 pr-16 sm:pr-0">
          Create Distribution Order
        </h2>

        <CreateDOForm
          availableInventory={availableInventory}
          openSalesOrders={serializedSalesOrders}
          userId={user.id}
        />
      </div>
    </div>
  )
}
