import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import { redirect } from "next/navigation"
import { AlertOctagon, Plus } from "lucide-react"
import Link from "next/link"
import { RestockButton } from "@/components/forms/RestockButton"
import { formatStockQty, getBottlesPerCarton } from "@/lib/warehouse/stockUnits"

function formatSKU(sku: string) {
  if (!sku) return sku
  return sku.replace("p800_", "800ml x ").replace("p425_", "425ml x ").toUpperCase()
}

export default async function QuarantinePage() {
  const session = await auth()
  if (!session) redirect("/login")

  const returns = await prisma.goodsReturnNote.findMany({
    orderBy: { loggedAt: "desc" },
    include: {
      distributionOrder: true,
    },
  })

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-red-50 border-l-4 border-red-600 p-4 rounded-r-lg">
        <div>
          <h2 className="text-xl font-black uppercase tracking-tight flex items-center text-red-900">
            <AlertOctagon className="w-5 h-5 mr-2 text-red-600" />
            Quarantine & Customer Returns (Reverse Logistics)
          </h2>
          <p className="text-sm font-bold text-red-700 mt-1">
            Log returns with or without a DO (e.g. RETURN MYNEWS). Quarantined goods do not restock until approved.
          </p>
        </div>
        <Link
          href="/forms/warehouse/quarantine/new"
          className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-xs font-black uppercase tracking-wider text-white shadow-sm hover:bg-red-700 transition shrink-0"
        >
          <Plus className="w-4 h-4" />
          Log Customer Return
        </Link>
      </div>

      <div className="bg-white rounded-xl shadow-[4px_4px_0px_0px_rgba(220,38,38,1)] border-2 border-red-600 overflow-x-auto">
        <table className="min-w-full divide-y divide-red-200">
          <thead className="bg-red-50">
            <tr>
              <th scope="col" className="px-6 py-4 text-left text-xs font-black text-red-800 uppercase tracking-wider">
                DO / Customer Ref
              </th>
              <th scope="col" className="px-6 py-4 text-left text-xs font-black text-red-800 uppercase tracking-wider">
                Date Logged
              </th>
              <th scope="col" className="px-6 py-4 text-left text-xs font-black text-red-800 uppercase tracking-wider">
                SKU / Batch
              </th>
              <th scope="col" className="px-6 py-4 text-center text-xs font-black text-red-800 uppercase tracking-wider">
                Qty Returned
              </th>
              <th scope="col" className="px-6 py-4 text-left text-xs font-black text-red-800 uppercase tracking-wider">
                Reason / Remarks
              </th>
              <th scope="col" className="px-6 py-4 text-center text-xs font-black text-red-800 uppercase tracking-wider">
                Status
              </th>
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-red-100">
            {returns.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-6 py-8 text-center text-sm font-medium text-gray-500">
                  No returned goods recorded.
                </td>
              </tr>
            ) : (
              returns.map((ret) => {
                const totalBottles =
                  ret.totalBottles > 0
                    ? ret.totalBottles
                    : ret.qtyReturned * getBottlesPerCarton(ret.sku) + (ret.qtyLooseBottles || 0)

                return (
                  <tr
                    key={ret.id}
                    className={`hover:bg-red-50/50 ${ret.status === "RESTOCKED" ? "opacity-75 bg-gray-50" : ""}`}
                  >
                    <td className="px-6 py-4 whitespace-nowrap">
                      {ret.distributionOrder && ret.distributionOrderId ? (
                        <Link
                          href={`/forms/warehouse/distribution/${ret.distributionOrderId}/pod`}
                          className="font-black text-blue-700 hover:underline block"
                        >
                          {ret.distributionOrder.doNumber}
                        </Link>
                      ) : (
                        <span className="font-black text-gray-900 block">
                          {ret.customerName || "Standalone Return"}
                        </span>
                      )}
                      {ret.distributionOrder && (
                        <span className="text-[11px] font-bold text-gray-500">
                          {ret.distributionOrder.destination}
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-bold text-gray-600">
                      {new Date(ret.loggedAt).toLocaleDateString("en-GB")}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <p className="text-sm font-black text-gray-900">{formatSKU(ret.sku)}</p>
                      <p className="text-[10px] font-bold text-gray-500 uppercase">{ret.batchNumber}</p>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-center text-sm font-black text-red-600">
                      {formatStockQty(ret.sku, totalBottles)}
                    </td>
                    <td className="px-6 py-4 text-sm font-bold text-gray-600">
                      <div>{ret.reason.replace("_", " ")}</div>
                      {ret.remarks && <div className="text-xs text-gray-400 font-medium">{ret.remarks}</div>}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-center">
                      <div className="flex flex-col items-center justify-center">
                        <span
                          className={`px-3 py-1 inline-flex text-[10px] leading-5 font-black uppercase rounded border ${
                            ret.status === "RESTOCKED"
                              ? "border-emerald-500 bg-emerald-100 text-emerald-800"
                              : "border-red-500 bg-red-100 text-red-800 animate-pulse"
                          }`}
                        >
                          {ret.status}
                        </span>
                        {ret.status === "QUARANTINE" && (
                          <RestockButton
                            returnId={ret.id}
                            userName={session.user?.name || "Warehouse Staff"}
                          />
                        )}
                        {ret.status === "RESTOCKED" && ret.restockedAt && (
                          <span className="text-[10px] font-bold text-emerald-600 mt-1">
                            by {ret.restockedBy} on {new Date(ret.restockedAt).toLocaleDateString("en-GB")}
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
