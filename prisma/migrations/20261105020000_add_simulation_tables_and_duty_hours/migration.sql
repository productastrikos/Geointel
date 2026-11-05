-- AlterTable
ALTER TABLE "NdrfTeam" ADD COLUMN "dutyHours" DOUBLE PRECISION NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "SimulationSnapshot" (
    "id" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "tick" INTEGER NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "state" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SimulationSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SimulationEvent" (
    "id" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "tick" INTEGER NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "kind" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "data" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SimulationEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SimulationSnapshot_scenarioId_tick_idx" ON "SimulationSnapshot"("scenarioId", "tick");

-- CreateIndex
CREATE INDEX "SimulationEvent_scenarioId_tick_idx" ON "SimulationEvent"("scenarioId", "tick");

-- CreateIndex
CREATE INDEX "SimulationEvent_scenarioId_kind_idx" ON "SimulationEvent"("scenarioId", "kind");

-- AddForeignKey
ALTER TABLE "SimulationSnapshot" ADD CONSTRAINT "SimulationSnapshot_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SimulationEvent" ADD CONSTRAINT "SimulationEvent_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "Scenario"("id") ON DELETE CASCADE ON UPDATE CASCADE;
