-- AlterTable
ALTER TABLE "Unit" ADD COLUMN     "isCorner" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "PricingRuleHistory" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "towerId" TEXT,
    "changedById" TEXT NOT NULL,
    "previous" JSONB,
    "updated" JSONB NOT NULL,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PricingRuleHistory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PricingRuleHistory_projectId_changedAt_idx" ON "PricingRuleHistory"("projectId", "changedAt");

-- AddForeignKey
ALTER TABLE "PricingRuleHistory" ADD CONSTRAINT "PricingRuleHistory_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PricingRuleHistory" ADD CONSTRAINT "PricingRuleHistory_changedById_fkey" FOREIGN KEY ("changedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
