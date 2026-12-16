import { prisma } from "@/lib/prisma"

/** Every user with whether they can be a PM PIC (needs Reminders access). Not a server action. */
export async function listPMUsers() {
  const users = await prisma.user.findMany({ select: { id: true, name: true, email: true, role: true, modules: true, unit: { select: { name: true } } }, orderBy: { name: "asc" } })
  return users.map(u => ({ id: u.id, name: u.name, email: u.email, eligible: u.role === "SUPERADMIN" || u.unit?.name === "Information Technology" || u.modules.includes("REMINDERS") }))
}
