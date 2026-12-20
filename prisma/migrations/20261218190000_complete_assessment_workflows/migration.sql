-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "paymentPlan" TEXT NOT NULL DEFAULT 'Construction linked';

-- AlterTable
ALTER TABLE "DiscountRequest" ADD COLUMN     "unitPriceSnapshot" DECIMAL(14,2) NOT NULL DEFAULT 0;

-- Preserve each existing request's price as the value it was submitted against.
UPDATE "DiscountRequest" AS request
SET "unitPriceSnapshot" = unit."currentPrice"
FROM "Unit" AS unit
WHERE request."unitId" = unit."id";

ALTER TABLE "DiscountRequest" ALTER COLUMN "unitPriceSnapshot" DROP DEFAULT;

-- AlterTable
ALTER TABLE "PricingRule" ADD COLUMN     "bookingIncreasePercent" DECIMAL(5,2) NOT NULL DEFAULT 1,
ADD COLUMN     "bookingsPerIncrease" INTEGER NOT NULL DEFAULT 10;

-- CreateTable
CREATE TABLE "WebhookEvent" (
    "id" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "deliveredAt" TIMESTAMP(3),
    "lastError" TEXT,

    CONSTRAINT "WebhookEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WebhookEvent_deliveredAt_createdAt_idx" ON "WebhookEvent"("deliveredAt", "createdAt");
