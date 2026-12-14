"use client"

import { useRef, useState, useEffect, useCallback } from "react"
import SignatureCanvas from "react-signature-canvas"
import {
  Eraser,
  PenTool,
  CheckCircle2,
  RefreshCw,
  Loader2,
  AlertTriangle,
  Info,
} from "lucide-react"
import { isSelectedStaffCurrentUser } from "@/lib/gmpStaff"
import { useUserSignature } from "@/components/providers/UserSignatureContext"

interface SignaturePadClientProps {
  onSave: (signatureValue: string | null) => void
  label?: string
  savedSignatureUrl?: string | null
  autoLoadSaved?: boolean
  watchFieldName?: string
  currentUserName?: string | null
  clearSignal?: number
}

interface LiveSignatureResult {
  signatureUrl: string | null
  userName: string | null
  userEmail: string | null
  authenticated: boolean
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
  const userSigCtx = useUserSignature()
  const rootRef = useRef<HTMLDivElement>(null)
  const sigCanvas = useRef<SignatureCanvas>(null)
  const onSaveRef = useRef(onSave)

  const hasManualStrokeRef = useRef(false)
  const hasAutoLoadedProfileRef = useRef(false)
  const hasAttemptedLiveCheckRef = useRef(false)
  const prevClearSignalRef = useRef(clearSignal)
  const lastEmittedRef = useRef<string | null>(null)

  const [drawnIsEmpty, setDrawnIsEmpty] = useState(true)
  const [drawnClearKey, setDrawnClearKey] = useState<number | undefined>(clearSignal)
  const [lastEmittedState, setLastEmittedState] = useState<string | null>(null)
  const [liveResult, setLiveResult] = useState<LiveSignatureResult | null>(null)
  const [manualModeKey, setManualModeKey] = useState<string | null>(null)
  const [isLoadingProfile, setIsLoadingProfile] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null)
  const [watchedFieldValue, setWatchedFieldValue] = useState("")

  useEffect(() => {
    onSaveRef.current = onSave
  }, [onSave])

  const emitSave = useCallback((val: string | null) => {
    lastEmittedRef.current = val
    setLastEmittedState(val)
    onSaveRef.current(val)
  }, [])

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
        emitSave(null)
      })
    }

    formEl.addEventListener("change", handleChange)
    formEl.addEventListener("reset", handleReset)
    return () => {
      formEl.removeEventListener("change", handleChange)
      formEl.removeEventListener("reset", handleReset)
    }
  }, [emitSave, watchFieldName])

  const effectiveAutoLoad = watchFieldName
    ? isSelectedStaffCurrentUser(watchedFieldValue, currentUserName ?? userSigCtx?.userName)
    : autoLoadSaved

  // Ignore parent-echoed values (e.g. UVMachineForm/PMWorkspace passing output state back into savedSignatureUrl)
  const externalPropUrl =
    savedSignatureUrl && savedSignatureUrl !== lastEmittedState ? savedSignatureUrl : null

  const modeKey = `${externalPropUrl ?? ""}|${effectiveAutoLoad}|${clearSignal ?? 0}`
  const profileUrl = liveResult !== null ? liveResult.signatureUrl : userSigCtx?.signatureUrl ?? null
  const activeSavedUrl = externalPropUrl || (effectiveAutoLoad ? profileUrl : null)
  const imageError = Boolean(activeSavedUrl && failedImageUrl === activeSavedUrl)
  const isUsingSaved = Boolean(activeSavedUrl && manualModeKey !== modeKey && !imageError)
  const isEmpty = drawnIsEmpty || drawnClearKey !== clearSignal

  const isAuthenticated =
    liveResult !== null ? liveResult.authenticated : Boolean(userSigCtx?.userId)
  const hasCheckedProfile =
    Boolean(profileUrl) || liveResult !== null || loadError !== null
  const accountDisplay =
    liveResult?.userEmail ||
    liveResult?.userName ||
    userSigCtx?.userEmail ||
    userSigCtx?.userName ||
    currentUserName ||
    null

  const fetchLiveProfileSignature = useCallback(
    async (options?: { forceActivate?: boolean }) => {
      try {
        setIsLoadingProfile(true)
        setLoadError(null)
        setFailedImageUrl(null)

        if (userSigCtx) {
          const result = await userSigCtx.refreshSignature()
          if (result.unauthenticated) {
            setLiveResult({
              signatureUrl: null,
              userName: null,
              userEmail: null,
              authenticated: false,
            })
            return
          }

          setLiveResult({
            signatureUrl: result.signatureUrl,
            userName: result.userName,
            userEmail: result.userEmail,
            authenticated: true,
          })

          if (result.signatureUrl && (options?.forceActivate || (!hasManualStrokeRef.current && effectiveAutoLoad))) {
            if (options?.forceActivate) {
              hasManualStrokeRef.current = false
              setManualModeKey(null)
            }
            hasAutoLoadedProfileRef.current = true
            emitSave(result.signatureUrl)
          }
          return
        }

        const res = await fetch("/api/users/me/signature", {
          method: "GET",
          cache: "no-store",
          credentials: "same-origin",
        })

        if (res.status === 401) {
          setLiveResult({
            signatureUrl: null,
            userName: null,
            userEmail: null,
            authenticated: false,
          })
          return
        }

        const payload = await res.json().catch(() => null)
        if (!res.ok || !payload?.success) {
          throw new Error(payload?.error || `Ralat (${res.status}) semasa menyemak tandatangan profil`)
        }

        const liveUrl: string | null = payload.data?.signatureUrl || null
        setLiveResult({
          signatureUrl: liveUrl,
          userName: payload.data?.name || null,
          userEmail: payload.data?.email || null,
          authenticated: true,
        })

        if (liveUrl && (options?.forceActivate || (!hasManualStrokeRef.current && effectiveAutoLoad))) {
          if (options?.forceActivate) {
            hasManualStrokeRef.current = false
            setManualModeKey(null)
          }
          hasAutoLoadedProfileRef.current = true
          emitSave(liveUrl)
        }
      } catch (err: unknown) {
        console.error("Failed to load user profile signature:", err)
        const message =
          err instanceof Error ? err.message : "Gagal menyemak tandatangan profil."
        setLoadError(message)
      } finally {
        setIsLoadingProfile(false)
      }
    },
    [effectiveAutoLoad, emitSave, userSigCtx]
  )

  // Sync persisted record signature output and auto-loaded profile signatures safely
  useEffect(() => {
    if (externalPropUrl) {
      hasAutoLoadedProfileRef.current = false
      hasManualStrokeRef.current = false
      if (manualModeKey !== modeKey && failedImageUrl !== externalPropUrl) {
        if (lastEmittedRef.current !== externalPropUrl) {
          lastEmittedRef.current = externalPropUrl
          onSaveRef.current(externalPropUrl)
        }
      }
      return
    }

    if (!effectiveAutoLoad) {
      if (hasAutoLoadedProfileRef.current) {
        hasAutoLoadedProfileRef.current = false
        sigCanvas.current?.clear()
        lastEmittedRef.current = null
        onSaveRef.current(null)
      }
      return
    }

    if (hasManualStrokeRef.current || manualModeKey === modeKey) return

    if (profileUrl && failedImageUrl !== profileUrl) {
      hasAutoLoadedProfileRef.current = true
      if (lastEmittedRef.current !== profileUrl) {
        lastEmittedRef.current = profileUrl
        onSaveRef.current(profileUrl)
      }
      return
    }

    if (!profileUrl && !hasAttemptedLiveCheckRef.current) {
      hasAttemptedLiveCheckRef.current = true
      void fetchLiveProfileSignature()
    }
  }, [
    effectiveAutoLoad,
    externalPropUrl,
    failedImageUrl,
    fetchLiveProfileSignature,
    manualModeKey,
    modeKey,
    profileUrl,
  ])

  // Clear canvas cleanly when controlled callers increment clearSignal
  useEffect(() => {
    if (prevClearSignalRef.current === clearSignal) return
    prevClearSignalRef.current = clearSignal
    sigCanvas.current?.clear()
    hasManualStrokeRef.current = false
    hasAutoLoadedProfileRef.current = false
    lastEmittedRef.current = null
    onSaveRef.current(null)
  }, [clearSignal])

  const handleUseSaved = () => {
    if (!activeSavedUrl) return
    hasManualStrokeRef.current = false
    hasAutoLoadedProfileRef.current = !externalPropUrl
    setManualModeKey(null)
    setFailedImageUrl(null)
    setLoadError(null)
    emitSave(activeSavedUrl)
  }

  const handleSwitchToManual = () => {
    hasAutoLoadedProfileRef.current = false
    hasManualStrokeRef.current = false
    setManualModeKey(modeKey)
    sigCanvas.current?.clear()
    setDrawnIsEmpty(true)
    emitSave(null)
  }

  const handleRefreshProfile = () => {
    hasManualStrokeRef.current = false
    setManualModeKey(null)
    void fetchLiveProfileSignature({ forceActivate: true })
  }

  const handleImageError = () => {
    if (activeSavedUrl) {
      setFailedImageUrl(activeSavedUrl)
    }
    hasAutoLoadedProfileRef.current = false
    emitSave(null)
  }

  const clear = () => {
    sigCanvas.current?.clear()
    hasManualStrokeRef.current = false
    hasAutoLoadedProfileRef.current = false
    setDrawnIsEmpty(true)
    emitSave(null)
  }

  const handleEnd = () => {
    if (sigCanvas.current?.isEmpty()) {
      hasManualStrokeRef.current = false
      setDrawnIsEmpty(true)
      emitSave(null)
    } else {
      hasManualStrokeRef.current = true
      hasAutoLoadedProfileRef.current = false
      setDrawnClearKey(clearSignal)
      setDrawnIsEmpty(false)
      emitSave(sigCanvas.current?.getTrimmedCanvas().toDataURL("image/png") || null)
    }
  }

  return (
    <div ref={rootRef} className="flex flex-col items-center w-full">
      <div className="w-full flex flex-wrap justify-between items-center gap-2 mb-2">
        <div className="flex items-center gap-2">
          <label className="text-xs font-black uppercase tracking-wider text-gray-700">
            {label}
          </label>
          {isUsingSaved && activeSavedUrl && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-green-100 text-green-800 border border-green-200">
              <CheckCircle2 className="w-3 h-3 mr-1 text-green-600" /> {externalPropUrl ? "Saved" : "Profile"}
            </span>
          )}
          {isLoadingProfile && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
              <Loader2 className="w-3 h-3 mr-1 animate-spin" /> Loading profile...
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
              <CheckCircle2 className="w-3 h-3" /> {externalPropUrl ? "Use Saved Signature" : "Use Profile Signature"}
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
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={activeSavedUrl}
            alt="Signature Preview"
            onError={handleImageError}
            className="max-h-24 md:max-h-28 max-w-full object-contain pointer-events-none"
          />
          <div className="absolute bottom-2 right-2 text-[10px] text-gray-400 font-medium tracking-tight">
            {externalPropUrl ? "Recorded Digital Signature" : "Verified Profile Signature"}
          </div>
        </div>
      ) : (
        <div className="w-full border-[3px] border-black bg-white rounded-none shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] hover:shadow-[6px_6px_0px_0px_rgba(0,0,0,1)] transition-all cursor-crosshair relative">
          {isEmpty && (
            <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
              {isLoadingProfile ? (
                <span className="text-gray-400 font-bold text-sm tracking-wide flex items-center gap-2 uppercase text-center px-4">
                  <Loader2 className="w-4 h-4 animate-spin" /> Memuatkan tandatangan profil...
                </span>
              ) : (
                <span className="text-gray-300 font-black text-xl tracking-widest opacity-50 uppercase text-center px-4">
                  Sign Here
                </span>
              )}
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

      {effectiveAutoLoad && !externalPropUrl && (loadError || imageError) && (
        <div className="w-full mt-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 font-medium">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            {imageError
              ? "Imej tandatangan profil gagal dimuat. Anda boleh lukis manual di atas atau cuba semula."
              : `${loadError}. Anda boleh lukis manual di atas atau cuba semula.`}
          </span>
          <button
            type="button"
            onClick={handleRefreshProfile}
            disabled={isLoadingProfile}
            className="inline-flex items-center gap-1 font-bold text-amber-800 hover:text-amber-950 underline cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${isLoadingProfile ? "animate-spin" : ""}`} />
            Cuba Semula
          </button>
        </div>
      )}

      {effectiveAutoLoad &&
        !externalPropUrl &&
        !loadError &&
        !imageError &&
        !isLoadingProfile &&
        !profileUrl &&
        hasCheckedProfile &&
        isAuthenticated && (
          <div className="w-full mt-2 px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-600 text-[11px] flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <span>
                Tiada tandatangan profil ditemui untuk{" "}
                <strong className="text-slate-800">{accountDisplay || "akaun semasa"}</strong>.
              </span>
            </span>
            <button
              type="button"
              onClick={handleRefreshProfile}
              disabled={isLoadingProfile}
              className="inline-flex items-center gap-1 font-bold text-purple-600 hover:text-purple-800 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3 h-3 ${isLoadingProfile ? "animate-spin" : ""}`} />
              Semak Semula
            </button>
          </div>
        )}
    </div>
  )
}
