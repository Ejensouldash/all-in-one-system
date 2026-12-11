"use client"

import { useRef, useState, useEffect } from "react"
import SignatureCanvas from "react-signature-canvas"
import { Eraser, PenTool, CheckCircle2, RefreshCw } from "lucide-react"
import { getCurrentUserSignature } from "@/app/actions/user"
import { isSelectedStaffCurrentUser } from "@/lib/gmpStaff"

interface SignaturePadClientProps {
  onSave: (signatureValue: string | null) => void
  label?: string
  savedSignatureUrl?: string | null
  autoLoadSaved?: boolean
  watchFieldName?: string
  currentUserName?: string | null
  clearSignal?: number
}

export function SignaturePadClient({
  onSave,
  label = "Signature",
  savedSignatureUrl,
  autoLoadSaved = true,
  watchFieldName,
  currentUserName,
  clearSignal,
}: SignaturePadClientProps) {
  const rootRef = useRef<HTMLDivElement>(null)
  const sigCanvas = useRef<SignatureCanvas>(null)
  const onSaveRef = useRef(onSave)

  const hasManualStrokeRef = useRef(false)
  const hasAutoLoadedProfileRef = useRef(false)
  const prevClearSignalRef = useRef(clearSignal)

  const [drawnIsEmpty, setDrawnIsEmpty] = useState(true)
  const [drawnClearKey, setDrawnClearKey] = useState<number | undefined>(clearSignal)
  const [profileUrl, setProfileUrl] = useState<string | null>(null)
  const [manualModeKey, setManualModeKey] = useState<string | null>(null)
  const [isLoadingProfile, setIsLoadingProfile] = useState(false)
  const [watchedFieldValue, setWatchedFieldValue] = useState("")

  useEffect(() => {
    onSaveRef.current = onSave
  })

  // Observe parent <form> select/input changes and native form resets for uncontrolled forms
  useEffect(() => {
    if (!watchFieldName) return
    const formEl = rootRef.current?.closest("form")
    if (!formEl) return

    const readField = () => {
      const target = formEl.elements.namedItem(watchFieldName) as
        | HTMLSelectElement
        | HTMLInputElement
        | null
      return target?.value || ""
    }

    queueMicrotask(() => {
      setWatchedFieldValue(readField())
    })

    const handleChange = (e: Event) => {
      const target = e.target as HTMLElement | null
      if (target && target.getAttribute("name") === watchFieldName) {
        setWatchedFieldValue((target as HTMLSelectElement | HTMLInputElement).value || "")
      }
    }

    const handleReset = () => {
      queueMicrotask(() => {
        setWatchedFieldValue(readField())
        sigCanvas.current?.clear()
        hasManualStrokeRef.current = false
        hasAutoLoadedProfileRef.current = false
        setManualModeKey(null)
        setDrawnIsEmpty(true)
        onSaveRef.current(null)
      })
    }

    formEl.addEventListener("change", handleChange)
    formEl.addEventListener("reset", handleReset)
    return () => {
      formEl.removeEventListener("change", handleChange)
      formEl.removeEventListener("reset", handleReset)
    }
  }, [watchFieldName])

  const effectiveAutoLoad = watchFieldName
    ? isSelectedStaffCurrentUser(watchedFieldValue, currentUserName)
    : autoLoadSaved

  const modeKey = `${savedSignatureUrl ?? ""}|${effectiveAutoLoad}|${clearSignal ?? 0}`
  const activeSavedUrl = savedSignatureUrl || (effectiveAutoLoad ? profileUrl : null)
  const isUsingSaved = Boolean(activeSavedUrl && manualModeKey !== modeKey)
  const isEmpty = drawnIsEmpty || drawnClearKey !== clearSignal

  // Sync persisted record signature output and clear auto-loaded profile signatures safely
  useEffect(() => {
    if (savedSignatureUrl) {
      hasAutoLoadedProfileRef.current = false
      hasManualStrokeRef.current = false
      if (manualModeKey !== modeKey) {
        onSaveRef.current(savedSignatureUrl)
      }
      return
    }

    if (!effectiveAutoLoad) {
      if (hasAutoLoadedProfileRef.current) {
        hasAutoLoadedProfileRef.current = false
        sigCanvas.current?.clear()
        onSaveRef.current(null)
      }
      return
    }

    if (hasManualStrokeRef.current || manualModeKey === modeKey) return

    if (profileUrl) {
      hasAutoLoadedProfileRef.current = true
      onSaveRef.current(profileUrl)
      return
    }

    let isMounted = true
    Promise.resolve()
      .then(() => {
        if (isMounted) setIsLoadingProfile(true)
        return getCurrentUserSignature()
      })
      .then((res) => {
        if (isMounted && res.success && res.data?.signatureUrl) {
          setProfileUrl(res.data.signatureUrl)
          if (!hasManualStrokeRef.current) {
            hasAutoLoadedProfileRef.current = true
            onSaveRef.current(res.data.signatureUrl)
          }
        }
      })
      .catch((err) => {
        console.error("Failed to load user profile signature:", err)
      })
      .finally(() => {
        if (isMounted) setIsLoadingProfile(false)
      })

    return () => {
      isMounted = false
    }
  }, [effectiveAutoLoad, savedSignatureUrl, profileUrl, manualModeKey, modeKey])

  // Clear canvas cleanly when controlled callers increment clearSignal
  useEffect(() => {
    if (prevClearSignalRef.current === clearSignal) return
    prevClearSignalRef.current = clearSignal
    sigCanvas.current?.clear()
    hasManualStrokeRef.current = false
    hasAutoLoadedProfileRef.current = false
    onSaveRef.current(null)
  }, [clearSignal])

  const handleUseSaved = () => {
    if (!activeSavedUrl) return
    hasManualStrokeRef.current = false
    hasAutoLoadedProfileRef.current = !savedSignatureUrl
    setManualModeKey(null)
    onSaveRef.current(activeSavedUrl)
  }

  const handleSwitchToManual = () => {
    hasAutoLoadedProfileRef.current = false
    hasManualStrokeRef.current = false
    setManualModeKey(modeKey)
    sigCanvas.current?.clear()
    setDrawnIsEmpty(true)
    onSaveRef.current(null)
  }

  const clear = () => {
    sigCanvas.current?.clear()
    hasManualStrokeRef.current = false
    hasAutoLoadedProfileRef.current = false
    setDrawnIsEmpty(true)
    onSaveRef.current(null)
  }

  const handleEnd = () => {
    if (sigCanvas.current?.isEmpty()) {
      hasManualStrokeRef.current = false
      setDrawnIsEmpty(true)
      onSaveRef.current(null)
    } else {
      hasManualStrokeRef.current = true
      hasAutoLoadedProfileRef.current = false
      setDrawnClearKey(clearSignal)
      setDrawnIsEmpty(false)
      onSaveRef.current(sigCanvas.current?.getTrimmedCanvas().toDataURL("image/png") || null)
    }
  }

  return (
    <div ref={rootRef} className="flex flex-col items-center w-full">
      <div className="w-full flex justify-between items-center mb-2">
        <div className="flex items-center gap-2">
          <label className="text-xs font-black uppercase tracking-wider text-gray-700">
            {label}
          </label>
          {isUsingSaved && activeSavedUrl && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-green-100 text-green-800 border border-green-200">
              <CheckCircle2 className="w-3 h-3 mr-1 text-green-600" /> {savedSignatureUrl ? "Saved" : "Profile"}
            </span>
          )}
          {isLoadingProfile && (
            <span className="inline-flex items-center text-[10px] text-gray-400">
              <RefreshCw className="w-3 h-3 mr-1 animate-spin" /> Loading...
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {activeSavedUrl && isUsingSaved && (
            <button
              type="button"
              onClick={handleSwitchToManual}
              className="text-xs text-purple-600 hover:text-purple-800 font-bold flex items-center gap-1 cursor-pointer"
            >
              <PenTool className="w-3 h-3" /> Draw Manually
            </button>
          )}

          {activeSavedUrl && !isUsingSaved && (
            <button
              type="button"
              onClick={handleUseSaved}
              className="text-xs text-purple-600 hover:text-purple-800 font-bold flex items-center gap-1 cursor-pointer mr-2"
            >
              <CheckCircle2 className="w-3 h-3" /> {savedSignatureUrl ? "Use Saved Signature" : "Use Profile Signature"}
            </button>
          )}

          {!isUsingSaved && (
            <button
              type="button"
              onClick={clear}
              className="text-xs text-red-500 hover:text-red-700 font-bold flex items-center gap-1 cursor-pointer"
            >
              <Eraser className="w-3 h-3" /> Clear
            </button>
          )}
        </div>
      </div>

      {isUsingSaved && activeSavedUrl ? (
        <div className="w-full border-[3px] border-black bg-white rounded-none shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] p-4 flex flex-col items-center justify-center min-h-[8rem] md:min-h-[10rem] transition-all relative">
          <img
            src={activeSavedUrl}
            alt="Signature Preview"
            className="max-h-24 md:max-h-28 max-w-full object-contain pointer-events-none"
          />
          <div className="absolute bottom-2 right-2 text-[10px] text-gray-400 font-medium tracking-tight">
            {savedSignatureUrl ? "Recorded Digital Signature" : "Verified Profile Signature"}
          </div>
        </div>
      ) : (
        <div className="w-full border-[3px] border-black bg-white rounded-none shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] hover:shadow-[6px_6px_0px_0px_rgba(0,0,0,1)] transition-all cursor-crosshair relative">
          {isEmpty && (
            <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
              <span className="text-gray-300 font-black text-xl tracking-widest opacity-50 uppercase text-center px-4">
                Sign Here
              </span>
            </div>
          )}
          <SignatureCanvas
            ref={sigCanvas}
            onEnd={handleEnd}
            penColor="black"
            backgroundColor="rgba(0,0,0,0)"
            canvasProps={{ className: "w-full h-32 md:h-40" }}
          />
        </div>
      )}
    </div>
  )
}
