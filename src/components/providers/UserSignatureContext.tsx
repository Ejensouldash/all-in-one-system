"use client"

import { createContext, useCallback, useContext, useState } from "react"

export interface UserSignatureRefreshResult {
  signatureUrl: string | null
  userName: string | null
  userEmail: string | null
  unauthenticated?: boolean
}

interface UserSignatureContextValue {
  userId: string | null
  userName: string | null
  userEmail: string | null
  signatureUrl: string | null
  refreshSignature: () => Promise<UserSignatureRefreshResult>
}

interface SignatureOverride {
  forUserId: string | null
  forInitialUrl: string | null
  signatureUrl: string | null
  userName: string | null
  userEmail: string | null
}

const UserSignatureContext = createContext<UserSignatureContextValue | null>(null)

export function UserSignatureProvider({
  userId = null,
  userName = null,
  userEmail = null,
  initialSignatureUrl = null,
  children,
}: {
  userId?: string | null
  userName?: string | null
  userEmail?: string | null
  initialSignatureUrl?: string | null
  children: React.ReactNode
}) {
  const [override, setOverride] = useState<SignatureOverride | null>(null)

  const normalizedUserId = userId || null
  const normalizedInitialUrl = initialSignatureUrl || null
  const hasMatchingOverride =
    override !== null &&
    override.forUserId === normalizedUserId &&
    override.forInitialUrl === normalizedInitialUrl

  const signatureUrl = hasMatchingOverride ? override.signatureUrl : normalizedInitialUrl
  const resolvedName = hasMatchingOverride ? override.userName : userName || null
  const resolvedEmail = hasMatchingOverride ? override.userEmail : userEmail || null

  const refreshSignature = useCallback(async (): Promise<UserSignatureRefreshResult> => {
    const res = await fetch("/api/users/me/signature", {
      method: "GET",
      cache: "no-store",
      credentials: "same-origin",
    })

    if (res.status === 401) {
      return {
        signatureUrl: null,
        userName: null,
        userEmail: null,
        unauthenticated: true,
      }
    }

    const payload = await res.json().catch(() => null)
    if (!res.ok || !payload?.success) {
      throw new Error(payload?.error || `Failed to load profile signature (${res.status})`)
    }

    const nextUrl: string | null = payload.data?.signatureUrl || null
    const nextName: string | null = payload.data?.name ?? (userName || null)
    const nextEmail: string | null = payload.data?.email ?? (userEmail || null)

    setOverride({
      forUserId: normalizedUserId,
      forInitialUrl: normalizedInitialUrl,
      signatureUrl: nextUrl,
      userName: nextName,
      userEmail: nextEmail,
    })

    return {
      signatureUrl: nextUrl,
      userName: nextName,
      userEmail: nextEmail,
    }
  }, [normalizedInitialUrl, normalizedUserId, userEmail, userName])

  return (
    <UserSignatureContext.Provider
      value={{
        userId: normalizedUserId,
        userName: resolvedName,
        userEmail: resolvedEmail,
        signatureUrl,
        refreshSignature,
      }}
    >
      {children}
    </UserSignatureContext.Provider>
  )
}

export function useUserSignature(): UserSignatureContextValue | null {
  return useContext(UserSignatureContext)
}
