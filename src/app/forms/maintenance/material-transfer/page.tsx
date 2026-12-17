import { auth } from "@/auth"
import { redirect } from "next/navigation"
import { MTForm } from "./MTForm"

export const metadata = {
  title: "Material Transfer Form - SGMP/15/MTF",
}

export default async function MaterialTransferPage() {
  const session = await auth()
  if (!session) redirect("/login?callbackUrl=/forms/maintenance/material-transfer")

  return (
    <div className="bg-gray-50 min-h-screen pt-8 pb-24">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <MTForm />
      </div>
    </div>
  )
}
