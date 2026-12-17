import { NextResponse } from "next/server"
import { getAccessInfo, hasAnyModule } from "@/lib/access"
import {
  getProductHoldReleaseData,
  upsertProductHoldReleaseRecord,
} from "@/lib/production/productHoldRelease"
import {
  PRODUCT_LAB_STATUS_EDIT_MODULE,
  type ProductDecisionCategoryValue,
  type ProductLabStatusValue,
  type ProductQaApprovalValue,
  type ProductSheetGroup,
} from "@/lib/production/productHoldReleaseTypes"

export const runtime = "nodejs"
export const maxDuration = 60

const MAX_BULK_ROWS = 500
const TEXT_FIELDS = [
  "totalPalletText",
  "dateVerifiedText",
  "decisionLabel",
  "qcCheckText",
  "labStatusText",
  "labResultLabel",
  "remarks",
] as const

const VALID_SHEETS = new Set<ProductSheetGroup>(["800MLX20", "800MLX12", "425MLX24", "425MLX6", "ALL"])
const VALID_DECISIONS = new Set<ProductDecisionCategoryValue>(["HOLD", "RELEASE", "DISPOSED", "INTERNAL"])
const VALID_LAB_STATUSES = new Set<ProductLabStatusValue>([
  "NOT_SENT",
  "SENT_TO_LAB",
  "PENDING_RESULT",
  "RESULT_RECEIVED",
])

const VALID_QA_APPROVALS = new Set<ProductQaApprovalValue>(["PENDING", "PASS", "FAIL"])
const VALID_QA_APPROVAL_MUTATIONS = new Set<ProductQaApprovalValue>(["PASS", "FAIL"])

export async function GET(request: Request) {
  const access = await getAccessInfo()
  if (!access || !hasAnyModule(access, ["PRODUCT_HOLD_RELEASE"])) {
    return NextResponse.json({ error: "Access denied. PRODUCT_HOLD_RELEASE module is required." }, { status: 403 })
  }

  try {
    const { searchParams } = new URL(request.url)
    const rawSheet = (searchParams.get("sheet") || "ALL").toUpperCase() as ProductSheetGroup
    const sheet: ProductSheetGroup = VALID_SHEETS.has(rawSheet) ? rawSheet : "ALL"
    const q = searchParams.get("q") || ""
    const weekParam = searchParams.get("week")
    const week = weekParam && /^\d+$/.test(weekParam) ? Number(weekParam) : null
    const month = searchParams.get("month") || ""
    const rawDecision = (searchParams.get("decision") || "ALL").toUpperCase()
    const decision =
      rawDecision === "ALL" || VALID_DECISIONS.has(rawDecision as ProductDecisionCategoryValue)
        ? (rawDecision as ProductDecisionCategoryValue | "ALL")
        : "ALL"
    const rawLabStatus = (searchParams.get("labStatus") || "ALL").toUpperCase()
    const labStatus =
      rawLabStatus === "ALL" || VALID_LAB_STATUSES.has(rawLabStatus as ProductLabStatusValue)
        ? (rawLabStatus as ProductLabStatusValue | "ALL")
        : "ALL"
    const rawQaApproval = (searchParams.get("qaApproval") || "ALL").toUpperCase()
    const qaApproval = VALID_QA_APPROVALS.has(rawQaApproval as ProductQaApprovalValue)
      ? (rawQaApproval as ProductQaApprovalValue)
      : "ALL"
    const sort = searchParams.get("sort") === "desc" ? "desc" : "asc"

    const data = await getProductHoldReleaseData({
      sheet,
      q,
      week,
      month,
      decision,
      labStatus,
      qaApproval,
      sort,
    })

    return NextResponse.json(data)
  } catch (error) {
    console.error("GET /api/production/product-hold-release error:", error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to load Product Hold & Release records." },
      { status: 500 },
    )
  }
}

type AccessInfo = NonNullable<Awaited<ReturnType<typeof getAccessInfo>>>

/** Validates one row update. Returns the upsert input, or an error message and HTTP status. */
function validateRowUpdate(
  body: Record<string, unknown>,
  access: AccessInfo,
): { ok: true; input: Parameters<typeof upsertProductHoldReleaseRecord>[0] } | { ok: false; error: string; status: number } {
  const productionDate = String(body?.productionDate || "").trim()
  const sku = String(body?.sku || "").trim().toUpperCase()
  const batchNo = String(body?.batchNo || "").trim().toUpperCase()
  const allocationType = String(body?.allocationType || "STANDARD").trim().toUpperCase()

  if (!/^\d{4}-\d{2}-\d{2}$/.test(productionDate) || !sku || !batchNo) {
    return { ok: false, error: "Missing or invalid row identity (productionDate, sku, batchNo).", status: 400 }
  }
  if (body.decisionCategory !== undefined && !VALID_DECISIONS.has(body.decisionCategory as ProductDecisionCategoryValue)) {
    return { ok: false, error: "Invalid decision category.", status: 400 }
  }
  if (body.labStatus !== undefined && !VALID_LAB_STATUSES.has(body.labStatus as ProductLabStatusValue)) {
    return { ok: false, error: "Invalid lab test status.", status: 400 }
  }
  if (body.qaApproval !== undefined && !VALID_QA_APPROVAL_MUTATIONS.has(body.qaApproval as ProductQaApprovalValue)) {
    return { ok: false, error: "Invalid QA approval.", status: 400 }
  }
  for (const field of TEXT_FIELDS) {
    if (body[field] !== undefined && typeof body[field] !== "string") {
      return { ok: false, error: `Invalid value for ${field}.`, status: 400 }
    }
  }
  if (
    (body.labStatusText !== undefined || body.labStatus !== undefined) &&
    !hasAnyModule(access, [PRODUCT_LAB_STATUS_EDIT_MODULE])
  ) {
    return {
      ok: false,
      error: "You do not have access to edit Lab Test Status. Ask an admin for the Edit Lab Test Status module.",
      status: 403,
    }
  }

  return {
    ok: true,
    input: {
      productionDate,
      sku,
      batchNo,
      allocationType,
      totalPalletText: body.totalPalletText as string | undefined,
      dateVerifiedText: body.dateVerifiedText as string | undefined,
      decisionCategory: body.decisionCategory as ProductDecisionCategoryValue | undefined,
      decisionLabel: body.decisionLabel as string | undefined,
      qcCheckText: body.qcCheckText as string | undefined,
      labStatus: body.labStatus as ProductLabStatusValue | undefined,
      labStatusText: body.labStatusText as string | undefined,
      labSentDate: body.labSentDate as string | null | undefined,
      labVendorName: body.labVendorName as string | undefined,
      labResultLabel: body.labResultLabel as string | undefined,
      qaApproval: body.qaApproval as ProductQaApprovalValue | undefined,
      remarks: body.remarks as string | undefined,
      note: body.note ? String(body.note) : undefined,
      actorId: access.userId,
      actorName: access.name || "User",
    },
  }
}

export async function PATCH(request: Request) {
  const access = await getAccessInfo()
  if (!access || !hasAnyModule(access, ["PRODUCT_HOLD_RELEASE"])) {
    return NextResponse.json({ error: "Access denied. PRODUCT_HOLD_RELEASE module is required." }, { status: 403 })
  }

  try {
    const body = await request.json()
    const checked = validateRowUpdate(body ?? {}, access)
    if (!checked.ok) {
      return NextResponse.json({ error: checked.error }, { status: checked.status })
    }

    const updated = await upsertProductHoldReleaseRecord(checked.input)
    return NextResponse.json({ success: true, record: updated })
  } catch (error) {
    console.error("PATCH /api/production/product-hold-release error:", error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to save changes." },
      { status: 500 },
    )
  }
}

/**
 * Bulk save for a block pasted from Excel: { updates: [row update, ...], note }. Every row is checked
 * first, so one bad row saves nothing. Rows are then saved one by one, each with its own audit trail.
 */
export async function PUT(request: Request) {
  const access = await getAccessInfo()
  if (!access || !hasAnyModule(access, ["PRODUCT_HOLD_RELEASE"])) {
    return NextResponse.json({ error: "Access denied. PRODUCT_HOLD_RELEASE module is required." }, { status: 403 })
  }

  try {
    const body = await request.json()
    const updates: unknown[] = Array.isArray(body?.updates) ? body.updates : []
    if (updates.length === 0) {
      return NextResponse.json({ error: "Nothing to save." }, { status: 400 })
    }
    if (updates.length > MAX_BULK_ROWS) {
      return NextResponse.json({ error: `Paste at most ${MAX_BULK_ROWS} rows at a time.` }, { status: 400 })
    }
    const note = body?.note ? String(body.note) : "Pasted from clipboard"

    const inputs: Array<Parameters<typeof upsertProductHoldReleaseRecord>[0]> = []
    for (let i = 0; i < updates.length; i++) {
      const raw = updates[i]
      if (!raw || typeof raw !== "object") {
        return NextResponse.json({ error: `Row ${i + 1}: invalid update.` }, { status: 400 })
      }
      const checked = validateRowUpdate({ ...(raw as Record<string, unknown>), note }, access)
      if (!checked.ok) {
        return NextResponse.json({ error: `Row ${i + 1}: ${checked.error}` }, { status: checked.status })
      }
      inputs.push(checked.input)
    }

    const records = []
    for (const input of inputs) {
      records.push(await upsertProductHoldReleaseRecord(input))
    }
    return NextResponse.json({ success: true, records })
  } catch (error) {
    console.error("PUT /api/production/product-hold-release error:", error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to save pasted values." },
      { status: 500 },
    )
  }
}
