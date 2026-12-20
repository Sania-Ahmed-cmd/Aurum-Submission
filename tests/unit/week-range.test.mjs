import assert from "node:assert/strict";
import { test } from "node:test";
import { getMondayWeekRange } from "../../src/lib/week-range.ts";

test("a selected date resolves to its Monday-to-Monday UTC week", () => {
  const range = getMondayWeekRange("2026-12-23");
  assert.equal(range.start.toISOString(), "2026-12-21T00:00:00.000Z");
  assert.equal(range.end.toISOString(), "2026-12-28T00:00:00.000Z");
});

test("invalid calendar dates are rejected", () => {
  assert.equal(getMondayWeekRange("2026-02-30"), null);
  assert.equal(getMondayWeekRange("not-a-date"), null);
});
