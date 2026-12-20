export const DISCOUNT_REASONS = [
  "Competitive offer",
  "Exceptional buyer circumstances",
  "Bulk or multiple unit purchase",
  "Payment plan adjustment",
  "Other approved commercial reason",
] as const;

export function isDiscountReason(value: string): value is (typeof DISCOUNT_REASONS)[number] {
  return DISCOUNT_REASONS.some((reason) => reason === value);
}

export function discountRequestStatus(discountPercent: number, representativeLimit: number) {
  return discountPercent <= representativeLimit ? "APPROVED" as const : "PENDING" as const;
}
