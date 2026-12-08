export function PageHeaderSkeleton({ showAction = true }: { showAction?: boolean }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
      <div className="space-y-2">
        <div className="h-8 w-64 rounded-lg bg-slate-200/80" />
        <div className="h-4 w-44 rounded bg-slate-200/60" />
      </div>
      {showAction && <div className="h-10 w-36 rounded-xl bg-slate-200/80" />}
    </div>
  )
}

export function TabBarSkeleton({ count = 5 }: { count?: number }) {
  return (
    <div className="mb-8 border-b border-gray-200 pb-4 flex items-center gap-6 overflow-hidden">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="h-5 w-28 rounded bg-slate-200/80 shrink-0" />
      ))}
    </div>
  )
}

export function KpiRowSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className={`grid grid-cols-2 gap-4 ${count === 3 ? "lg:grid-cols-3" : "lg:grid-cols-4"}`}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="rounded-2xl border border-slate-200/80 bg-white p-5 space-y-3 shadow-sm">
          <div className="h-9 w-9 rounded-xl bg-slate-200/80" />
          <div className="h-7 w-20 rounded bg-slate-200/90" />
          <div className="h-3.5 w-28 rounded bg-slate-200/60" />
        </div>
      ))}
    </div>
  )
}

export function TableBlockSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white shadow-sm overflow-hidden">
      <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row gap-3 justify-between">
        <div className="h-10 w-full sm:w-72 rounded-xl bg-slate-100" />
        <div className="flex gap-2">
          <div className="h-10 w-28 rounded-xl bg-slate-100" />
          <div className="h-10 w-28 rounded-xl bg-slate-100" />
        </div>
      </div>
      <div className="divide-y divide-slate-100">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="px-5 py-4 flex items-center justify-between gap-4">
            <div className="h-4 w-32 rounded bg-slate-200/70" />
            <div className="h-4 flex-1 max-w-md rounded bg-slate-100" />
            <div className="h-6 w-20 rounded-full bg-slate-200/60" />
          </div>
        ))}
      </div>
    </div>
  )
}

export function TablePageSkeleton({
  withTabs = false,
  tabCount = 5,
  withKpis = false,
  kpiCount = 4,
  containerClass = "max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6",
}: {
  withTabs?: boolean
  tabCount?: number
  withKpis?: boolean
  kpiCount?: number
  containerClass?: string
}) {
  return (
    <div className={`${containerClass} animate-pulse space-y-6`}>
      <PageHeaderSkeleton />
      {withTabs && <TabBarSkeleton count={tabCount} />}
      {withKpis && <KpiRowSkeleton count={kpiCount} />}
      <TableBlockSkeleton />
    </div>
  )
}

export function ProductionHomeSkeleton() {
  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 animate-pulse">
        <PageHeaderSkeleton showAction={false} />
        <TabBarSkeleton count={6} />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 mb-12">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-64 rounded-2xl bg-slate-200/80 shadow-sm" />
          ))}
        </div>
        <TableBlockSkeleton rows={5} />
      </div>
    </div>
  )
}

export function ContentOnlySkeleton({
  withKpis = true,
  kpiCount = 4,
}: {
  withKpis?: boolean
  kpiCount?: number
}) {
  return (
    <div className="animate-pulse space-y-6">
      {withKpis && <KpiRowSkeleton count={kpiCount} />}
      <TableBlockSkeleton />
    </div>
  )
}

export function CalendarPageSkeleton() {
  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 animate-pulse space-y-6">
      <PageHeaderSkeleton />
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <div className="flex justify-between items-center">
          <div className="h-8 w-44 rounded-lg bg-slate-200/80" />
          <div className="flex gap-2">
            <div className="h-8 w-20 rounded-lg bg-slate-100" />
            <div className="h-8 w-20 rounded-lg bg-slate-100" />
            <div className="h-8 w-20 rounded-lg bg-slate-100" />
          </div>
        </div>
        <div className="grid grid-cols-7 gap-2">
          {Array.from({ length: 35 }).map((_, i) => (
            <div key={i} className="h-24 rounded-xl bg-slate-100" />
          ))}
        </div>
      </div>
    </div>
  )
}

export function FormPageSkeleton() {
  return (
    <div className="max-w-4xl mx-auto px-4 py-8 animate-pulse space-y-6">
      <PageHeaderSkeleton showAction={false} />
      <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5 shadow-sm">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="h-12 rounded-xl bg-slate-100" />
          <div className="h-12 rounded-xl bg-slate-100" />
          <div className="h-12 rounded-xl bg-slate-100" />
          <div className="h-12 rounded-xl bg-slate-100" />
        </div>
        <div className="h-32 rounded-xl bg-slate-100" />
        <div className="h-12 w-40 rounded-xl bg-slate-200/80 ml-auto" />
      </div>
    </div>
  )
}
