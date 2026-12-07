import "server-only"

import { prisma } from "@/lib/prisma"
import type { CorporateSyncStatus, ExecutiveChangeType } from "@prisma/client"
import { fetchCorporateSourceUrl } from "./fetchers"
import {
  extractExecutivesFromMedia,
  extractExecutivesFromText,
  extractExecutivesViaWebSearch,
} from "./gemini-extractor"
import { normalizeAndMergeCandidates } from "./normalizer"
import type {
  CorporateSourceRoleValue,
  ExtractedExecutiveCandidate,
  NormalizedExecutiveCandidate,
} from "./types"

export interface SyncOutcomeSummary {
  syncRunId: string
  organizationId: string
  organizationShortName: string
  status: CorporateSyncStatus
  methodUsed: string
  extractedCount: number
  addedCount: number
  updatedCount: number
  unchangedCount: number
  flaggedCount: number
  durationMs: number
  warnings: string[]
  errorMessage: string | null
}

async function applyExtractedExecutivesToDb(params: {
  organizationId: string
  syncRunId: string
  candidates: NormalizedExecutiveCandidate[]
  allowFlagMissing: boolean
}) {
  const { organizationId, syncRunId, candidates, allowFlagMissing } = params
  const now = new Date()

  const existingRows = await prisma.corporateExecutive.findMany({
    where: { organizationId },
  })
  const existingByKey = new Map(existingRows.map((r) => [r.normalizedName, r]))
  const seenKeys = new Set<string>()

  let addedCount = 0
  let updatedCount = 0
  let unchangedCount = 0
  let flaggedCount = 0

  const changeEvents: Array<{
    syncRunId: string
    organizationId: string
    executiveId: string
    executiveName: string
    changeType: ExecutiveChangeType
    fieldName?: string | null
    oldValue?: string | null
    newValue?: string | null
  }> = []

  for (const cand of candidates) {
    seenKeys.add(cand.normalizedName)
    const existing = existingByKey.get(cand.normalizedName)

    if (!existing) {
      const created = await prisma.corporateExecutive.create({
        data: {
          organizationId,
          salutation: cand.salutation,
          fullName: cand.fullName,
          normalizedName: cand.normalizedName,
          designation: cand.designation,
          division: cand.division,
          seniority: cand.seniority,
          email: cand.email,
          phone: cand.phone,
          officeLocation: cand.officeLocation,
          sourceUrl: cand.sourceUrl,
          confidence: cand.confidence,
          status: "ACTIVE",
          firstSeenAt: now,
          lastSeenAt: now,
        },
      })
      addedCount += 1
      changeEvents.push({
        syncRunId,
        organizationId,
        executiveId: created.id,
        executiveName: [cand.salutation, cand.fullName].filter(Boolean).join(" "),
        changeType: "ADDED",
        fieldName: "designation",
        newValue: cand.designation,
      })
      continue
    }

    // If manually edited by a corporate admin, never overwrite their curated fields.
    if (existing.manuallyEdited) {
      await prisma.corporateExecutive.update({
        where: { id: existing.id },
        data: { lastSeenAt: now },
      })
      unchangedCount += 1
      continue
    }

    const displayName = [cand.salutation ?? existing.salutation, existing.fullName]
      .filter(Boolean)
      .join(" ")

    const updates: Record<string, unknown> = {
      lastSeenAt: now,
    }
    let hasMeaningfulChange = false

    // Reactivate if previously flagged or inactive
    if (existing.status !== "ACTIVE") {
      updates.status = "ACTIVE"
      hasMeaningfulChange = true
      changeEvents.push({
        syncRunId,
        organizationId,
        executiveId: existing.id,
        executiveName: displayName,
        changeType: "REACTIVATED",
        fieldName: "status",
        oldValue: existing.status,
        newValue: "ACTIVE",
      })
    }

    if (
      cand.designation &&
      cand.designation.toLowerCase() !== existing.designation.toLowerCase()
    ) {
      updates.designation = cand.designation
      updates.seniority = cand.seniority
      hasMeaningfulChange = true
      changeEvents.push({
        syncRunId,
        organizationId,
        executiveId: existing.id,
        executiveName: displayName,
        changeType: "TITLE_CHANGED",
        fieldName: "designation",
        oldValue: existing.designation,
        newValue: cand.designation,
      })
    }

    if (
      cand.division &&
      cand.division.toLowerCase() !== (existing.division ?? "").toLowerCase()
    ) {
      updates.division = cand.division
      hasMeaningfulChange = true
      changeEvents.push({
        syncRunId,
        organizationId,
        executiveId: existing.id,
        executiveName: displayName,
        changeType: "DIVISION_CHANGED",
        fieldName: "division",
        oldValue: existing.division,
        newValue: cand.division,
      })
    }

    if (cand.email && cand.email !== existing.email) {
      updates.email = cand.email
      hasMeaningfulChange = true
      changeEvents.push({
        syncRunId,
        organizationId,
        executiveId: existing.id,
        executiveName: displayName,
        changeType: "CONTACT_CHANGED",
        fieldName: "email",
        oldValue: existing.email,
        newValue: cand.email,
      })
    }

    if (cand.phone && cand.phone !== existing.phone) {
      updates.phone = cand.phone
      hasMeaningfulChange = true
      changeEvents.push({
        syncRunId,
        organizationId,
        executiveId: existing.id,
        executiveName: displayName,
        changeType: "CONTACT_CHANGED",
        fieldName: "phone",
        oldValue: existing.phone,
        newValue: cand.phone,
      })
    }

    if (cand.salutation && cand.salutation !== existing.salutation) {
      updates.salutation = cand.salutation
    }
    if (cand.officeLocation && !existing.officeLocation) {
      updates.officeLocation = cand.officeLocation
    }
    if (cand.sourceUrl) {
      updates.sourceUrl = cand.sourceUrl
    }
    if (cand.confidence) {
      updates.confidence = cand.confidence
    }

    await prisma.corporateExecutive.update({
      where: { id: existing.id },
      data: updates,
    })

    if (hasMeaningfulChange) {
      updatedCount += 1
    } else {
      unchangedCount += 1
    }
  }

  // Flag missing active executives as NEEDS_VERIFICATION instead of deleting them
  if (allowFlagMissing && candidates.length >= 2) {
    for (const existing of existingRows) {
      if (
        existing.status === "ACTIVE" &&
        !existing.manuallyEdited &&
        !seenKeys.has(existing.normalizedName)
      ) {
        await prisma.corporateExecutive.update({
          where: { id: existing.id },
          data: { status: "NEEDS_VERIFICATION" },
        })
        flaggedCount += 1
        changeEvents.push({
          syncRunId,
          organizationId,
          executiveId: existing.id,
          executiveName: [existing.salutation, existing.fullName].filter(Boolean).join(" "),
          changeType: "MISSING_FROM_SOURCE",
          fieldName: "status",
          oldValue: "ACTIVE",
          newValue: "NEEDS_VERIFICATION",
        })
      }
    }
  }

  if (changeEvents.length > 0) {
    await prisma.corporateExecutiveChange.createMany({
      data: changeEvents,
    })
  }

  return { addedCount, updatedCount, unchangedCount, flaggedCount }
}

export async function syncCorporateOrganization(
  organizationId: string,
  triggeredById?: string | null
): Promise<SyncOutcomeSummary> {
  const startedAt = Date.now()

  const org = await prisma.corporateOrganization.findUnique({
    where: { id: organizationId },
    include: {
      sourceUrls: {
        where: { isActive: true },
        orderBy: { createdAt: "asc" },
      },
    },
  })

  if (!org) {
    throw new Error("Corporate organization not found.")
  }

  if (org.extractionMode === "MANUAL_ONLY") {
    throw new Error(
      `${org.shortName} is set to Manual Only. Use "Manual / Document Upload" or change its extraction mode.`
    )
  }

  const syncRun = await prisma.corporateSyncRun.create({
    data: {
      organizationId: org.id,
      triggeredById: triggeredById ?? null,
      status: "RUNNING",
    },
  })

  const warnings: string[] = []
  const rawCandidates: ExtractedExecutiveCandidate[] = []
  const methodsUsed: string[] = []
  let blockedCount = 0
  let fetchedSuccessCount = 0

  try {
    const shouldTryDirectUrls =
      org.sourceUrls.length > 0 &&
      (org.extractionMode === "DIRECT_URL" || org.extractionMode === "AUTO_HYBRID")

    if (shouldTryDirectUrls) {
      // Fetch management/org-chart URLs first, then staff directories
      const sortedUrls = [...org.sourceUrls].sort((a, b) => {
        const rank: Record<string, number> = {
          MANAGEMENT_TEAM: 1,
          ORG_CHART: 2,
          GENERAL: 3,
          STAFF_DIRECTORY: 4,
        }
        return (rank[a.role] ?? 3) - (rank[b.role] ?? 3)
      })

      for (const source of sortedUrls) {
        const fetched = await fetchCorporateSourceUrl(
          source.url,
          source.role as CorporateSourceRoleValue,
          source.adapterKey
        )

        await prisma.corporateSourceUrl.update({
          where: { id: source.id },
          data: {
            lastHttpStatus: fetched.httpStatus,
            lastFetchedAt: new Date(),
          },
        })

        warnings.push(...fetched.warnings)

        if (fetched.blocked) {
          blockedCount += 1
          continue
        }

        if (!fetched.ok) {
          continue
        }

        fetchedSuccessCount += 1

        if (fetched.cleanedText.length >= 80) {
          const textResult = await extractExecutivesFromText({
            orgName: org.name,
            sourceUrl: source.url,
            sourceRole: source.role as CorporateSourceRoleValue,
            text: fetched.cleanedText,
            includeOnlyExecutives: org.includeOnlyExecutives,
            customInstructions: org.customInstructions,
          })
          rawCandidates.push(...textResult.candidates)
          warnings.push(...textResult.warnings)
          if (!methodsUsed.includes("DIRECT_URL_AI")) {
            methodsUsed.push("DIRECT_URL_AI")
          }
        }

        for (const asset of fetched.mediaAssets) {
          const mediaResult = await extractExecutivesFromMedia({
            orgName: org.name,
            sourceUrl: asset.url,
            sourceRole: source.role as CorporateSourceRoleValue,
            mimeType: asset.mimeType,
            base64Data: asset.base64Data,
            includeOnlyExecutives: org.includeOnlyExecutives,
            customInstructions: org.customInstructions,
          })
          rawCandidates.push(...mediaResult.candidates)
          warnings.push(...mediaResult.warnings)
          if (!methodsUsed.includes("VISION_ORG_CHART")) {
            methodsUsed.push("VISION_ORG_CHART")
          }
        }
      }
    }

    // Use Gemini Search Grounding when:
    // 1. Mode is WEB_SEARCH, OR
    // 2. Mode is AUTO_HYBRID and either no URLs exist or direct URLs yielded 0 executives
    const shouldRunWebSearch =
      org.extractionMode === "WEB_SEARCH" ||
      (org.extractionMode === "AUTO_HYBRID" && rawCandidates.length === 0)

    if (shouldRunWebSearch) {
      if (org.extractionMode === "AUTO_HYBRID" && org.sourceUrls.length > 0) {
        warnings.push(
          "Direct URL extraction returned no records; fell back to AI Web Search Grounding."
        )
      }
      const searchResult = await extractExecutivesViaWebSearch({
        orgName: org.name,
        shortName: org.shortName,
        officialDomain: org.officialDomain,
        includeOnlyExecutives: org.includeOnlyExecutives,
        customInstructions: org.customInstructions,
      })
      rawCandidates.push(...searchResult.candidates)
      warnings.push(...searchResult.warnings)
      methodsUsed.push("WEB_SEARCH_GROUNDING")
    }

    const merged = normalizeAndMergeCandidates(rawCandidates, {
      includeOnlyExecutives: org.includeOnlyExecutives,
    })

    const durationMs = Date.now() - startedAt
    const methodUsed = methodsUsed.join(" + ") || "NONE"

    // Determine final status
    let finalStatus: CorporateSyncStatus = "SUCCESS"
    let errorMessage: string | null = null

    if (merged.length === 0) {
      if (blockedCount > 0 && fetchedSuccessCount === 0 && !shouldRunWebSearch) {
        finalStatus = "BLOCKED"
        errorMessage =
          "Source website blocked automated access (WAF/CAPTCHA). Use the Manual / Upload PDF or Screenshot option."
      } else {
        finalStatus = "FAILED"
        errorMessage =
          warnings[0] ||
          "No executive records could be extracted. Try updating the source URL or uploading a PDF/screenshot manually."
      }
    } else if (
      shouldTryDirectUrls &&
      fetchedSuccessCount < org.sourceUrls.length &&
      org.sourceUrls.length > 1
    ) {
      finalStatus = "PARTIAL"
    }

    let counts = {
      addedCount: 0,
      updatedCount: 0,
      unchangedCount: 0,
      flaggedCount: 0,
    }

    if (merged.length > 0) {
      counts = await applyExtractedExecutivesToDb({
        organizationId: org.id,
        syncRunId: syncRun.id,
        candidates: merged,
        allowFlagMissing: finalStatus === "SUCCESS",
      })
    }

    const statusSummaryMessage =
      errorMessage ||
      `Synced ${merged.length} executives (+${counts.addedCount} new, ${counts.updatedCount} updated${
        counts.flaggedCount > 0 ? `, ${counts.flaggedCount} to verify` : ""
      }).`

    await prisma.corporateSyncRun.update({
      where: { id: syncRun.id },
      data: {
        status: finalStatus,
        methodUsed,
        addedCount: counts.addedCount,
        updatedCount: counts.updatedCount,
        unchangedCount: counts.unchangedCount,
        flaggedCount: counts.flaggedCount,
        durationMs,
        errorMessage,
        warnings,
        completedAt: new Date(),
      },
    })

    await prisma.corporateOrganization.update({
      where: { id: org.id },
      data: {
        lastSyncedAt: new Date(),
        lastSyncStatus: finalStatus,
        lastSyncMessage: statusSummaryMessage,
      },
    })

    return {
      syncRunId: syncRun.id,
      organizationId: org.id,
      organizationShortName: org.shortName,
      status: finalStatus,
      methodUsed,
      extractedCount: merged.length,
      ...counts,
      durationMs,
      warnings,
      errorMessage,
    }
  } catch (err) {
    const durationMs = Date.now() - startedAt
    const errorMessage = err instanceof Error ? err.message : "Unexpected sync error."

    await prisma.corporateSyncRun.update({
      where: { id: syncRun.id },
      data: {
        status: "FAILED",
        methodUsed: methodsUsed.join(" + ") || "ERROR",
        durationMs,
        errorMessage,
        warnings,
        completedAt: new Date(),
      },
    })

    await prisma.corporateOrganization.update({
      where: { id: org.id },
      data: {
        lastSyncedAt: new Date(),
        lastSyncStatus: "FAILED",
        lastSyncMessage: errorMessage,
      },
    })

    return {
      syncRunId: syncRun.id,
      organizationId: org.id,
      organizationShortName: org.shortName,
      status: "FAILED",
      methodUsed: methodsUsed.join(" + ") || "ERROR",
      extractedCount: 0,
      addedCount: 0,
      updatedCount: 0,
      unchangedCount: 0,
      flaggedCount: 0,
      durationMs,
      warnings,
      errorMessage,
    }
  }
}

export async function importManualCorporateExecutives(params: {
  organizationId: string
  triggeredById?: string | null
  rawText?: string | null
  fileBuffer?: Buffer | null
  fileMimeType?: string | null
  sourceLabel?: string | null
  includeOnlyExecutives?: boolean
}): Promise<SyncOutcomeSummary> {
  const startedAt = Date.now()

  const org = await prisma.corporateOrganization.findUnique({
    where: { id: params.organizationId },
  })
  if (!org) throw new Error("Corporate organization not found.")

  const syncRun = await prisma.corporateSyncRun.create({
    data: {
      organizationId: org.id,
      triggeredById: params.triggeredById ?? null,
      status: "RUNNING",
    },
  })

  try {
    const rawCandidates: ExtractedExecutiveCandidate[] = []
    const warnings: string[] = []
    let methodUsed = "MANUAL_AI_IMPORT"

    const filterExecs =
      params.includeOnlyExecutives ?? org.includeOnlyExecutives

    if (params.fileBuffer && params.fileMimeType) {
      methodUsed = "MANUAL_DOCUMENT_VISION"
      const mediaResult = await extractExecutivesFromMedia({
        orgName: org.name,
        sourceUrl: params.sourceLabel ?? null,
        sourceRole: "ORG_CHART",
        mimeType: params.fileMimeType,
        base64Data: params.fileBuffer.toString("base64"),
        includeOnlyExecutives: filterExecs,
        customInstructions: org.customInstructions,
      })
      rawCandidates.push(...mediaResult.candidates)
      warnings.push(...mediaResult.warnings)
    } else if (params.rawText && params.rawText.trim().length > 10) {
      methodUsed = "MANUAL_TEXT_AI"
      const textResult = await extractExecutivesFromText({
        orgName: org.name,
        sourceUrl: params.sourceLabel ?? null,
        sourceRole: "MANAGEMENT_TEAM",
        text: params.rawText.trim(),
        includeOnlyExecutives: filterExecs,
        customInstructions: org.customInstructions,
      })
      rawCandidates.push(...textResult.candidates)
      warnings.push(...textResult.warnings)
    } else {
      throw new Error("Please paste webpage text or upload a PDF/image file.")
    }

    const merged = normalizeAndMergeCandidates(rawCandidates, {
      includeOnlyExecutives: filterExecs,
    })

    const durationMs = Date.now() - startedAt
    if (merged.length === 0) {
      const errorMessage =
        "AI could not detect any executive names/titles in the provided content."
      await prisma.corporateSyncRun.update({
        where: { id: syncRun.id },
        data: {
          status: "FAILED",
          methodUsed,
          durationMs,
          errorMessage,
          warnings,
          completedAt: new Date(),
        },
      })
      return {
        syncRunId: syncRun.id,
        organizationId: org.id,
        organizationShortName: org.shortName,
        status: "FAILED",
        methodUsed,
        extractedCount: 0,
        addedCount: 0,
        updatedCount: 0,
        unchangedCount: 0,
        flaggedCount: 0,
        durationMs,
        warnings,
        errorMessage,
      }
    }

    // Never flag missing records during a manual snippet upload
    const counts = await applyExtractedExecutivesToDb({
      organizationId: org.id,
      syncRunId: syncRun.id,
      candidates: merged,
      allowFlagMissing: false,
    })

    const summaryMsg = `Imported ${merged.length} executives (+${counts.addedCount} new, ${counts.updatedCount} updated).`

    await prisma.corporateSyncRun.update({
      where: { id: syncRun.id },
      data: {
        status: "SUCCESS",
        methodUsed,
        addedCount: counts.addedCount,
        updatedCount: counts.updatedCount,
        unchangedCount: counts.unchangedCount,
        flaggedCount: counts.flaggedCount,
        durationMs,
        warnings,
        completedAt: new Date(),
      },
    })

    await prisma.corporateOrganization.update({
      where: { id: org.id },
      data: {
        lastSyncedAt: new Date(),
        lastSyncStatus: "SUCCESS",
        lastSyncMessage: summaryMsg,
      },
    })

    return {
      syncRunId: syncRun.id,
      organizationId: org.id,
      organizationShortName: org.shortName,
      status: "SUCCESS",
      methodUsed,
      extractedCount: merged.length,
      ...counts,
      durationMs,
      warnings,
      errorMessage: null,
    }
  } catch (err) {
    const durationMs = Date.now() - startedAt
    const errorMessage = err instanceof Error ? err.message : "Manual import failed."
    await prisma.corporateSyncRun.update({
      where: { id: syncRun.id },
      data: {
        status: "FAILED",
        durationMs,
        errorMessage,
        completedAt: new Date(),
      },
    })
    return {
      syncRunId: syncRun.id,
      organizationId: org.id,
      organizationShortName: org.shortName,
      status: "FAILED",
      methodUsed: "MANUAL_IMPORT",
      extractedCount: 0,
      addedCount: 0,
      updatedCount: 0,
      unchangedCount: 0,
      flaggedCount: 0,
      durationMs,
      warnings: [],
      errorMessage,
    }
  }
}
