"use client"

import { useState } from "react"
import { useForm, useFieldArray } from "react-hook-form"
import { createDistributionOrder } from "@/app/actions/warehouse"
import { Loader2, Plus, Trash2, Save, FileText, Truck, QrCode, Link2 } from "lucide-react"
import { SearchableSelect } from "@/components/forms/SearchableSelect"
import { GMPHeader } from "@/components/GMPHeader"
import { QRScannerModal } from "@/components/forms/QRScannerModal"
import { formatStockQty, getBottlesPerCarton, toTotalBottles } from "@/lib/warehouse/stockUnits"

const DISTRIBUTION_METHODS = [
  "Logistic",
  "SPX",
  "JNT",
  "NinjaVan",
  "CityLink",
  "Direct Customer",
  "Pickup",
  "Sponsorship",
  "Staff Purchase",
  "QC Sample",
  "Replacement",
  "Damage Write-Off",
]

const MOVEMENT_CATEGORIES = [
  { value: "SALES_DELIVERY_OUT", label: "Customer Delivery (Sales)" },
  { value: "COURIER_OUT", label: "Courier / E-Commerce (Shopee/NinjaVan/JNT)" },
  { value: "SELF_PICKUP_OUT", label: "Self Pickup" },
  { value: "STAFF_PURCHASE_OUT", label: "Staff Purchase (Non-SO)" },
  { value: "QC_SAMPLE_OUT", label: "QC / Retention Sample (Non-SO)" },
  { value: "SPONSORSHIP_OUT", label: "Sponsorship / Event / Tahfiz (Non-SO)" },
  { value: "REPLACEMENT_OUT", label: "Customer Replacement (Non-SO)" },
  { value: "DAMAGE_WRITEOFF_OUT", label: "Damage / Write-Off (Non-SO)" },
]

const DELIVERY_TYPES = [
  { value: "DELIVERY", label: "DELIVERY (Lorry / Transport)" },
  { value: "PICKUP", label: "PICKUP (Self-Collect)" },
  { value: "COURIER", label: "COURIER (Shopee / JNT / NinjaVan)" },
  { value: "INTERNAL", label: "INTERNAL (Staff / QC / Write-Off)" },
]

const SKU_CONFIG = [
  { id: "p425_24", label: "BUBBLES O2 425 ML x 24", packSize: 24 },
  { id: "p425_6", label: "BUBBLES O2 425 ML x 6", packSize: 6 },
  { id: "p800_12", label: "BUBBLES O2 800 ML x 12", packSize: 12 },
  { id: "p800_20", label: "BUBBLES O2 800 ML x 20", packSize: 20 },
]

type OpenSalesOrderOption = {
  id: string
  internalSoNo: string
  poNumber: string | null
  customerName: string
  items: Array<{ sku: string | null; description: string; qtyOrdered: number; qtyDelivered: number }>
}

export function CreateDOForm({
  availableInventory,
  openSalesOrders = [],
  userId,
}: {
  availableInventory: any[]
  openSalesOrders?: OpenSalesOrderOption[]
  userId: string
}) {
  const [loading, setLoading] = useState(false)
  const [isScannerOpen, setIsScannerOpen] = useState(false)
  const [selectedSoHint, setSelectedSoHint] = useState<OpenSalesOrderOption | null>(null)

  const { register, control, handleSubmit, watch, setValue, getValues } = useForm<any>({
    defaultValues: {
      distributionDate: new Date().toISOString().slice(0, 10),
      destination: "",
      distributionMethod: "Logistic",
      movementCategory: "SALES_DELIVERY_OUT",
      deliveryType: "DELIVERY",
      salesOrderId: "",
      sponsorshipDetails: "",
      vehicleNo: "",
      driverName: "",
      items: SKU_CONFIG.map((sku) => ({ sku: sku.id, batches: [] })),
    },
  })

  const batches0 = useFieldArray({ control, name: "items.0.batches" })
  const batches1 = useFieldArray({ control, name: "items.1.batches" })
  const batches2 = useFieldArray({ control, name: "items.2.batches" })
  const batches3 = useFieldArray({ control, name: "items.3.batches" })
  const fieldArrays = [batches0, batches1, batches2, batches3]

  const watchMethod = watch("distributionMethod")
  const watchItems = watch("items")
  const watchCategory = watch("movementCategory")

  const handleMethodChange = (method: string) => {
    setValue("distributionMethod", method)
    if (method === "Pickup") {
      setValue("deliveryType", "PICKUP")
      setValue("movementCategory", "SELF_PICKUP_OUT")
    } else if (["SPX", "JNT", "NinjaVan", "CityLink"].includes(method)) {
      setValue("deliveryType", "COURIER")
      setValue("movementCategory", "COURIER_OUT")
    } else if (method === "Sponsorship") {
      setValue("deliveryType", "DELIVERY")
      setValue("movementCategory", "SPONSORSHIP_OUT")
    } else if (method === "Staff Purchase") {
      setValue("deliveryType", "INTERNAL")
      setValue("movementCategory", "STAFF_PURCHASE_OUT")
    } else if (method === "QC Sample") {
      setValue("deliveryType", "INTERNAL")
      setValue("movementCategory", "QC_SAMPLE_OUT")
    } else if (method === "Replacement") {
      setValue("deliveryType", "DELIVERY")
      setValue("movementCategory", "REPLACEMENT_OUT")
    } else if (method === "Damage Write-Off") {
      setValue("deliveryType", "INTERNAL")
      setValue("movementCategory", "DAMAGE_WRITEOFF_OUT")
    } else {
      setValue("deliveryType", "DELIVERY")
      setValue("movementCategory", "SALES_DELIVERY_OUT")
    }
  }

  const handleSalesOrderSelect = (soId: string) => {
    setValue("salesOrderId", soId)
    const found = openSalesOrders.find((so) => so.id === soId) || null
    setSelectedSoHint(found)
    if (found && !getValues("destination")) {
      setValue("destination", found.customerName)
    }
  }

  const handleScan = (decodedText: string) => {
    let scannedBatch = ""
    let scannedSku = ""
    const text = decodedText.trim()

    if (text.startsWith("{") && text.endsWith("}")) {
      try {
        const parsed = JSON.parse(text)
        if (parsed.batch) scannedBatch = String(parsed.batch).trim()
        if (parsed.sku) scannedSku = String(parsed.sku).trim()
      } catch {
        // ignore
      }
    }

    if (!scannedBatch && (text.includes("batch=") || text.includes("?"))) {
      try {
        const dummyUrl = text.startsWith("http")
          ? text
          : `http://localhost/${text.startsWith("?") ? text : "?" + text}`
        const urlObj = new URL(dummyUrl)
        const bParam = urlObj.searchParams.get("batch")
        const sParam = urlObj.searchParams.get("sku")
        if (bParam) scannedBatch = bParam.trim()
        if (sParam) scannedSku = sParam.trim()
      } catch {
        // ignore
      }
    }

    if (!scannedBatch) scannedBatch = text
    if (!scannedBatch) {
      alert("Unable to read batch number from scanned QR code.")
      setIsScannerOpen(false)
      return
    }

    let matchingBatches = availableInventory.filter(
      (b: any) => b.batchNumber.trim().toUpperCase() === scannedBatch.toUpperCase()
    )
    if (scannedSku && matchingBatches.length > 0) {
      const exactSkuMatches = matchingBatches.filter(
        (b: any) => b.sku.trim().toLowerCase() === scannedSku.toLowerCase()
      )
      if (exactSkuMatches.length > 0) matchingBatches = exactSkuMatches
    }

    if (matchingBatches.length === 0) {
      alert(`Batch ${scannedBatch} not found in active inventory!`)
      setIsScannerOpen(false)
      return
    }

    const batchData = matchingBatches[0]
    const skuIndex = SKU_CONFIG.findIndex((s) => s.id === batchData.sku)
    if (skuIndex === -1) {
      alert(`SKU ${batchData.sku} is not configured in this form.`)
      setIsScannerOpen(false)
      return
    }

    const currentBatches = getValues(`items.${skuIndex}.batches`) || []
    if (currentBatches.some((b: any) => b.batchNumber.toUpperCase() === batchData.batchNumber.toUpperCase())) {
      alert(`Batch ${batchData.batchNumber} (${SKU_CONFIG[skuIndex].label}) is already added!`)
      setIsScannerOpen(false)
      return
    }

    fieldArrays[skuIndex].append({ batchNumber: batchData.batchNumber, qtySent: "", qtyLooseBottles: 0 })
    alert(`Batch ${batchData.batchNumber} added under ${SKU_CONFIG[skuIndex].label}! Please enter quantity.`)
    setIsScannerOpen(false)
  }

  const onSubmit = async (data: any) => {
    setLoading(true)

    const formattedItems: any[] = []
    for (const skuGroup of data.items) {
      if (skuGroup.batches) {
        for (const batch of skuGroup.batches) {
          const cartons = Number(batch.qtySent) || 0
          const loose = Number(batch.qtyLooseBottles) || 0
          if (batch.batchNumber && (cartons > 0 || loose > 0)) {
            formattedItems.push({
              sku: skuGroup.sku,
              batchNumber: batch.batchNumber,
              qtySent: cartons,
              qtyLooseBottles: loose,
            })
          }
        }
      }
    }

    if (formattedItems.length === 0) {
      alert("Please add at least one batch with quantity > 0 (cartons or loose bottles).")
      setLoading(false)
      return
    }

    const payload = {
      distributionDate: data.distributionDate,
      destination: data.destination,
      distributionMethod: data.distributionMethod,
      movementCategory: data.movementCategory,
      deliveryType: data.deliveryType,
      salesOrderId: data.salesOrderId || null,
      sponsorshipDetails:
        data.distributionMethod === "Sponsorship" || data.movementCategory === "SPONSORSHIP_OUT"
          ? data.sponsorshipDetails
          : null,
      vehicleNo: data.vehicleNo || null,
      driverName: data.driverName || null,
      createdById: userId,
      items: formattedItems,
    }

    const result = await createDistributionOrder(payload as any)
    if (result.success) {
      alert("Distribution Order created, stock deducted, and Stock OUT posted to Ledger!")
      window.location.href = "/forms/warehouse/distribution"
    } else {
      alert("Error: " + result.error)
      setLoading(false)
    }
  }

  return (
    <div className="w-full">
      <GMPHeader />
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-8">
        {/* SECTION A: DELIVERY INFO */}
        <div className="bg-white p-6 border-2 border-black rounded-xl shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]">
          <h2 className="text-xl font-black uppercase tracking-tight mb-6 flex items-center border-b-2 border-black pb-3">
            <Truck className="mr-3 w-6 h-6" /> 1. Delivery Information
          </h2>

          {/* Optional Sales Order Pre-fill (Never Required) */}
          {openSalesOrders.length > 0 && (
            <div className="mb-6 rounded-lg border-2 border-dashed border-cyan-300 bg-cyan-50/60 p-4">
              <label className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-cyan-900 mb-2">
                <Link2 className="w-4 h-4" /> Link to Sales Order (Optional — Leave Blank if No SO)
              </label>
              <select
                value={watch("salesOrderId")}
                onChange={(e) => handleSalesOrderSelect(e.target.value)}
                className="w-full border-2 border-cyan-400 bg-white p-2.5 text-sm font-bold rounded outline-none focus:border-cyan-700"
              >
                <option value="">-- Direct Dispatch (No Sales Order) --</option>
                {openSalesOrders.map((so) => (
                  <option key={so.id} value={so.id}>
                    {so.internalSoNo} | {so.customerName}
                    {so.poNumber ? ` (PO: ${so.poNumber})` : ""}
                  </option>
                ))}
              </select>
              {selectedSoHint && (
                <div className="mt-2 text-xs font-bold text-cyan-800 space-y-1">
                  <p>Ordered items on {selectedSoHint.internalSoNo}:</p>
                  <div className="flex flex-wrap gap-2">
                    {selectedSoHint.items.map((it, idx) => (
                      <span key={idx} className="rounded bg-white border border-cyan-200 px-2 py-0.5">
                        {it.sku || it.description}: {Math.max(0, it.qtyOrdered - it.qtyDelivered)} remaining (of{" "}
                        {it.qtyOrdered})
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label className="block text-xs font-black uppercase tracking-wider mb-2">Transfer Date</label>
              <input
                type="date"
                {...register("distributionDate", { required: true })}
                className="w-full border-2 border-black p-3 font-bold focus:outline-none focus:ring-2 focus:ring-black bg-gray-50 rounded"
              />
            </div>
            <div>
              <label className="block text-xs font-black uppercase tracking-wider mb-2">
                Transfer To (Customer / Destination / Remarks)
              </label>
              <input
                type="text"
                placeholder="e.g. MYDIN / SHOPEE / STAFF PURCHASE"
                {...register("destination", { required: true })}
                className="w-full border-2 border-black p-3 font-bold focus:outline-none focus:ring-2 focus:ring-black rounded"
              />
            </div>

            <div>
              <label className="block text-xs font-black uppercase tracking-wider mb-2">Distribution Method</label>
              <select
                value={watchMethod}
                onChange={(e) => handleMethodChange(e.target.value)}
                className="w-full border-2 border-black p-3 font-bold focus:outline-none focus:ring-2 focus:ring-black bg-white rounded"
              >
                {DISTRIBUTION_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-black uppercase tracking-wider mb-2">Delivery Type</label>
              <select
                {...register("deliveryType")}
                className="w-full border-2 border-black p-3 font-bold focus:outline-none focus:ring-2 focus:ring-black bg-white rounded"
              >
                {DELIVERY_TYPES.map((dt) => (
                  <option key={dt.value} value={dt.value}>
                    {dt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-black uppercase tracking-wider mb-2">
                Ledger Movement Category
              </label>
              <select
                {...register("movementCategory")}
                className="w-full border-2 border-black p-3 font-bold focus:outline-none focus:ring-2 focus:ring-black bg-white rounded"
              >
                {MOVEMENT_CATEGORIES.map((cat) => (
                  <option key={cat.value} value={cat.value}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>

            {(watchMethod === "Sponsorship" || watchCategory === "SPONSORSHIP_OUT") && (
              <div className="md:col-span-2">
                <label className="block text-xs font-black uppercase tracking-wider mb-2 text-indigo-700">
                  Sponsor / Event Details
                </label>
                <input
                  type="text"
                  placeholder="e.g. Majlis Sukan Negara / Tahfiz"
                  {...register("sponsorshipDetails")}
                  className="w-full border-2 border-indigo-400 bg-indigo-50 p-3 font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500 rounded"
                />
              </div>
            )}

            <div className="md:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-xs font-black uppercase tracking-wider mb-2 text-gray-500">
                  Lorry / Vehicle Plate No (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. VDP9012"
                  {...register("vehicleNo")}
                  className="w-full border-2 border-gray-300 p-3 font-bold uppercase focus:outline-none focus:border-black rounded"
                />
              </div>
              <div>
                <label className="block text-xs font-black uppercase tracking-wider mb-2 text-gray-500">
                  Driver Name (Optional)
                </label>
                <input
                  type="text"
                  placeholder="Name"
                  {...register("driverName")}
                  className="w-full border-2 border-gray-300 p-3 font-bold focus:outline-none focus:border-black rounded"
                />
              </div>
            </div>
          </div>
        </div>

        {/* SECTION B: ITEM SELECTION */}
        <div className="bg-white p-6 border-2 border-black rounded-xl shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]">
          <div className="flex justify-between items-end border-b-2 border-black pb-3 mb-6">
            <div>
              <h2 className="text-xl font-black uppercase tracking-tight flex items-center">
                <FileText className="mr-3 w-6 h-6" /> 2. Items & Batch Selection
              </h2>
              <p className="text-xs font-bold text-gray-500 mt-1">
                Supports both full cartons and loose bottles (e.g. 15 ctn + 18 btl, or 3 btl only).
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsScannerOpen(true)}
              className="flex items-center bg-indigo-600 text-white px-4 py-2 font-black uppercase text-sm rounded border-2 border-indigo-900 shadow-[2px_2px_0px_0px_rgba(30,27,75,1)] hover:shadow-none hover:translate-y-[2px] hover:translate-x-[2px] transition-all"
            >
              <QrCode className="w-5 h-5 mr-2" /> Scan QR
            </button>
          </div>

          <div className="space-y-6">
            {SKU_CONFIG.map((skuConf, skuIndex) => (
              <div key={skuConf.id} className="border-2 border-gray-200 rounded-xl overflow-hidden">
                <div className="bg-gray-100 p-4 border-b-2 border-gray-200 flex justify-between items-center">
                  <h3 className="font-black text-lg tracking-tight uppercase text-gray-800">{skuConf.label}</h3>
                  <span className="text-xs font-black uppercase text-gray-500">
                    {skuConf.packSize} btl / carton
                  </span>
                </div>
                <div className="p-4 bg-white">
                  <BatchRows
                    skuId={skuConf.id}
                    packSize={skuConf.packSize}
                    skuIndex={skuIndex}
                    register={register}
                    watchItems={watchItems}
                    availableInventory={availableInventory}
                    fieldArray={fieldArrays[skuIndex]}
                    setValue={setValue}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full flex items-center justify-center bg-black hover:bg-gray-800 text-white font-black py-5 px-6 text-xl tracking-wide uppercase transition-all shadow-[6px_6px_0px_0px_rgba(0,0,0,1)] hover:shadow-none hover:translate-y-[6px] hover:translate-x-[6px] rounded-xl disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {loading ? <Loader2 className="w-6 h-6 mr-2 animate-spin" /> : <Save className="w-6 h-6 mr-2" />}
          {loading ? "Processing..." : "Generate Distribution Order (DO)"}
        </button>
      </form>

      <QRScannerModal
        isOpen={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
        onScan={handleScan}
      />
    </div>
  )
}

function BatchRows({
  skuId,
  packSize,
  skuIndex,
  register,
  watchItems,
  availableInventory,
  fieldArray,
  setValue,
}: any) {
  const { fields, remove, append } = fieldArray
  const availableBatchesForSku = availableInventory.filter((inv: any) => inv.sku === skuId)

  if (availableBatchesForSku.length === 0) {
    return (
      <div className="text-center py-4 px-2">
        <p className="text-sm font-bold text-gray-400 uppercase">Out of Stock</p>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {fields.length === 0 && (
        <div className="text-center py-2">
          <p className="text-sm font-medium text-gray-500 mb-3">No batches selected.</p>
        </div>
      )}

      {fields.map((field: any, batchIndex: number) => {
        const currentBatchNo = watchItems[skuIndex]?.batches?.[batchIndex]?.batchNumber
        const currentBatch = availableBatchesForSku.find((b: any) => b.batchNumber === currentBatchNo)
        const maxBottles = currentBatch
          ? currentBatch.availableBottles ?? currentBatch.availableBalance * getBottlesPerCarton(skuId)
          : 0
        const currentCartons = Number(watchItems[skuIndex]?.batches?.[batchIndex]?.qtySent) || 0
        const currentLoose = Number(watchItems[skuIndex]?.batches?.[batchIndex]?.qtyLooseBottles) || 0
        const requestedBottles = toTotalBottles(skuId, currentCartons, currentLoose).totalBottles
        const isError = currentBatch && requestedBottles > maxBottles

        return (
          <div
            key={field.id}
            className="flex flex-col sm:flex-row gap-3 items-start sm:items-center bg-gray-50 p-3 rounded border border-gray-200"
          >
            <div className="flex-1 w-full">
              <label className="block sm:hidden text-[10px] font-black uppercase text-gray-500 mb-1">
                Select Batch
              </label>
              <input
                type="hidden"
                {...register(`items.${skuIndex}.batches.${batchIndex}.batchNumber`, { required: true })}
              />
              <SearchableSelect
                value={currentBatchNo || ""}
                onChange={(val) => setValue(`items.${skuIndex}.batches.${batchIndex}.batchNumber`, val)}
                options={availableBatchesForSku.map((inv: any) => ({
                  value: inv.batchNumber,
                  label: `Batch: ${inv.batchNumber} (Avail: ${
                    inv.formattedAvailable || formatStockQty(skuId, inv.availableBalance * packSize)
                  })`,
                }))}
                placeholder="-- Choose Batch --"
              />
            </div>

            <div className="w-full sm:w-28 flex-shrink-0">
              <label className="block text-[10px] font-black uppercase text-gray-500 mb-1">Cartons</label>
              <input
                type="number"
                min="0"
                placeholder="0"
                {...register(`items.${skuIndex}.batches.${batchIndex}.qtySent`)}
                className={`w-full border-2 p-2 text-center text-sm font-black outline-none rounded ${
                  isError
                    ? "border-red-500 bg-red-50 text-red-700"
                    : "border-black bg-white text-black focus:ring-1 focus:ring-black"
                }`}
              />
            </div>

            <div className="w-full sm:w-28 flex-shrink-0">
              <label className="block text-[10px] font-black uppercase text-gray-500 mb-1">
                + Loose Btl
              </label>
              <input
                type="number"
                min="0"
                max={packSize - 1}
                placeholder="0"
                {...register(`items.${skuIndex}.batches.${batchIndex}.qtyLooseBottles`)}
                className={`w-full border-2 p-2 text-center text-sm font-black outline-none rounded ${
                  isError
                    ? "border-red-500 bg-red-50 text-red-700"
                    : "border-gray-400 bg-white text-black focus:border-black"
                }`}
              />
            </div>

            <button
              type="button"
              onClick={() => remove(batchIndex)}
              className="mt-4 sm:mt-5 p-2 text-red-600 hover:bg-red-50 rounded border border-red-200"
              title="Remove batch"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        )
      })}

      <button
        type="button"
        onClick={() => append({ batchNumber: "", qtySent: "", qtyLooseBottles: 0 })}
        className="w-full py-2.5 border-2 border-dashed border-gray-300 text-xs font-black uppercase tracking-wider text-gray-600 hover:border-black hover:text-black rounded-lg flex items-center justify-center transition-colors"
      >
        <Plus className="w-4 h-4 mr-1" /> Add Batch
      </button>
    </div>
  )
}
