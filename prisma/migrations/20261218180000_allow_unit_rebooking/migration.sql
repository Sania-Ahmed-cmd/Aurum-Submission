-- DropIndex
DROP INDEX "Booking_unitId_key";

-- CreateIndex
CREATE INDEX "Booking_unitId_idx" ON "Booking"("unitId");

-- Retain cancelled booking history while permitting a later confirmed booking for the same unit.
CREATE UNIQUE INDEX "Booking_one_confirmed_per_unit_key"
ON "Booking"("unitId")
WHERE "status" = 'CONFIRMED';
