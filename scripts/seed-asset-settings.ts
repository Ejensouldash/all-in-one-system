import fs from "node:fs"
import path from "node:path"
import dotenv from "dotenv"
import { Pool } from "pg"

dotenv.config({ path: ".env", override: true })

async function main() {
  const connectionString = process.env.DIRECT_URL || process.env.DATABASE_URL
  if (!connectionString) {
    throw new Error("Missing DIRECT_URL or DATABASE_URL environment variable.")
  }

  const sqlPath = path.join(process.cwd(), "prisma", "asset_settings_migration.sql")
  const sql = fs.readFileSync(sqlPath, "utf8")

  const pool = new Pool({ connectionString })
  try {
    console.log("Applying Asset Settings migration & idempotent seed...")
    await pool.query(sql)

    const conditions = await pool.query(
      'SELECT "name", "color", "mapsToStatus", "isDefault" FROM "AssetCondition" ORDER BY "sortOrder" ASC, "name" ASC'
    )
    console.log(`AssetCondition rows (${conditions.rowCount}):`, conditions.rows)

    const seededLocations = await pool.query(
      `SELECT "id", "name" FROM "Location"
       WHERE LOWER(TRIM("name")) IN (
         'pedas, block a, level 2, legal',
         'pedas, block d, level 1, it',
         'pedas, block d, level 1, bdd'
       )
       ORDER BY "name" ASC`
    )
    console.log(`Requested Pedas locations verified (${seededLocations.rowCount}/3):`, seededLocations.rows)
  } finally {
    await pool.end()
  }
}

main().catch((err) => {
  console.error("Failed to apply Asset Settings migration/seed:", err)
  process.exit(1)
})
