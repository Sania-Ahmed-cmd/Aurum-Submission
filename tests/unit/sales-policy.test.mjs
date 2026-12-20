import assert from "node:assert/strict";
import { test } from "node:test";
import { costLines, normalizePhone } from "../../src/lib/sales-policy.ts";

test("matching domestic and international phones have one hold identity", () => {
  assert.equal(normalizePhone("90000 00001"), normalizePhone("+91 90000 00001"));
  assert.equal(normalizePhone("90000 00001"), "+919000000001");
  for (const bad of [null, 1234, "+91", "900000000X", "++1234567890", "+910000000000"]) assert.equal(normalizePhone(bad), null);
});

test("estimated charges use the discounted amount and cap registration", () => {
  assert.deepEqual(costLines(9000000).map(([,n]) => n), [200000,460000,540000,30000,10230000]);
  assert.equal(costLines(1000000)[3][1], 10000);
});
