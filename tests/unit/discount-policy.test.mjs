import assert from "node:assert/strict";
import { test } from "node:test";
import { DISCOUNT_REASONS, discountRequestStatus, isDiscountReason } from "../../src/lib/discount-policy.ts";

test("discounts within the representative limit are approved without manager review", () => {
  assert.equal(discountRequestStatus(0.5, 1), "APPROVED");
  assert.equal(discountRequestStatus(1, 1), "APPROVED");
  assert.equal(discountRequestStatus(1.01, 1), "PENDING");
});

test("discount request reasons are restricted to the configured list", () => {
  assert.equal(DISCOUNT_REASONS.length, 5);
  assert.equal(isDiscountReason("Competitive offer"), true);
  assert.equal(isDiscountReason("Unapproved reason"), false);
});
