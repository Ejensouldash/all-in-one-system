import { auth } from "@/auth"
import { redirect } from "next/navigation"
import { MERForm } from "./MERForm"

export const metadata = {
  title: "Monitoring of Equipment Records - SGMP/11/MER",
}

export default async function MERPage() {
  const session = await auth()
  if (!session) redirect("/login?callbackUrl=/forms/maintenance/mer")

  const userName = session.user.name || "Unknown User"

  return (
    <div className="bg-gray-50 min-h-screen pt-8 pb-24">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <MERForm userName={userName} />
      </div>
    </div>
  )
}
