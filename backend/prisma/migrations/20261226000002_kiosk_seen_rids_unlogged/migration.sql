-- CreateTable (UNLOGGED for high-throughput ephemeral 10-min replay window)
CREATE UNLOGGED TABLE IF NOT EXISTS "kiosk_seen_rids" (
  "rid" TEXT NOT NULL,
  "expires_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "kiosk_seen_rids_pkey" PRIMARY KEY ("rid")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "kiosk_seen_rids_expires_at_idx" ON "kiosk_seen_rids"("expires_at");
