"use client"

import { useState } from "react"
import { useForm } from "react-hook-form"
import { processGoodsReturn } from "@/app/actions/warehouse"
import { Loader2, AlertTriangle, CheckCircle2, Save } from "lucide-react"
import { GenericSignatureModal } from "@/components/forms/GenericSignatureModal"
import { WAREHOUSE_SKU_ORDER, WAREHOUSE_SKU_SPECS } from "@/lib/warehouse/stockUnits"

export function ReturnForm({
  doOrder,
  userId,
  userName,
}: {
  doOrder: any | null
  userId: string
  userName: string
}) {
  const [loading, setLoading] = useState(false)
  const [isSignModalOpen, setIsSignModalOpen] = useState(false)
  const [pendingFormData, setPendingFormData] = useState<any>(null)

  const { register, handleSubmit, watch } = useForm({
    defaultValues: {
      returnDate: new Date().toISOString().slice(0, 10),
      customerName: doOrder?.destination || "",
      sku: "",
      batchNumber: "",
      qtyReturned: 0,
      qtyLooseBottles: 0,
      reason: "WRONG_PO" as "DAMAGE" | "WRONG_PO" | "DELIVERY_FAIL",
      remarks: "",
      handlingMode: "QUARANTINE" as "QUARANTINE" | "DIRECT_RESTOCK",
    },
  })

  const watchSku = watch("sku")
  const watchBatch = watch("batchNumber")
  const watchHandling = watch("handlingMode")

  const availableBatchesForSku =
    doOrder && watchSku ? doOrder.items.filter((item: any) => item.sku === watchSku) : []

  const selectedItem = availableBatchesForSku.find((i: any) => i.batchNumber === watchBatch)
  const maxAllowed = selectedItem ? selectedItem.qtySent : undefined

  const uniqueSkus = doOrder
    ? (Array.from(new Set(doOrder.items.map((item: any) => item.sku))) as string[])
    : [...WAREHOUSE_SKU_ORDER]

  const packSize =
    watchSku && watchSku in WAREHOUSE_SKU_SPECS
      ? WAREHOUSE_SKU_SPECS[watchSku as keyof typeof WAREHOUSE_SKU_SPECS].bottlesPerCarton
      : 24

  const submitReturn = async (data: any, signature?: string) => {
    setLoading(true)
    const result = await processGoodsReturn(
      doOrder?.id || null,
      data.sku,
      data.batchNumber,
      Number(data.qtyReturned) || 0,
      data.reason,
      {
        qtyLooseBottles: Number(data.qtyLooseBottles) || 0,
        customerName: data.customerName || doOrder?.destination || null,
        remarks: data.remarks || null,
        returnDate: data.returnDate,
        restockImmediately: data.handlingMode === "DIRECT_RESTOCK",
        signature: signature || null,
        staffName: userName,
      }
    )

    if (result.success) {
      alert(
        data.handlingMode === "DIRECT_RESTOCK"
          ? "Customer return restocked immediately and posted as Stock IN to the Warehouse Ledger!"
          : "Customer return logged to Quarantine successfully!"
      )
      window.location.href = "/forms/warehouse/quarantine"
    } else {
      alert("Error logging return: " + result.error)
      setLoading(false)
    }
  }

  const onSubmit = async (data: any) => {
    const cartons = Number(data.qtyReturned) || 0
    const loose = Number(data.qtyLooseBottles) || 0
    if (cartons <= 0 && loose <= 0) {
      alert("Please enter at least 1 carton or 1 loose bottle.")
      return
    }
    if (data.handlingMode === "DIRECT_RESTOCK") {
      setPendingFormData(data)
      setIsSignModalOpen(true)
      return
    }
    await submitReturn(data)
  }

  const handleSignatureConfirm = async (sigData: string) => {
    setIsSignModalOpen(false)
    if (pendingFormData) {
      await submitReturn(pendingFormData, sigData)
      setPendingFormData(null)
    }
  }

  return (
    <>
      <form
        onSubmit={handleSubmit(onSubmit)}
        className="bg-white p-6 border-2 border-black rounded-xl shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] space-y-6"
      >
        {doOrder ? (
          <div className="bg-gray-100 p-4 border-2 border-gray-200 rounded">
            <h3 className="font-black mb-2 uppercase text-gray-700 text-sm">Linked DO Information</h3>
            <div className="grid grid-cols-2 gap-4 text-sm font-bold">
              <p>
                DO NUMBER: <span className="text-blue-700">{doOrder.doNumber}</span>
              </p>
              <p>DESTINATION: {doOrder.destination}</p>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-black uppercase tracking-wider mb-2">
                Return Date
              </label>
              <input
                type="date"
                {...register("returnDate", { required: true })}
                className="w-full border-2 border-black p-3 font-bold rounded"
              />
            </div>
            <div>
              <label className="block text-xs font-black uppercase tracking-wider mb-2">
                Customer / Source Name
              </label>
              <input
                type="text"
                placeholder="e.g. MYNEWS / MYDIN / PETROMART"
                {...register("customerName", { required: true })}
                className="w-full border-2 border-black p-3 font-bold uppercase rounded"
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-black uppercase tracking-wider mb-2">SKU</label>
            <select
              {...register("sku", { required: true })}
              className="w-full border-2 border-black p-3 font-bold rounded bg-white"
            >
              <option value="">-- Choose SKU --</option>
              {uniqueSkus.map((sku) => (
                <option key={sku} value={sku}>
                  {WAREHOUSE_SKU_SPECS[sku as keyof typeof WAREHOUSE_SKU_SPECS]?.displayLabel || sku}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-black uppercase tracking-wider mb-2">Batch No</label>
            {doOrder ? (
              <select
                {...register("batchNumber", { required: true })}
                disabled={!watchSku}
                className="w-full border-2 border-black p-3 font-bold rounded bg-white disabled:bg-gray-100"
              >
                <option value="">-- Choose Batch --</option>
                {availableBatchesForSku.map((item: any) => (
                  <option key={item.id} value={item.batchNumber}>
                    Batch: {item.batchNumber} (Sent: {item.qtySent} ctn)
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                placeholder="e.g. 013226-02"
                {...register("batchNumber", { required: true })}
                className="w-full border-2 border-black p-3 font-bold uppercase rounded"
              />
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-black uppercase tracking-wider mb-2">
              Cartons Returned
            </label>
            <input
              type="number"
              min="0"
              max={maxAllowed}
              {...register("qtyReturned")}
              className="w-full border-2 border-black p-3 font-bold rounded"
            />
            {maxAllowed !== undefined && (
              <p className="text-xs font-bold text-gray-500 mt-1">Max DO cartons: {maxAllowed}</p>
            )}
          </div>
          <div>
            <label className="block text-xs font-black uppercase tracking-wider mb-2">
              + Loose Bottles (0–{packSize - 1})
            </label>
            <input
              type="number"
              min="0"
              max={packSize - 1}
              {...register("qtyLooseBottles")}
              className="w-full border-2 border-gray-400 p-3 font-bold rounded"
            />
          </div>
          <div>
            <label className="block text-xs font-black uppercase tracking-wider mb-2">Reason</label>
            <select
              {...register("reason", { required: true })}
              className="w-full border-2 border-black p-3 font-bold rounded bg-white"
            >
              <option value="WRONG_PO">Wrong PO / Customer Return</option>
              <option value="DELIVERY_FAIL">Delivery Failed / Rejected</option>
              <option value="DAMAGE">Damaged Goods</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-black uppercase tracking-wider mb-2">
            Remarks (for Balancing Report)
          </label>
          <input
            type="text"
            placeholder="e.g. WAREHOUSE (RETURN MYNEWS)"
            {...register("remarks")}
            className="w-full border-2 border-gray-300 p-3 font-bold rounded focus:border-black outline-none"
          />
        </div>

        {/* Quarantine vs Direct Restock Selection */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
          <label
            className={`cursor-pointer border-2 rounded-xl p-4 transition ${
              watchHandling === "QUARANTINE"
                ? "border-red-600 bg-red-50"
                : "border-gray-200 hover:border-gray-400"
            }`}
          >
            <input type="radio" value="QUARANTINE" {...register("handlingMode")} className="mr-2" />
            <span className="font-black text-sm uppercase text-red-800">Send to Quarantine First</span>
            <p className="text-xs text-gray-600 mt-1">
              Does not add to sellable stock yet. QC/Warehouse can inspect and restock later.
            </p>
          </label>

          <label
            className={`cursor-pointer border-2 rounded-xl p-4 transition ${
              watchHandling === "DIRECT_RESTOCK"
                ? "border-emerald-600 bg-emerald-50"
                : "border-gray-200 hover:border-gray-400"
            }`}
          >
            <input type="radio" value="DIRECT_RESTOCK" {...register("handlingMode")} className="mr-2" />
            <span className="font-black text-sm uppercase text-emerald-800">
              Direct Restock to Stock IN Ledger
            </span>
            <p className="text-xs text-gray-600 mt-1">
              Goods verified sellable. Requires signature & immediately posts Stock IN (`RETURN`).
            </p>
          </label>
        </div>

        <button
          type="submit"
          disabled={loading}
          className={`w-full mt-4 flex items-center justify-center text-white font-black py-4 px-6 text-lg tracking-wide uppercase transition-all shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] hover:shadow-none hover:translate-y-[4px] hover:translate-x-[4px] rounded-xl disabled:opacity-50 ${
            watchHandling === "DIRECT_RESTOCK"
              ? "bg-emerald-600 hover:bg-emerald-700"
              : "bg-red-600 hover:bg-red-700"
          }`}
        >
          {loading ? (
            <Loader2 className="w-6 h-6 mr-2 animate-spin" />
          ) : watchHandling === "DIRECT_RESTOCK" ? (
            <CheckCircle2 className="w-6 h-6 mr-2" />
          ) : (
            <AlertTriangle className="w-6 h-6 mr-2" />
          )}
          {loading
            ? "Processing..."
            : watchHandling === "DIRECT_RESTOCK"
              ? "Sign & Direct Restock (Stock IN)"
              : "Log to Quarantine"}
        </button>
      </form>

      {isSignModalOpen && (
        <GenericSignatureModal
          isOpen={isSignModalOpen}
          onClose={() => {
            setIsSignModalOpen(false)
            setPendingFormData(null)
          }}
          onConfirm={handleSignatureConfirm}
          userName={userName}
          role="Warehouse Staff"
          title="Approve Direct Restock (Customer Return IN)"
        />
      )}
    </>
  )
}
