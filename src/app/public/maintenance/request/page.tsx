import { Suspense } from "react"
import { PublicWorkRequestForm } from "./PublicWorkRequestForm"
import { getActiveFmsLocationNames } from "@/lib/fms-locations"

export const dynamic = "force-dynamic"

export const metadata = {
  title: "Submit Facilities Work Request | BubblesO2",
  description: "Public Work Request Form for plant and facility repairs",
}

export default async function PublicWorkRequestPage() {
  const fmsLocations = await getActiveFmsLocationNames()

  return (
    <div className="min-h-screen bg-slate-100 py-6 sm:py-12 px-4 sm:px-6">
      <Suspense fallback={
        <div className="flex justify-center items-center py-24">
          <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
        </div>
      }>
        <PublicWorkRequestForm locations={fmsLocations} />
      </Suspense>
    </div>
  )
}
