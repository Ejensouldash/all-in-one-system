import { redirect } from "next/navigation"
import { getAccessInfo } from "@/lib/access"
import { canManageBdCars } from "@/lib/business-development/access"
import { CarQrPoster } from "./CarQrPoster"

export const metadata = {
  title: "Car Request QR Poster — Business Development | Bubbles O2 AIO",
}

export default async function CarQrPage() {
  const access = await getAccessInfo()
  if (!access) redirect("/login")
  if (!canManageBdCars(access)) redirect("/dashboard")
  return <CarQrPoster />
}
