export type PriceRuleLike = {
  baseRatePerSqFt: { toNumber(): number };
  floorRisePerFloor: { toNumber(): number };
  viewPremiumPercent: { toNumber(): number };
  cornerPremiumPercent: { toNumber(): number };
  towerPremiumPercent: { toNumber(): number };
  bookingIncreasePercent: { toNumber(): number };
};

export function calculateUnitPrice(
  rule: PriceRuleLike,
  unit: { areaSqFt: number; floor: number; view: string; isCorner: boolean; towerId: string | null },
  bookingSteps = 0,
) {
  const rate = rule.baseRatePerSqFt.toNumber() * (1 + rule.bookingIncreasePercent.toNumber() * bookingSteps / 100);
  const base = rate * unit.areaSqFt + rule.floorRisePerFloor.toNumber() * Math.max(0, unit.floor - 1);
  const premiums = (unit.view !== "Garden" ? rule.viewPremiumPercent.toNumber() : 0)
    + (unit.isCorner ? rule.cornerPremiumPercent.toNumber() : 0)
    + (unit.towerId ? rule.towerPremiumPercent.toNumber() : 0);
  return Math.round(base * (1 + premiums / 100) * 100) / 100;
}
