import "server-only";
import { timingSafeEqual } from "node:crypto";

export function integrationAuthorized(request: Request) {
  const expected = process.env.INTEGRATION_API_KEY;
  if (!expected || expected.length < 32) return false;
  const authorization = request.headers.get("authorization") ?? "";
  const supplied = authorization.startsWith("Bearer ") ? authorization.slice(7) : request.headers.get("x-api-key") ?? "";
  const expectedBytes = Buffer.from(expected);
  const suppliedBytes = Buffer.from(supplied);
  return suppliedBytes.length === expectedBytes.length && timingSafeEqual(suppliedBytes, expectedBytes);
}

export function integrationDenied() {
  return Response.json({ error: "A valid integration API key is required." }, { status: 401, headers: { "Cache-Control": "no-store" } });
}
