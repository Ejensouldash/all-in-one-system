"use client"

import { useForm, useFieldArray } from "react-hook-form"
import { Plus, Trash2, Save, ArrowLeft, Truck, Loader2, QrCode, CheckCircle2, AlertTriangle, RefreshCw } from "lucide-react"
import Link from "next/link"
import { getTransferInBatchStock } from "@/app/actions/transferIn"
import { useMemo, useRef, useState } from "react"
import { QRScannerModal } from "@/components/forms/QRScannerModal"
import { isKbpBatchNo } from "@/lib/kbp/batchNumber"
import {
  TRANSFER_IN_STOCK_OUT_FROM,
  batchOptionsForCategory,
  checkTransferInBatches,
  describeBatchIssue,
  drmBatchNoForTransferItem,
  isStockOutCategory,
  stockOutSkuOfRow,
  type TransferInBatchOption,
} from "@/lib/warehouse/transferInBatchRules"

const MULTIPLIERS = {
  BOTTLE_800: [225],
  BOTTLE_425: [181, 162],
  BOX: [1],
  CAP: [4000],
  LABEL: [1],
  CARTON_CAP: [15],
  WRAPPING_HAND: [6],
  WRAPPING_MACHINE: [1],
  TAPE_OPP: [96],
  TAPE_MACHINE: [6],
  MACHINE_STRETCH_FILM: [1]
}

// Batch numbers for BOTTLE and CAP follow a strict 6-digit + dash + 2-digit format.
// LABEL (8STDF-130526) and BOX (230726-80020) use other shapes and must never be masked.
const BATCH_PATTERN = /^\d{6}-\d{2}$/
const needsBatchMask = (category: string) => (category || "").includes("BOTTLE") || category === "CAP"

const maskBatchNo = (raw: string) => {
  const digits = (raw || "").replace(/[^0-9]/g, '')
  return digits.length > 6 ? `${digits.slice(0, 6)}-${digits.slice(6, 8)}` : digits
}

// The inputs carry a Tailwind `uppercase` class, but that is text-transform — display
// only. The value was still stored exactly as typed, so "8-STDF-130526" on screen went
// into the database as "8-stdf-130526". Uppercase the value itself to keep it consistent.
//
// A letter switches the mask off entirely. Legacy BOTTLE/CAP batches are digits only
// (verified against production: 0 of 88 TransferInItem rows carry a letter), so a letter
// can only mean a KBP batch — BM1-425-032126-01, same 032126-01 tail as before with the
// machine and product prefixed. Masking that would strip the letters and reshape the
// leftover digits into 142505-21: meaningless, yet still passing the format check below.
const normaliseBatchNo = (raw: string, category: string) => {
  const upper = (raw || "").toUpperCase()
  if (/[A-Z]/.test(upper)) return upper
  return needsBatchMask(category) ? maskBatchNo(upper) : upper
}

// Which shift a delivery belongs to, read from the time it was RECEIVED.
//
// This must agree with getActiveInventory's own fallback (src/app/actions/dailyReport.ts) — the
// daily report only ever offers a DO whose shift matches the shift being filled, so a DO stamped
// with the wrong one is invisible to production. It used to be defaulted from the clerk's wall
// clock at page load and never revisited, so a morning delivery keyed in after 7pm was saved as PM.
const PM_FROM_HOUR = 19
const AM_FROM_HOUR = 7
const shiftForTime = (time: string) => {
  const hour = parseInt((time || "").split(":")[0], 10)
  if (isNaN(hour)) return "AM"
  return hour >= PM_FROM_HOUR || hour < AM_FROM_HOUR ? "PM" : "AM"
}

const fmtQty = (n: number) => n.toLocaleString("en-MY")

export function TransferInForm({
  userName,
  initialData,
  batchOptions: initialBatchOptions = [],
}: {
  userName: string
  initialData?: any
  /** Box/label batches in live warehouse stock, oldest first (see transferInBatchCheck.ts). */
  batchOptions?: TransferInBatchOption[]
}) {
  const isEditing = !!initialData;
  const [batchOptions, setBatchOptions] = useState<TransferInBatchOption[]>(initialBatchOptions)
  const [isLoadingStock, setIsLoadingStock] = useState(false)
  const reloadBatchStock = async () => {
    setIsLoadingStock(true)
    try {
      const res = await getTransferInBatchStock(initialData?.id)
      if (res.success) setBatchOptions(res.data)
      else alert(`Gagal muat stok warehouse: ${res.error}`)
    } finally {
      setIsLoadingStock(false)
    }
  }
  // An edited box/label row whose batch the warehouse does not hold opens as a typed batch, so its
  // value stays on screen; saving it still needs a reason.
  const initialOptionKeys = new Set(initialBatchOptions.map(o => o.key))
  const openAsManual = (item: any) => {
    const sku = stockOutSkuOfRow(item.category, item.mult, item.batchNo)
    return !!sku && !initialOptionKeys.has(`${sku}|${drmBatchNoForTransferItem(item.batchNo, item.category)}`)
  }
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  // Once the clerk picks a shift by hand, stop second-guessing them.
  const shiftPickedByHand = useRef(isEditing);
  const defaultReceiveTime = new Date().toLocaleTimeString('en-US', { hour12: false, hour: "2-digit", minute: "2-digit" });
  const { register, control, handleSubmit, watch, setValue } = useForm({
    defaultValues: initialData ? {
      ...initialData,
      receiveDate: new Date(initialData.receiveDate).toISOString().split('T')[0],
      batchOverrideReason: "",
      items: initialData.items.map((item: any) => ({
        ...item,
        weight: 0, // Optional: reset weight since we only save bags and mult in DB
        batchOverride: openAsManual(item),
      }))
    } : {
      batchOverrideReason: "",
      receiveDate: new Date().toISOString().split('T')[0],
      receiveTime: defaultReceiveTime,
      shift: shiftForTime(defaultReceiveTime),
      receiverName: userName || "",
      doNumber: "",
      
      items: [
        { category: "BOTTLE 800ml", batchNo: "", bags: 0, mult: 225, weight: 0 }
      ]
    }
  })

  const { fields, append, remove } = useFieldArray({ control, name: "items" })
  const watchItems = watch("items")
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Since the cutover a box/label row is a stock out on the batch it names, so it picks a batch the
  // warehouse holds. Typing one by hand is the explicit fallback, with a reason.
  const watchReceiveDate: string = watch("receiveDate") || ""
  const stockOutActive = watchReceiveDate >= TRANSFER_IN_STOCK_OUT_FROM
  const watchOverrideReason: string = watch("batchOverrideReason") || ""
  const batchCheck = useMemo(
    () => (stockOutActive ? checkTransferInBatches(watchItems || [], batchOptions) : { issues: [], overrides: [] }),
    // watchItems is a fresh array on every change, so a JSON key keeps this from going stale.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stockOutActive, batchOptions, JSON.stringify(watchItems)]
  )
  const rowIssue = (index: number) => batchCheck.issues.find(i => i.rows.includes(index))
  const rowOverride = (index: number) => batchCheck.overrides.find(i => i.rows.includes(index))
  /** Total booked on a batch across every row of this form. */
  const bookedOnKey = (key: string) =>
    (watchItems || []).reduce((sum: number, item: any) => {
      const sku = stockOutSkuOfRow(item.category, item.mult, item.batchNo)
      if (!sku || `${sku}|${drmBatchNoForTransferItem(item.batchNo, item.category)}` !== key) return sum
      return sum + (Number(item.bags) || 0)
    }, 0)

  const handleQRScan = (decodedText: string) => {
    let scannedBatch = ""
    let scannedSku = ""
    let scannedBags = 0
    let scannedQty = 0
    let scannedBagIndex = 0
    let scannedTotalBags = 0

    const text = decodedText.trim()

    // 1. Try parsing JSON: {"batch":"...","bag":1,"totalBags":50,"sku":"...","qty":181,"bags":1}
    if (text.startsWith("{") && text.endsWith("}")) {
      try {
        const parsed = JSON.parse(text)
        if (parsed.batch) scannedBatch = String(parsed.batch).trim().toUpperCase()
        if (parsed.sku) scannedSku = String(parsed.sku).trim()
        if (parsed.qty) scannedQty = Number(parsed.qty) || 0
        if (parsed.bags) scannedBags = Number(parsed.bags) || 1
        if (parsed.bag) scannedBagIndex = Number(parsed.bag) || 0
        if (parsed.totalBags) scannedTotalBags = Number(parsed.totalBags) || 0
      } catch (e) {}
    }

    // 2. Try parsing URL parameters
    if (!scannedBatch && (text.includes("batch=") || text.includes("?"))) {
      try {
        const dummyUrl = text.startsWith("http") ? text : `http://localhost/${text.startsWith("?") ? text : "?" + text}`
        const urlObj = new URL(dummyUrl)
        const bParam = urlObj.searchParams.get("batch")
        const sParam = urlObj.searchParams.get("sku")
        const bagParam = urlObj.searchParams.get("bag")
        const totalParam = urlObj.searchParams.get("totalBags")
        const qtyParam = urlObj.searchParams.get("qty") || urlObj.searchParams.get("mult")
        if (bParam) scannedBatch = bParam.trim().toUpperCase()
        if (sParam) scannedSku = sParam.trim()
        if (bagParam) scannedBagIndex = Number(bagParam) || 0
        if (totalParam) scannedTotalBags = Number(totalParam) || 0
        if (qtyParam && !scannedQty) scannedQty = Number(qtyParam) || 0
      } catch (e) {}
    }

    // 3. Fallback: plain text
    if (!scannedBatch) {
      scannedBatch = text.toUpperCase()
    }

    if (!scannedBatch) {
      alert("Unable to read Batch Number from this QR Code.")
      setIsScannerOpen(false)
      return
    }

    // Determine target category & multiplier
    let targetCategory = "BOTTLE 800ml"
    if (scannedSku) {
      const upperSku = scannedSku.toUpperCase()
      if (upperSku.includes("425")) targetCategory = "BOTTLE 425ml"
      else if (upperSku.includes("800")) targetCategory = "BOTTLE 800ml"
      else if (upperSku.includes("CAP") && !upperSku.includes("CARTON")) targetCategory = "CAP"
      else if (upperSku.includes("BOX")) targetCategory = "BOX 800x20"
      else if (upperSku.includes("LABEL")) targetCategory = "LABEL"
      else targetCategory = scannedSku
    }

    let targetMult = MULTIPLIERS.BOTTLE_800[0]
    if (targetCategory === "BOTTLE 425ml") {
      if (MULTIPLIERS.BOTTLE_425.includes(scannedQty)) {
        targetMult = scannedQty
      } else if (scannedBags > 0 && MULTIPLIERS.BOTTLE_425.includes(Math.round(scannedQty / scannedBags))) {
        targetMult = Math.round(scannedQty / scannedBags)
      } else if (scannedQty > 181 && scannedQty % 162 === 0 && scannedQty % 181 !== 0) {
        targetMult = 162
      } else {
        targetMult = MULTIPLIERS.BOTTLE_425[0]
      }
    }
    if (targetCategory.includes("BOX")) targetMult = MULTIPLIERS.BOX[0]
    if (targetCategory === "CAP") targetMult = 4000

    // CASE A: 1 Bag = 1 QR (Running Number per Bag)
    if (scannedBagIndex > 0) {
      const existingRowIndex = watchItems.findIndex((item: any) =>
        (item.batchNo || "").trim().toUpperCase() === scannedBatch &&
        (item.category || "").trim().toUpperCase() === targetCategory.toUpperCase() &&
        Number(item.mult) === targetMult
      )

      if (existingRowIndex >= 0) {
        const existingItem = watchItems[existingRowIndex]
        const currentScannedBags: number[] = Array.isArray(existingItem.scannedBags) ? [...existingItem.scannedBags] : []

        // Prevent exact duplicate bag scanning
        if (currentScannedBags.includes(scannedBagIndex)) {
          alert(`⚠️ DUPLICATE WARNING: Bag #${scannedBagIndex} for Batch ${scannedBatch} (${targetCategory}) has ALREADY been scanned!\n\nPlease scan the next bag.`)
          setIsScannerOpen(false)
          return
        }

        // Add bag to list and auto-increment bags count
        currentScannedBags.push(scannedBagIndex)
        const newBagsCount = Number(existingItem.bags || 0) + 1

        setValue(`items.${existingRowIndex}.bags`, newBagsCount, { shouldValidate: true, shouldDirty: true })
        setValue(`items.${existingRowIndex}.scannedBags`, currentScannedBags, { shouldDirty: true })
        if (scannedTotalBags > 0) {
          setValue(`items.${existingRowIndex}.totalBagsInBatch`, scannedTotalBags, { shouldDirty: true })
        }
        setValue(`items.${existingRowIndex}.isQrScanned`, true)

        const progressInfo = scannedTotalBags > 0 ? ` (${newBagsCount}/${scannedTotalBags} bags)` : ` (${newBagsCount} bags)`
        alert(`✅ Bag #${scannedBagIndex} for Batch ${scannedBatch} added successfully!${progressInfo}`)
        setIsScannerOpen(false)
        return
      } else {
        // First bag for this batch
        const isFirstRowEmpty = watchItems.length === 1 && !watchItems[0].batchNo && (Number(watchItems[0].bags) === 0 || !watchItems[0].bags)

        if (isFirstRowEmpty) {
          setValue("items.0.category", targetCategory, { shouldDirty: true })
          setValue("items.0.batchNo", scannedBatch, { shouldValidate: true, shouldDirty: true })
          setValue("items.0.bags", 1, { shouldValidate: true, shouldDirty: true })
          setValue("items.0.mult", targetMult, { shouldDirty: true })
          setValue("items.0.weight", 0)
          setValue("items.0.scannedBags", [scannedBagIndex], { shouldDirty: true })
          if (scannedTotalBags > 0) {
            setValue("items.0.totalBagsInBatch", scannedTotalBags, { shouldDirty: true })
          }
          setValue("items.0.isQrScanned", true)
        } else {
          append({
            category: targetCategory,
            batchNo: scannedBatch,
            bags: 1,
            mult: targetMult,
            weight: 0,
            scannedBags: [scannedBagIndex],
            totalBagsInBatch: scannedTotalBags > 0 ? scannedTotalBags : undefined,
            isQrScanned: true
          })
        }

        const progressInfo = scannedTotalBags > 0 ? ` (1/${scannedTotalBags} bags)` : ` (1 bag)`
        alert(`✅ Bag #${scannedBagIndex} for Batch ${scannedBatch} (${targetCategory}) added successfully!${progressInfo}`)
        setIsScannerOpen(false)
        return
      }
    }

    // CASE B: Legacy QR (no bag running index)
    const finalBags = scannedBags > 0 ? scannedBags : (scannedQty > 0 ? Math.ceil(scannedQty / targetMult) : 1)

    // SMART DUPLICATE CHECK:
    // Only block if Batch No, Category, Multiplier, AND Bags are EXACTLY identical.
    // If the same batch has a different bag quantity (e.g. 50 bags vs 5 loose bags), allow it.
    const isExactDuplicate = watchItems.some((item: any) => 
      (item.batchNo || "").trim().toUpperCase() === scannedBatch &&
      (item.category || "").trim().toUpperCase() === targetCategory.toUpperCase() &&
      Number(item.mult) === targetMult &&
      Number(item.bags) === finalBags
    )

    if (isExactDuplicate) {
      alert(`⚠️ DUPLICATE DETECTED: Batch ${scannedBatch} with quantity ${finalBags} bags (${targetCategory}) already exists in this form!`)
      setIsScannerOpen(false)
      return
    }

    // If first row is untouched/empty, populate it instead of leaving an orphan empty row
    if (watchItems.length === 1 && !watchItems[0].batchNo && (Number(watchItems[0].bags) === 0 || !watchItems[0].bags)) {
      setValue("items.0.category", targetCategory, { shouldDirty: true })
      setValue("items.0.batchNo", scannedBatch, { shouldValidate: true, shouldDirty: true })
      setValue("items.0.bags", finalBags, { shouldValidate: true, shouldDirty: true })
      setValue("items.0.mult", targetMult, { shouldDirty: true })
      setValue("items.0.weight", 0)
      setValue("items.0.isQrScanned", true)
    } else {
      append({
        category: targetCategory,
        batchNo: scannedBatch,
        bags: finalBags,
        mult: targetMult,
        weight: 0,
        isQrScanned: true
      })
    }

    alert(`✅ Batch ${scannedBatch} (${targetCategory} - ${finalBags} Bags) added via QR scan!`)
    setIsScannerOpen(false)
  }
  
  const isBoxDO = watchItems.some((item: any) => (item.category || "").includes("BOX"))

  const shiftReg = register("shift")
  const watchReceiveTime = watch("receiveTime")
  const watchShift = watch("shift")
  const impliedShift = shiftForTime(watchReceiveTime)
  const shiftMismatch = !!watchReceiveTime && watchShift !== impliedShift

  const showErrorAndScroll = (elementId: string, message: string) => {
    alert(message)
    const el = document.getElementById(elementId)
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      const input = el.querySelector('input')
      if (input) input.focus()
    }
  }

  const onSubmit = async (data: any) => {
    if (!data.receiveDate) return showErrorAndScroll('field-receiveDate', 'Please fill in the Receive Date.')
    if (!data.receiveTime) return showErrorAndScroll('field-receiveTime', 'Please fill in the Receive Time.')
    if (!data.doNumber) return showErrorAndScroll('field-doNumber', 'Please fill in the DO Number.')
    if (!data.receiverName) return showErrorAndScroll('field-receiverName', 'Please fill in the Receiver (Staff) name.')
    
    if (!data.items || data.items.length === 0) {
      alert('Please add at least one incoming item.')
      return
    }
    
    data.receiverName = (data.receiverName || "").toUpperCase()
    data.doNumber = (data.doNumber || "").toUpperCase()

    for (let i = 0; i < data.items.length; i++) {
       const cat = data.items[i].category || "";
       if (!data.items[i].batchNo) {
          return showErrorAndScroll(`item-${i}-batchNo`, `Please fill in the Batch No for item #${i + 1}.`)
       }

       // The onChange normaliser can be bypassed by pasting or by the QR scanner,
       // which appends the scanned value directly — normalise every row here too.
       const normalised = normaliseBatchNo(data.items[i].batchNo, cat)
       if (normalised !== data.items[i].batchNo) {
         data.items[i].batchNo = normalised
         setValue(`items.${i}.batchNo`, normalised, { shouldValidate: true, shouldDirty: true })
       }

       if (cat === "CAP") {
         if (!BATCH_PATTERN.test(normalised) && !isKbpBatchNo(normalised)) {
           return showErrorAndScroll(`item-${i}-batchNo`, `CAP Batch No for item #${i + 1} must match format XXXXXX-XX (e.g., 053026-02) or KBP format (e.g., CM1-CAP-053026-02). Current value: "${data.items[i].batchNo}"`)
         }

         const w = Number(data.items[i].weight) || 0;
         const b = Number(data.items[i].bags) || 0;
         if (w <= 0 && b <= 0) {
           return showErrorAndScroll(`item-${i}-bags`, `Please fill in either Total Boxes or Gross Weight for CAP item #${i + 1}.`)
         }
       } else {
         if (!data.items[i].bags || Number(data.items[i].bags) <= 0) {
            return showErrorAndScroll(`item-${i}-bags`, `Please fill in the Quantity (Bags/Box) for item #${i + 1}.`)
         }
       }
    }

    if (stockOutActive) {
      const check = checkTransferInBatches(data.items, batchOptions)
      if (check.issues.length > 0) {
        return showErrorAndScroll(
          `item-${check.issues[0].rows[0]}-batchNo`,
          `Batch kotak/label tiada stok yang cukup:\n\n${check.issues.map(describeBatchIssue).join("\n")}\n\n` +
            `Pilih batch lain dari senarai stok, atau klik "Taip manual" dan isi sebab.`
        )
      }
      if (check.overrides.length > 0 && !(data.batchOverrideReason || "").trim()) {
        return showErrorAndScroll('field-batchOverrideReason', 'Sila isi sebab untuk batch yang ditaip manual.')
      }
    }

    setIsSubmitting(true)
    
    const isBoxSubmission = data.items.some((item: any) => (item.category || "").includes("BOX"));
    
    // Always format with DO - prefix
    let finalDoNumber = data.doNumber;
    
    if (isBoxSubmission) {
      const rawDo = data.doNumber.replace(/[^0-9]/g, '');
      finalDoNumber = rawDo ? `DO - ${rawDo}` : "";
    } else {
      // For non-box, if the user didn't type DO -, it's already separated in the UI, 
      // but in the `data.doNumber` it might just be the string they typed because the UI prefix is outside the input.
      // Actually, wait, let's look at how the prefix is added.
      // Wait, let's just make it always `DO - ${data.doNumber}` if it doesn't start with DO - already.
      finalDoNumber = data.doNumber ? `DO - ${data.doNumber.replace(/^DO\s*-\s*/i, '')}` : "";
    }
    
    const formattedData = {
      ...data,
      doNumber: finalDoNumber,
      items: data.items.map((item: any) => {
        const cat = item.category || "";
        if (cat === "CAP") {
          const w = Number(item.weight) || 0;
          const b = Number(item.bags) || 0;
          let pcs = 0;
          
          if (w > 0 && b > 0) {
            const netWeight = w - (b * 0.88);
            pcs = netWeight > 0 ? Math.round(netWeight / 0.002125) : 0;
          } else if (w > 0 && b === 0) {
            pcs = Math.round(w / 0.002125);
          } else if (b > 0 && w === 0) {
            pcs = b * 4000;
          }
          
          const saveBags = b > 0 ? b : 1;
          const mult = Math.round(pcs / saveBags);
          return { ...item, bags: saveBags, mult: mult };
        }
        return item;
      })
    }
    try {
      const { createTransferIn, updateTransferIn } = await import('@/app/actions/transferIn');
      let result;
      if (isEditing) {
        result = await updateTransferIn(initialData.id, formattedData);
      } else {
        result = await createTransferIn(formattedData);
      }
      
      if (result.success) {
        alert(isEditing ? 'Transfer In DO updated successfully!' : 'Transfer In DO saved successfully!')
        window.location.href = '/forms/production/transfer-in/history'
      } else {
        alert(`Failed to save: ${result.error}`)
        setIsSubmitting(false)
        // Stock moved since the page loaded: show the batches as they stand now.
        if ((result as any).batchIssues) reloadBatchStock()
      }
    } catch (err: any) {
      alert(`Error: ${err.message}`)
      setIsSubmitting(false)
    }
  }

  // Calculate totals
  const totalBags = watchItems.reduce((sum: number, item: any) => sum + (Number(item.bags) || 0), 0)
  
  const totalPcs = watchItems.reduce((sum: number, item: any) => {
    const cat = item.category || ""
    if (cat.includes("LABEL")) return sum // exclude label from pcs
    
    if (cat === "CAP") {
      const w = Number(item.weight) || 0;
      const b = Number(item.bags) || 0;
      let pcs = 0;
      if (w > 0 && b > 0) {
        const netWeight = w - (b * 0.88);
        pcs = netWeight > 0 ? Math.round(netWeight / 0.002125) : 0;
      } else if (w > 0 && b === 0) {
        pcs = Math.round(w / 0.002125);
      } else if (b > 0 && w === 0) {
        pcs = b * 4000;
      }
      return sum + pcs;
    }
    
    return sum + ((Number(item.bags) || 0) * (Number(item.mult) || 1))
  }, 0)

  return (
    <div className="bg-white text-black min-h-screen font-sans border-[3px] border-black shadow-[8px_8px_0px_0px_rgba(0,0,0,1)] mb-12">
      
      <div className="border-b-[3px] border-black p-6 bg-emerald-50 flex flex-col md:flex-row justify-between items-start md:items-center">
        <div>
          <Link href="/forms" className="inline-flex items-center text-sm font-black uppercase tracking-wider border-2 border-black px-4 py-2 mb-6 hover:bg-black hover:text-white transition-all shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] hover:shadow-none hover:translate-y-[2px] hover:translate-x-[2px]">
            <ArrowLeft className="h-4 w-4 mr-2" /> Back to Forms
          </Link>
          <div className="flex items-center">
            <Truck className="h-10 w-10 mr-4 text-emerald-700" />
            <h1 className="text-3xl sm:text-4xl font-black uppercase tracking-tighter">Delivery Order (Transfer In)</h1>
          </div>
          <p className="font-bold text-gray-600 uppercase tracking-widest text-sm mt-2 ml-14">Warehouse Module v1.0</p>
        </div>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="p-6 md:p-8 space-y-8">
        
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          <div id="field-receiveDate">
            <label className="block text-xs font-black uppercase tracking-wider mb-2">Receive Date</label>
            <input type="date" {...register("receiveDate")} className="w-full border-2 border-black p-3 font-bold focus:outline-none focus:ring-2 focus:ring-black bg-white" />
          </div>
          <div id="field-receiveTime">
            <label className="block text-xs font-black uppercase tracking-wider mb-2">Receive Time</label>
            <div className="flex space-x-2">
              <input
                type="time"
                {...register("receiveTime")}
                onChange={(e) => {
                  const val = e.target.value
                  setValue("receiveTime", val, { shouldValidate: true, shouldDirty: true })
                  if (!shiftPickedByHand.current) {
                    setValue("shift", shiftForTime(val), { shouldValidate: true, shouldDirty: true })
                  }
                }}
                className="w-full border-2 border-black p-3 font-bold focus:outline-none focus:ring-2 focus:ring-black bg-white"
              />
              <select
                {...shiftReg}
                onChange={(e) => { shiftPickedByHand.current = true; shiftReg.onChange(e) }}
                className="border-2 border-black p-3 font-bold focus:outline-none focus:ring-2 focus:ring-black bg-white cursor-pointer"
              >
                <option value="AM">AM</option>
                <option value="PM">PM</option>
              </select>
            </div>
            {shiftMismatch && (
              <p className="mt-2 text-[11px] font-black uppercase tracking-wide text-amber-700 flex items-start gap-1.5 leading-snug">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-px" />
                <span>
                  Time {watchReceiveTime} falls under shift {impliedShift}, but shift {watchShift} is selected.
                  Daily Production Report for shift {impliedShift} will not see this DO.
                </span>
              </p>
            )}
          </div>
          <div id="field-doNumber">
            <label className="block text-xs font-black uppercase tracking-wider mb-2">DO Number</label>
            <div className="flex border-2 border-black bg-white focus-within:ring-2 focus-within:ring-black">
              <div className="px-3 py-3 bg-gray-100 border-r-2 border-black font-black flex items-center text-gray-800 whitespace-nowrap">
                DO -
              </div>
              <input 
                type="text" 
                placeholder={isBoxDO ? "xxxx/xx/xxx" : "xxxxxxxx"} 
                {...register("doNumber")} 
                onChange={(e) => {
                  let val = e.target.value;
                  // Remove DO - if they accidentally paste it
                  val = val.replace(/^DO\s*-\s*/i, '');
                  
                  if (isBoxDO) {
                    let raw = val.replace(/[^0-9]/g, '');
                    let formatted = raw;
                    if (raw.length > 4) {
                      formatted = raw.slice(0, 4) + '/' + raw.slice(4);
                    }
                    if (raw.length > 6) {
                      formatted = raw.slice(0, 4) + '/' + raw.slice(4, 6) + '/' + raw.slice(6, 9);
                    }
                    setValue("doNumber", formatted, { shouldValidate: true, shouldDirty: true });
                  } else {
                    setValue("doNumber", val.toUpperCase(), { shouldValidate: true, shouldDirty: true });
                  }
                }}
                maxLength={isBoxDO ? 11 : 50}
                className="w-full p-3 font-bold focus:outline-none bg-white uppercase" 
              />
            </div>
          </div>
          <div id="field-receiverName">
            <label className="block text-xs font-black uppercase tracking-wider mb-2">Receiver (Staff)</label>
            <input
              type="text"
              {...register("receiverName")}
              onChange={(e) => setValue("receiverName", e.target.value.toUpperCase(), { shouldValidate: true, shouldDirty: true })}
              className="w-full border-2 border-black p-3 font-bold focus:outline-none focus:ring-2 focus:ring-black bg-white uppercase"
            />
          </div>
        </div>

        <div className="border-[3px] border-black bg-white">
          <div className="bg-gray-100 border-b-[3px] border-black p-4 font-black uppercase tracking-widest text-lg">
            Incoming Items
          </div>
          
          <div className="flex flex-col">
            {/* Desktop Header */}
            <div className="hidden md:flex border-b-[3px] border-black bg-white">
              <div className="w-[20%] p-4 font-black uppercase text-xs text-gray-500">Category</div>
              <div className="w-[25%] p-4 font-black uppercase text-xs text-gray-500">Batch No</div>
              <div className="w-[15%] p-4 font-black uppercase text-xs text-gray-500 text-center">Qty (Bags/Box)</div>
              <div className="w-[15%] p-4 font-black uppercase text-xs text-gray-500 text-center">Multiplier</div>
              <div className="w-[15%] p-4 font-black uppercase text-xs text-gray-800 bg-yellow-50/50 text-center">Total PCs</div>
              <div className="w-[10%] font-black uppercase text-xs text-gray-600 text-center flex items-center justify-center">Act</div>
            </div>

            {/* Items List */}
            <div className="flex flex-col bg-white">
              {fields.map((field, index) => {
                const cat = watchItems[index]?.category || ""
                const bags = Number(watchItems[index]?.bags) || 0
                const mult = Number(watchItems[index]?.mult) || 1
                
                let totalPcs = bags * mult;
                let capFormulaText = "";
                if (cat === "CAP") {
                  const w = Number(watchItems[index]?.weight) || 0;
                  const b = Number(watchItems[index]?.bags) || 0;
                  if (w > 0 && b > 0) {
                    const capNetWeight = w - (b * 0.88);
                    totalPcs = capNetWeight > 0 ? Math.round(capNetWeight / 0.002125) : 0;
                    capFormulaText = `Net: ${capNetWeight.toFixed(2)}kg ÷ 0.002125 = ${totalPcs} Pcs`;
                  } else if (w > 0 && b === 0) {
                    totalPcs = Math.round(w / 0.002125);
                    capFormulaText = `Net: ${w.toFixed(2)}kg ÷ 0.002125 = ${totalPcs} Pcs`;
                  } else if (b > 0 && w === 0) {
                    totalPcs = b * 4000;
                    capFormulaText = `${b} Boxes × 4000 = ${totalPcs} Pcs`;
                  } else {
                    totalPcs = 0;
                    capFormulaText = `Please enter Boxes or Gross Wt`;
                  }
                }
                
                
                let availableMultipliers: number[] = MULTIPLIERS.BOTTLE_800
                if (cat === "BOTTLE 425ml") availableMultipliers = MULTIPLIERS.BOTTLE_425
                if (cat.includes("BOX") && !cat.includes("CARTON/BOX")) availableMultipliers = MULTIPLIERS.BOX
                if (cat === "CARTON/BOX - CAP") availableMultipliers = MULTIPLIERS.CARTON_CAP
                if (cat === "WRAPPING - HAND") availableMultipliers = MULTIPLIERS.WRAPPING_HAND
                if (cat === "WRAPPING - MACHINE") availableMultipliers = MULTIPLIERS.WRAPPING_MACHINE
                if (cat === "TAPE - OPP") availableMultipliers = MULTIPLIERS.TAPE_OPP
                if (cat === "TAPE - MACHINE") availableMultipliers = MULTIPLIERS.TAPE_MACHINE
                if (cat === "MACHINE STRETCH FILM") availableMultipliers = MULTIPLIERS.MACHINE_STRETCH_FILM
                if (cat.includes("LABEL")) availableMultipliers = MULTIPLIERS.LABEL
                
                const isNoMult = cat === "CAP" || cat.includes("LABEL")
                if (isNoMult) availableMultipliers = []

                const categoryReg = register(`items.${index}.category`)

                const usesPicker = stockOutActive && isStockOutCategory(cat)
                const isManual = !!watchItems[index]?.batchOverride
                const catIsLabel = cat.toUpperCase() === "LABEL"
                const rowOptions = usesPicker ? batchOptionsForCategory(batchOptions, cat) : []
                const currentBatch: string = watchItems[index]?.batchNo || ""
                const pickedOption = rowOptions.find(o => o.batchNo === currentBatch)
                const issue = usesPicker ? rowIssue(index) : undefined
                const override = usesPicker ? rowOverride(index) : undefined

                return (
                  <div key={field.id} className="flex flex-col md:flex-row md:items-center border-b-[3px] md:border-b-2 border-gray-200 p-5 md:p-2 gap-4 md:gap-2 relative">
                    
                    {/* Delete button (Top Right on Mobile) */}
                    <button type="button" onClick={() => remove(index)} className="md:hidden absolute top-4 right-4 text-red-500 hover:bg-red-50 p-2 border-2 border-red-100 rounded bg-red-50/50">
                      <Trash2 className="w-5 h-5" />
                    </button>

                    <div className="w-full md:w-[20%] pr-14 md:pr-0">
                      <label className="block md:hidden text-[10px] font-black uppercase text-gray-500 mb-1.5">Category</label>
                      <select 
                        {...categoryReg} 
                        onChange={(e) => {
                          categoryReg.onChange(e);
                          const newCat = e.target.value;
                          let newMult = MULTIPLIERS.BOTTLE_800[0];
                          if (newCat === "BOTTLE 425ml") newMult = MULTIPLIERS.BOTTLE_425[0];
                          if (newCat.includes("BOX") && !newCat.includes("CARTON/BOX")) newMult = MULTIPLIERS.BOX[0];
                          if (newCat === "CARTON/BOX - CAP") newMult = MULTIPLIERS.CARTON_CAP[0];
                          if (newCat === "WRAPPING - HAND") newMult = MULTIPLIERS.WRAPPING_HAND[0];
                          if (newCat === "WRAPPING - MACHINE") newMult = MULTIPLIERS.WRAPPING_MACHINE[0];
                          if (newCat === "TAPE - OPP") newMult = MULTIPLIERS.TAPE_OPP[0];
                          if (newCat === "TAPE - MACHINE") newMult = MULTIPLIERS.TAPE_MACHINE[0];
                          if (newCat === "MACHINE STRETCH FILM") newMult = MULTIPLIERS.MACHINE_STRETCH_FILM[0];
                          if (newCat.includes("LABEL")) newMult = MULTIPLIERS.LABEL[0];
                          setValue(`items.${index}.mult`, newMult);
                          // A picked batch belongs to its category; carry it over only if the new one stocks it.
                          if (stockOutActive && isStockOutCategory(newCat) && !watchItems[index]?.batchOverride) {
                            const current = watchItems[index]?.batchNo || ""
                            if (current && !batchOptionsForCategory(batchOptions, newCat).some(o => o.batchNo === current)) {
                              setValue(`items.${index}.batchNo`, "", { shouldDirty: true });
                            }
                          }
                        }}
                        className="w-full p-3 md:p-2 border-2 border-gray-300 bg-white font-bold outline-none focus:border-black uppercase text-sm"
                      >
                        <option value="BOTTLE 800ml">BOTTLE 800ml</option>
                        <option value="BOTTLE 425ml">BOTTLE 425ml</option>
                        <option value="BOX 800x20">BOX 800ml x 20</option>
                        <option value="BOX 800x12">BOX 800ml x 12</option>
                        <option value="BOX 425x24">BOX 425ml x 24</option>
                        <option value="BOX 425x6">BOX 425ml x 6</option>
                        <option value="CAP">CAP</option>
                        <option value="LABEL">LABEL (Rolls)</option>
                        <option value="CARTON/BOX - CAP">CARTON/BOX - CAP</option>
                        <option value="WRAPPING - HAND">WRAPPING - HAND</option>
                        <option value="WRAPPING - MACHINE">WRAPPING - MACHINE</option>
                        <option value="TAPE - OPP">TAPE - OPP</option>
                        <option value="TAPE - MACHINE">TAPE - MACHINE</option>
                        <option value="MACHINE STRETCH FILM">MACHINE STRETCH FILM</option>
                      </select>
                    </div>

                    <div className="w-full md:w-[25%]" id={`item-${index}-batchNo`}>
                      <div className="flex justify-between items-center mb-1.5">
                        <label className="block md:hidden text-[10px] font-black uppercase text-gray-500">Batch No</label>
                        {watchItems[index]?.isQrScanned && (
                          <span className="bg-emerald-100 text-emerald-800 text-[10px] font-black px-1.5 py-0.5 rounded border border-emerald-300 inline-flex items-center">
                            <CheckCircle2 className="w-3 h-3 mr-1 text-emerald-600" /> QR Scanned
                          </span>
                        )}
                      </div>
                      {usesPicker && !isManual ? (
                        <>
                          <input type="hidden" {...register(`items.${index}.batchNo`)} />
                          <select
                            value={currentBatch}
                            onChange={(e) => setValue(`items.${index}.batchNo`, e.target.value, { shouldValidate: true, shouldDirty: true })}
                            className={`w-full rounded-lg border bg-white px-3 py-2.5 md:py-2 text-sm font-medium text-gray-900 outline-none transition focus:ring-2 ${
                              issue ? "border-red-300 focus:border-red-400 focus:ring-red-500/20" : "border-gray-200 focus:border-emerald-500 focus:ring-emerald-500/20"
                            }`}
                          >
                            <option value="">{rowOptions.length > 0 ? "Pilih batch dari stok…" : "Tiada stok warehouse"}</option>
                            {currentBatch && !pickedOption && (
                              <option value={currentBatch}>{currentBatch} (tiada stok)</option>
                            )}
                            {rowOptions.map((o, i) => (
                              <option key={o.key} value={o.batchNo}>
                                {o.batchNo} · baki {fmtQty(o.available)} {o.unit.toLowerCase()}
                                {catIsLabel ? ` · ${o.label}` : ""}
                                {i === 0 ? " · paling lama" : ""}
                              </option>
                            ))}
                          </select>
                          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                            {issue ? (
                              <span className="inline-flex items-start gap-1 text-[11px] font-medium leading-snug text-red-600">
                                <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" />
                                {issue.reason === "NO_STOCK"
                                  ? "Batch ini tiada stok dalam warehouse"
                                  : `Melebihi baki: ${fmtQty(issue.qty)} diminta, ada ${fmtQty(issue.available)}`}
                              </span>
                            ) : pickedOption ? (
                              <span className="text-[11px] font-medium text-gray-500">
                                Baki selepas ini: <span className="font-semibold text-gray-700">{fmtQty(pickedOption.available - bookedOnKey(pickedOption.key))}</span> {pickedOption.unit.toLowerCase()}
                              </span>
                            ) : (
                              <span className="text-[11px] text-gray-400">Batch ikut DO supplier yang warehouse terima</span>
                            )}
                            <button
                              type="button"
                              onClick={() => setValue(`items.${index}.batchOverride`, true, { shouldDirty: true })}
                              className="text-[11px] font-semibold text-gray-500 underline-offset-2 hover:text-gray-800 hover:underline"
                            >
                              Taip manual
                            </button>
                          </div>
                        </>
                      ) : (
                        <>
                          <input
                            type="text"
                            placeholder={needsBatchMask(cat) ? "xxxxxx-xx / BM1-425-xxxxxx-xx" : "Batch No"}
                            {...register(`items.${index}.batchNo`)}
                            onChange={(e) => {
                              const val = normaliseBatchNo(e.target.value, cat);
                              setValue(`items.${index}.batchNo`, val, { shouldValidate: true, shouldDirty: true });
                            }}
                            // 17 fits a KBP batch (BM1-425-032126-01). Digit-only input is
                            // still capped at 9 by maskBatchNo itself, so the legacy format
                            // behaves exactly as before.
                            maxLength={needsBatchMask(cat) ? 17 : undefined}
                            className={usesPicker
                              ? "w-full rounded-lg border border-amber-300 bg-amber-50/40 px-3 py-2.5 md:py-2 text-sm font-medium uppercase text-gray-900 outline-none transition focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
                              : "w-full p-3 md:p-2 border-2 border-gray-300 bg-white font-bold outline-none focus:border-black uppercase text-sm"}
                          />
                          {usesPicker && (
                            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                              <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
                                <AlertTriangle className="h-3 w-3" />
                                {override
                                  ? override.reason === "NO_STOCK" ? "Manual · tiada stok warehouse" : `Manual · baki hanya ${fmtQty(override.available)}`
                                  : "Manual · stok diperiksa"}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setValue(`items.${index}.batchOverride`, false, { shouldDirty: true })
                                  if (!rowOptions.some(o => o.batchNo === currentBatch)) {
                                    setValue(`items.${index}.batchNo`, "", { shouldDirty: true })
                                  }
                                }}
                                className="text-[11px] font-semibold text-emerald-700 underline-offset-2 hover:underline"
                              >
                                Guna senarai stok
                              </button>
                            </div>
                          )}
                        </>
                      )}
                      {Array.isArray(watchItems[index]?.scannedBags) && watchItems[index].scannedBags.length > 0 && (
                        <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                          <span className="text-[10px] font-black text-indigo-700 bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 rounded">
                            🏷️ {watchItems[index].scannedBags.length} Bags Scanned
                            {watchItems[index].totalBagsInBatch ? ` / ${watchItems[index].totalBagsInBatch}` : ""}
                          </span>
                          <span className="text-[9px] text-gray-500 font-bold truncate max-w-[180px]" title={watchItems[index].scannedBags.map((n: number) => `#${n}`).join(", ")}>
                            Bags: {watchItems[index].scannedBags.map((n: number) => `#${n}`).join(", ")}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex w-full md:w-[30%] gap-3 md:gap-2">
                      <div className="w-1/2" id={`item-${index}-bags`}>
                        <label className="block md:hidden text-[10px] font-black uppercase text-gray-500 mb-1.5">{cat === "CAP" ? "Total Boxes" : "Qty (Bags/Box/Roll)"}</label>
                        <input type="number" step="1" min="0" placeholder="0" {...register(`items.${index}.bags`)} className="w-full text-center p-3 md:p-2 border-2 border-gray-300 font-bold outline-none focus:border-black text-sm" />
                      </div>
                      <div className="w-1/2" id={`item-${index}-weight`}>
                        <label className="block md:hidden text-[10px] font-black uppercase text-gray-500 mb-1.5">{cat === "CAP" ? "Gross Wt (kg)" : "Multiplier"}</label>
                        {cat === "CAP" ? (
                          <input type="number" step="0.01" min="0" placeholder="kg" {...register(`items.${index}.weight`)} className="w-full text-center p-3 md:p-2 border-2 border-blue-400 bg-blue-50 font-bold outline-none focus:border-blue-600 text-sm text-blue-800" />
                        ) : isNoMult ? (
                          <div className="w-full p-3 md:p-2 border-2 border-gray-100 bg-gray-50 text-gray-400 font-bold text-sm text-center">
                            -
                          </div>
                        ) : (
                          <select {...register(`items.${index}.mult`)} className="w-full p-3 md:p-2 border-2 border-gray-300 font-bold outline-none bg-white text-sm">
                            {availableMultipliers.map(m => <option key={m} value={m}>x {m}</option>)}
                          </select>
                        )}
                      </div>
                    </div>

                    <div className="w-full md:w-[15%]">
                      <label className="block md:hidden text-[10px] font-black uppercase text-gray-500 mb-1.5">Total PCs</label>
                      <div className="w-full p-3 md:p-2 text-center font-black text-2xl md:text-lg text-emerald-700 bg-emerald-50/50 border-2 border-emerald-100 md:border-transparent flex flex-col justify-center items-center">
                        <span>{(isNoMult && cat !== "CAP") ? "-" : totalPcs}</span>
                      </div>
                    </div>

                    <div className="hidden md:flex w-[10%] justify-center items-center">
                      <button type="button" onClick={() => remove(index)} className="text-red-500 hover:bg-red-50 p-2 rounded transition-colors"><Trash2 className="w-5 h-5" /></button>
                    </div>

                    {cat === "CAP" && (
                      <div className="w-full bg-blue-50 text-blue-800 text-[10px] font-bold p-2 mt-2 md:mt-0 border border-blue-200">
                        *Formula Cap: Net Weight = Gross Weight - (Total Boxes × 0.88kg). 1 Cap ≈ 2.125g. <br/>
                        {capFormulaText}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
          {stockOutActive && (watchItems || []).some((item: any) => isStockOutCategory(item.category)) && (
            <div className="space-y-3 border-t border-gray-200 bg-gray-50/60 p-4 sm:p-5">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-gray-500">
                  Kotak & label ditolak dari stok warehouse ikut batch yang dipilih. Senarai batch di atas ialah baki semasa, batch paling lama dahulu.
                </p>
                <button
                  type="button"
                  onClick={reloadBatchStock}
                  disabled={isLoadingStock}
                  className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 shadow-2xs transition hover:bg-gray-50 disabled:opacity-50 sm:self-auto"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isLoadingStock ? "animate-spin" : ""}`} />
                  Muat semula stok
                </button>
              </div>

              {batchCheck.issues.length > 0 && (
                <div className="rounded-xl border border-red-200 bg-red-50/70 p-4">
                  <p className="flex items-center gap-1.5 text-sm font-semibold text-red-800">
                    <AlertTriangle className="h-4 w-4" /> Tidak boleh simpan: stok batch tidak cukup
                  </p>
                  <ul className="mt-2 space-y-1 text-xs text-red-700">
                    {batchCheck.issues.map(i => <li key={i.key}>• {describeBatchIssue(i)}</li>)}
                  </ul>
                  <p className="mt-2 text-xs text-red-600">Pilih batch lain, kurangkan kuantiti, atau klik &quot;Taip manual&quot; jika DO supplier belum dikunci masuk oleh warehouse.</p>
                </div>
              )}

              {batchCheck.overrides.length > 0 && (
                <div id="field-batchOverrideReason" className="rounded-xl border border-amber-200 bg-amber-50/70 p-4">
                  <p className="flex items-center gap-1.5 text-sm font-semibold text-amber-900">
                    <AlertTriangle className="h-4 w-4" /> Batch ditaip manual tanpa stok warehouse
                  </p>
                  <ul className="mt-2 space-y-1 text-xs text-amber-800">
                    {batchCheck.overrides.map(i => <li key={i.key}>• {describeBatchIssue(i)}</li>)}
                  </ul>
                  <p className="mt-2 text-xs text-amber-700">
                    Batch ini akan jadi negatif dalam stok warehouse sehingga warehouse kunci masuk DO supplier untuknya. Sebab akan direkod dalam audit log.
                  </p>
                  <label className="mt-3 block text-xs font-semibold text-amber-900">Sebab (wajib)</label>
                  <textarea
                    {...register("batchOverrideReason")}
                    rows={2}
                    placeholder="Contoh: DO supplier 17/12 belum dikunci masuk dalam Daily Raw Material"
                    className={`mt-1 w-full rounded-lg border bg-white px-3 py-2 text-sm text-gray-900 outline-none transition focus:ring-2 focus:ring-amber-500/20 ${
                      watchOverrideReason.trim() ? "border-amber-200 focus:border-amber-400" : "border-amber-400 focus:border-amber-500"
                    }`}
                  />
                </div>
              )}
            </div>
          )}

          <div className="bg-emerald-50 p-4 sm:p-6 border-t-2 border-emerald-200 flex flex-col sm:flex-row justify-end items-center gap-4 sm:gap-6">
            <div className="text-emerald-900 font-bold uppercase tracking-widest text-sm text-center sm:text-right w-full sm:w-auto">
              Total Incoming:
            </div>
            <div className="flex gap-3 w-full sm:w-auto justify-between sm:justify-start">
              <div className="bg-white px-4 py-2 border-2 border-emerald-200 shadow-sm flex-1 sm:flex-none text-center">
                <span className="font-black text-xl text-emerald-800">{totalBags}</span> <span className="text-[10px] sm:text-xs font-bold text-gray-500 uppercase tracking-widest block sm:inline">Bags/Box</span>
              </div>
              <div className="bg-white px-4 py-2 border-2 border-emerald-200 shadow-sm flex-1 sm:flex-none text-center">
                <span className="font-black text-xl text-emerald-800">{totalPcs}</span> <span className="text-[10px] sm:text-xs font-bold text-gray-500 uppercase tracking-widest block sm:inline">Total Pcs</span>
              </div>
            </div>
          </div>
          
          <div className="bg-gray-50 p-3 border-t border-gray-300 flex flex-wrap gap-3">
            <button type="button" onClick={() => append({ category: "BOTTLE 800ml", batchNo: "", bags: 0, mult: 225, weight: 0 })} className="text-xs font-black uppercase tracking-wider flex items-center text-black border-2 border-black px-4 py-2 bg-white hover:bg-black hover:text-white transition-all shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] hover:shadow-none hover:translate-y-[2px] hover:translate-x-[2px]">
              <Plus className="h-4 w-4 mr-2" /> Add Item Row
            </button>

            <button type="button" onClick={() => setIsScannerOpen(true)} className="text-xs font-black uppercase tracking-wider flex items-center text-black border-2 border-black px-4 py-2 bg-yellow-400 hover:bg-yellow-500 transition-all shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] hover:shadow-none hover:translate-y-[2px] hover:translate-x-[2px]">
              <QrCode className="h-4 w-4 mr-2" /> 📷 Scan QR Item
            </button>
          </div>
        </div>

        <div className="pt-8 border-t-[3px] border-black flex justify-center md:justify-end">
          <button disabled={isSubmitting} type="submit" className="w-full md:w-auto bg-emerald-600 text-white px-12 py-5 font-black uppercase tracking-widest text-lg hover:bg-emerald-800 transition-colors shadow-[6px_6px_0px_0px_rgba(100,100,100,1)] hover:shadow-none hover:translate-y-[6px] hover:translate-x-[6px] flex items-center justify-center border-[3px] border-emerald-900 disabled:opacity-50">
            {isSubmitting ? <Loader2 className="h-6 w-6 mr-3 animate-spin" /> : <Save className="h-6 w-6 mr-3" />} 
            Save to Database
          </button>
        </div>

      </form>

      {/* QR Scanner Modal */}
      <QRScannerModal 
        isOpen={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
        onScan={handleQRScan}
      />
    </div>
  )
}
