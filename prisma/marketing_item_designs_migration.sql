-- Add MarketingItemDesign table for merchandise visual design galleries.
-- Safe to re-run: every statement is idempotent.

CREATE TABLE IF NOT EXISTS "MarketingItemDesign" (
  "id" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
  "itemId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "imageUrl" TEXT NOT NULL,
  "galleryUrls" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "matchKey" TEXT,
  "variantIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MarketingItemDesign_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "MarketingItemDesign_itemId_fkey"
    FOREIGN KEY ("itemId") REFERENCES "MarketingItem"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "MarketingItemDesign_itemId_idx"
  ON "MarketingItemDesign"("itemId");
CREATE INDEX IF NOT EXISTS "MarketingItemDesign_itemId_sortOrder_idx"
  ON "MarketingItemDesign"("itemId", "sortOrder");
