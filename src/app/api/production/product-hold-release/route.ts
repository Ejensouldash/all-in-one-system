import { NextResponse } from "next/server"
import { getAccessInfo, hasAnyModule } from "@/lib/access"
import {
  getProductHoldReleaseData,
  upsertProductHoldReleaseRecord,
} from "@/lib/production/productHoldRelease"
import type {
  ProductDecisionCategoryValue,
  ProductLabStatusValue,
  ProductQaApprovalValue,
  ProductSheetGroup,
} from "@/lib/production/productHoldReleaseTypes"

export const runtime = "nodejs"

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

export async function PATCH(request: Request) {
  const access = await getAccessInfo()
  if (!access || !hasAnyModule(access, ["PRODUCT_HOLD_RELEASE"])) {
    return NextResponse.json({ error: "Access denied. PRODUCT_HOLD_RELEASE module is required." }, { status: 403 })
  }

  try {
    const body = await request.json()
    const productionDate = String(body?.productionDate || "").trim()
    const sku = String(body?.sku || "").trim().toUpperCase()
    const batchNo = String(body?.batchNo || "").trim().toUpperCase()
    const allocationType = String(body?.allocationType || "STANDARD").trim().toUpperCase()

    if (!/^\d{4}-\d{2}-\d{2}$/.test(productionDate) || !sku || !batchNo) {
      return NextResponse.json(
        { error: "Missing or invalid row identity (productionDate, sku, batchNo)." },
        { status: 400 },
      )
    }

    if (body.decisionCategory !== undefined && !VALID_DECISIONS.has(body.decisionCategory)) {
      return NextResponse.json({ error: "Invalid decision category." }, { status: 400 })
    }
    if (body.labStatus !== undefined && !VALID_LAB_STATUSES.has(body.labStatus)) {
      return NextResponse.json({ error: "Invalid lab test status." }, { status: 400 })
    }
    if (body.qaApproval !== undefined && !VALID_QA_APPROVAL_MUTATIONS.has(body.qaApproval)) {
      return NextResponse.json({ error: "Invalid QA approval." }, { status: 400 })
    }

    const updated = await upsertProductHoldReleaseRecord({
      productionDate,
      sku,
      batchNo,
      allocationType,
      totalPalletText: body.totalPalletText,
      dateVerifiedText: body.dateVerifiedText,
      decisionCategory: body.decisionCategory,
      decisionLabel: body.decisionLabel,
      qcCheckText: body.qcCheckText,
      labStatus: body.labStatus,
      labSentDate: body.labSentDate,
      labVendorName: body.labVendorName,
      labResultLabel: body.labResultLabel,
      qaApproval: body.qaApproval,
      remarks: body.remarks,
      note: body.note ? String(body.note) : undefined,
      actorId: access.userId,
      actorName: access.name || "User",
    })

    return NextResponse.json({ success: true, record: updated })
  } catch (error) {
    console.error("PATCH /api/production/product-hold-release error:", error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to save changes." },
      { status: 500 },
    )
  }
}
