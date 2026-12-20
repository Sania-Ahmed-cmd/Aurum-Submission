export const PAYMENT_PLANS = {
  CONSTRUCTION_LINKED: {
    label: "Construction linked (10 / 20 / 60 / 10)",
    milestones: [
      { name: "Booking amount", duePercent: 10 },
      { name: "Agreement", duePercent: 20 },
      { name: "Construction linked plan", duePercent: 60 },
      { name: "Possession", duePercent: 10 },
    ],
  },
  FLEXI: {
    label: "Flexi plan (20 / 30 / 40 / 10)",
    milestones: [
      { name: "Booking amount", duePercent: 20 },
      { name: "Agreement", duePercent: 30 },
      { name: "Construction stages", duePercent: 40 },
      { name: "Possession", duePercent: 10 },
    ],
  },
  DOWN_PAYMENT: {
    label: "Down payment (30 / 70)",
    milestones: [
      { name: "Booking and agreement", duePercent: 30 },
      { name: "Possession", duePercent: 70 },
    ],
  },
} as const;

export type PaymentPlanKey = keyof typeof PAYMENT_PLANS;

export function getPaymentPlan(key: string | undefined) {
  return key && Object.hasOwn(PAYMENT_PLANS, key)
    ? PAYMENT_PLANS[key as PaymentPlanKey]
    : PAYMENT_PLANS.CONSTRUCTION_LINKED;
}
