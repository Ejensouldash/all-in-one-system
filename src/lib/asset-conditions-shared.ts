export type AssetConditionStatus = "AVAILABLE" | "MAINTENANCE" | "RETIRED"

export type ConditionColorKey =
  | "emerald"
  | "blue"
  | "amber"
  | "red"
  | "slate"
  | "violet"
  | "teal"
  | "rose"

export interface AssetConditionItem {
  id: string
  name: string
  description: string | null
  color: string
  mapsToStatus: string
  sortOrder: number
  isDefault: boolean
}

export const CONDITION_COLOR_OPTIONS: {
  key: ConditionColorKey
  label: string
  badgeClass: string
  swatchClass: string
}[] = [
  {
    key: "emerald",
    label: "Green",
    badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-200",
    swatchClass: "bg-emerald-500",
  },
  {
    key: "blue",
    label: "Blue",
    badgeClass: "bg-blue-100 text-blue-800 border-blue-200",
    swatchClass: "bg-blue-500",
  },
  {
    key: "teal",
    label: "Teal",
    badgeClass: "bg-teal-100 text-teal-800 border-teal-200",
    swatchClass: "bg-teal-500",
  },
  {
    key: "amber",
    label: "Amber",
    badgeClass: "bg-amber-100 text-amber-800 border-amber-200",
    swatchClass: "bg-amber-500",
  },
  {
    key: "red",
    label: "Red",
    badgeClass: "bg-red-100 text-red-800 border-red-200",
    swatchClass: "bg-red-500",
  },
  {
    key: "rose",
    label: "Rose",
    badgeClass: "bg-rose-100 text-rose-800 border-rose-200",
    swatchClass: "bg-rose-500",
  },
  {
    key: "violet",
    label: "Violet",
    badgeClass: "bg-violet-100 text-violet-800 border-violet-200",
    swatchClass: "bg-violet-500",
  },
  {
    key: "slate",
    label: "Slate",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
    swatchClass: "bg-slate-500",
  },
]

export const CONDITION_COLOR_STYLES: Record<string, string> = Object.fromEntries(
  CONDITION_COLOR_OPTIONS.map((opt) => [opt.key, opt.badgeClass])
)

export const ASSET_STATUS_OPTIONS: {
  value: AssetConditionStatus
  label: string
  hint: string
}[] = [
  {
    value: "AVAILABLE",
    label: "Available (Active)",
    hint: "Asset is operational and active in inventory",
  },
  {
    value: "MAINTENANCE",
    label: "In Maintenance",
    hint: "Flags asset under Maintenance & Action Required",
  },
  {
    value: "RETIRED",
    label: "Retired / Disposed",
    hint: "Marks asset as out of service or disposed",
  },
]

export const DEFAULT_ASSET_CONDITIONS: AssetConditionItem[] = [
  {
    id: "cond-good",
    name: "Good",
    description: null,
    color: "emerald",
    mapsToStatus: "AVAILABLE",
    sortOrder: 1,
    isDefault: true,
  },
  {
    id: "cond-usable",
    name: "Usable",
    description: null,
    color: "blue",
    mapsToStatus: "AVAILABLE",
    sortOrder: 2,
    isDefault: false,
  },
  {
    id: "cond-bad",
    name: "Bad",
    description: "Requires Maintenance",
    color: "amber",
    mapsToStatus: "MAINTENANCE",
    sortOrder: 3,
    isDefault: false,
  },
  {
    id: "cond-unused",
    name: "Unused",
    description: "Unused / Disposed",
    color: "slate",
    mapsToStatus: "RETIRED",
    sortOrder: 4,
    isDefault: false,
  },
]

export function isValidConditionColor(color: string): color is ConditionColorKey {
  return CONDITION_COLOR_OPTIONS.some((opt) => opt.key === color)
}

export function isValidConditionStatus(status: string): status is AssetConditionStatus {
  return status === "AVAILABLE" || status === "MAINTENANCE" || status === "RETIRED"
}

export function getConditionBadgeClass(
  conditionName: string | null | undefined,
  conditions?: Pick<AssetConditionItem, "name" | "color">[]
): string {
  if (!conditionName) {
    return CONDITION_COLOR_STYLES.slate
  }
  const normalized = conditionName.trim().toLowerCase()
  const matched =
    conditions?.find((c) => c.name.trim().toLowerCase() === normalized) ||
    DEFAULT_ASSET_CONDITIONS.find((c) => c.name.trim().toLowerCase() === normalized)

  if (matched && CONDITION_COLOR_STYLES[matched.color]) {
    return CONDITION_COLOR_STYLES[matched.color]
  }
  if (normalized === "unregistered") {
    return CONDITION_COLOR_STYLES.amber
  }
  return CONDITION_COLOR_STYLES.slate
}

export function getDefaultConditionName(
  conditions?: Pick<AssetConditionItem, "name" | "isDefault">[]
): string {
  if (!conditions || conditions.length === 0) return "Good"
  const def = conditions.find((c) => c.isDefault)
  return def ? def.name : conditions[0].name
}
