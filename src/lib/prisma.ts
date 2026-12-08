import { Pool } from 'pg'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from "@prisma/client"
import dotenv from 'dotenv'

// Only load .env from disk outside production; Vercel injects env vars directly
// and skipping synchronous fs reads avoids cold-start overhead.
if (process.env.NODE_ENV !== 'production') {
  dotenv.config({ path: '.env', override: true })
}

let connectionString = process.env.DATABASE_URL || ""

// In serverless environments, we must use the Supabase Transaction Pooler (port 6543)
// instead of the Session Pooler (port 5432) to prevent EMAXCONNSSESSION errors.
if (connectionString.includes("pooler.supabase.com")) {
  connectionString = connectionString.replace(":5432/", ":6543/")
  
  if (!connectionString.includes("pgbouncer=true")) {
    connectionString += connectionString.includes("?") ? "&pgbouncer=true" : "?pgbouncer=true"
  }
}

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient }

function createPrismaClient(): PrismaClient {
  const isProd = process.env.NODE_ENV === 'production'
  const pool = new Pool({ 
    connectionString, 
    // Tuned for Supabase Pro Micro + Supavisor Transaction Pooler (port 6543):
    // 5 concurrent queries per warm container avoids Promise.all self-queueing
    // while 20s idle timeout preserves warm TLS/PgBouncer connections across clicks.
    max: 5,
    idleTimeoutMillis: isProd ? 20000 : 10000, 
    connectionTimeoutMillis: 5000,
    allowExitOnIdle: true,
  })
  const adapter = new PrismaPg(pool)
  return new PrismaClient({ adapter })
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient()

// Always persist on globalThis so warm serverless containers reuse the pool.
globalForPrisma.prisma = prisma
