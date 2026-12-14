"use server"

import { after } from "next/server"
import { revalidatePath } from "next/cache"
import { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import { canManageBdCars } from "@/lib/business-development/access"
import { CAR_TRANSITIONS, type CarAction } from "@/lib/business-development/car-booking"
import { emailCarRequester, moveCarBooking } from "@/lib/business-development/car-booking-server"
import { toBdUpper } from "@/lib/business-development/text"

const NO_ACCESS = { success: false as const, error: "You do not have permission to manage car requests." }

export async function actOnCarBooking(input: {
  bookingId: string
  action: CarAction
  note?: string
  vehicleId?: string
}): Promise<{ success: boolean; error?: string }> {
  const access = await getAccessInfo()
  if (!access || !canManageBdCars(access)) return NO_ACCESS
  if (!CAR_TRANSITIONS[input.action]) return { success: false, error: "Unknown action." }
  if (input.action === "REJECT" && !input.note?.trim()) {
    return { success: false, error: "Please give a reason for rejecting." }
  }

  const result = await moveCarBooking({
    bookingId: input.bookingId,
    action: input.action,
    note: input.note,
    vehicleId: input.vehicleId,
    actor: { id: access.userId, name: toBdUpper(access.name) || "ADMIN" },
  })
  if (!result.success) return result

  const outcome = ({ APPROVE: "APPROVED", REJECT: "REJECTED", CANCEL: "CANCELLED" } as const)[
    input.action as "APPROVE" | "REJECT" | "CANCEL"
  ]
  if (outcome) after(() => emailCarRequester(input.bookingId, outcome))
  revalidatePath("/business-development/cars")
  return { success: true }
}

export async function saveVehicle(input: {
  id?: string
  plateNo: string
  name: string
  isActive: boolean
}): Promise<{ success: boolean; error?: string }> {
  const access = await getAccessInfo()
  if (!access || !canManageBdCars(access)) return NO_ACCESS

  const plateNo = toBdUpper(input.plateNo).replace(/\s+/g, " ")
  const name = toBdUpper(input.name)
  if (!plateNo || !name) return { success: false, error: "Enter the plate number and the car name." }
  if (plateNo.length > 20 || name.length > 80) return { success: false, error: "The plate number or name is too long." }

  const data = { plateNo, name, isActive: input.isActive }
  try {
    if (input.id) await prisma.bdVehicle.update({ where: { id: input.id }, data })
    else await prisma.bdVehicle.create({ data })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { success: false, error: `${plateNo} is already in the list.` }
    }
    console.error("[BD Cars] Save vehicle failed:", error)
    return { success: false, error: "The car could not be saved." }
  }
  revalidatePath("/business-development/cars")
  return { success: true }
}
