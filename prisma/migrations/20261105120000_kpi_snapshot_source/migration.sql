-- CreateEnum
CREATE TYPE "SnapshotSource" AS ENUM ('SEED', 'LIVE');

-- AlterTable: existing rows are the one-time seeded backfill, so they default to SEED; new rows
-- (the engine's persistKpiSnapshots) explicitly pass LIVE from here on.
ALTER TABLE "KpiSnapshot" ADD COLUMN "source" "SnapshotSource" NOT NULL DEFAULT 'SEED';
ALTER TABLE "KpiSnapshot" ALTER COLUMN "source" SET DEFAULT 'LIVE';
