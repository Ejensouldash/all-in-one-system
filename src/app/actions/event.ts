"use server"

import { prisma } from "@/lib/prisma"
import { getAccessInfo, canAccessEvents } from "@/lib/access"
import { revalidatePath } from "next/cache"
import { createGoogleEvent, deleteGoogleEvent } from "@/lib/google-calendar"

function isMissingEventAssigneeTableError(err: unknown): boolean {
  const e = err as { code?: string; message?: string } | null
  if (e?.code === "P2021") return true
  const msg = String(e?.message || "")
  return msg.includes("EventAssignee") && (msg.includes("does not exist") || msg.includes("relation"))
}

export async function createEvent(formData: FormData) {
  const access = await getAccessInfo()
  if (!access || !canAccessEvents(access)) return { success: false, error: "Unauthorized" }

  const title = formData.get("title") as string
  const description = formData.get("description") as string
  const startDateStr = formData.get("startDateTime") as string
  const endDateStr = formData.get("endDateTime") as string
  const multiAssigneeIds = (formData.getAll("assigneeIds") as string[])
    .map((id) => id?.trim())
    .filter(Boolean)
  const fallbackAssigneeId = (formData.get("assigneeId") as string)?.trim()
  const assigneeIds = Array.from(
    new Set(multiAssigneeIds.length > 0 ? multiAssigneeIds : fallbackAssigneeId ? [fallbackAssigneeId] : [])
  )
  const primaryAssigneeId = assigneeIds[0] || null
  const attendeeIds = formData.getAll("attendeeIds") as string[]

  if (!title || !startDateStr || !endDateStr) {
    return { success: false, error: "Missing required fields" }
  }

  // Append +08:00 to force parsing in Malaysia timezone
  const startDateTime = new Date(`${startDateStr}+08:00`)
  const endDateTime = new Date(`${endDateStr}+08:00`)

  if (endDateTime <= startDateTime) {
    return { success: false, error: "End time must be after start time" }
  }

  try {
    // Collect attendee emails for Google Calendar invites
    let attendeeEmails: string[] = []
    
    // Add creator's email if they have one
    const creator = await prisma.user.findUnique({ where: { id: access.userId } })
    if (creator?.googleEmail) attendeeEmails.push(creator.googleEmail)
    
    // Add assignees' emails if assigned
    if (assigneeIds.length > 0) {
      const assigneesData = await prisma.user.findMany({
        where: { id: { in: assigneeIds } },
        select: { googleEmail: true }
      })
      assigneesData.forEach(user => {
        if (user.googleEmail) attendeeEmails.push(user.googleEmail)
      })
    }

    // Add additional attendees from form
    if (attendeeIds.length > 0) {
      const attendeesData = await prisma.user.findMany({
        where: { id: { in: attendeeIds } },
        select: { googleEmail: true }
      })
      attendeesData.forEach(user => {
        if (user.googleEmail) attendeeEmails.push(user.googleEmail)
      })
    }

    // 1. Sync with Google Calendar
    const googleEventId = await createGoogleEvent({
      title,
      description,
      startDateTime,
      endDateTime,
      attendeeEmails
    })

    // 2. Save to database
    try {
      await prisma.event.create({
        data: {
          title,
          description,
          startDateTime,
          endDateTime,
          assigneeId: primaryAssigneeId,
          createdById: access.userId,
          googleEventId: googleEventId,
          assignees: assigneeIds.length > 0
            ? { create: assigneeIds.map(userId => ({ userId })) }
            : undefined,
          attendees: {
            create: attendeeIds.map(id => ({ userId: id }))
          }
        }
      })
    } catch (createErr: unknown) {
      if (!isMissingEventAssigneeTableError(createErr)) throw createErr
      await prisma.event.create({
        data: {
          title,
          description,
          startDateTime,
          endDateTime,
          assigneeId: primaryAssigneeId,
          createdById: access.userId,
          googleEventId: googleEventId,
          attendees: {
            create: attendeeIds.map(id => ({ userId: id }))
          }
        }
      })
    }
    
    revalidatePath("/calendar")
    revalidatePath("/dashboard")
    return { success: true }
  } catch (error: any) {
    return { success: false, error: error.message }
  }
}

export async function deleteEvent(id: string) {
  const access = await getAccessInfo()
  if (!access || !canAccessEvents(access)) return { success: false, error: "Unauthorized" }

  try {
    const event = await prisma.event.findUnique({ where: { id } })
    if (event?.googleEventId) {
      await deleteGoogleEvent(event.googleEventId)
    }

    await prisma.event.delete({ where: { id } })
    revalidatePath("/calendar")
    revalidatePath("/dashboard")
    return { success: true }
  } catch (error: any) {
    return { success: false, error: error.message }
  }
}
