# Aurum REST API

Configure a random server-only INTEGRATION_API_KEY of at least 32 characters. Keep it in the local environment. Detail and session decision errors use `{"success":false,"error":{"code":"...","message":"..."}}`. Most collection errors use `{"error":"..."}`.

## Request and response examples

All 21 explicit HTTP handlers are listed below. Each row is independent. Use the server origin (locally http://localhost:3000), replace P, U, R, M, D and B with actual project, unit, representative, manager, discount request and booking database IDs. Keep IDs opaque. A booking reference is a display value, distinct from B. Examples use synthetic data and show selected fields within records. Decimal database amounts serialize as strings. JSON requests use `Content-Type: application/json`. A bare request path means no body.

### Server integrations

These 16 methods require `Authorization: Bearer <INTEGRATION_API_KEY>` or `X-API-Key: <INTEGRATION_API_KEY>`. Keep this privileged credential on a trusted backend. It can read across projects and supply an actor ID for decisions. Missing or invalid credentials return 401. No anonymous business API is available.

| Request and body | HTTP status and sample response |
|---|---|
| `GET /api/v1/units?tower=T2&floor=1&status=AVAILABLE` | 200 `{"data":[{"id":"U","projectId":"P","code":"T2-0101","status":"AVAILABLE","releasePhase":{"released":true}}]}` |
| `GET /api/v1/units/T2-0101` | 200 `{"success":true,"data":{"projectId":"P","unitCode":"T2-0101","tower":"T2","floor":1,"bhk":"2 BHK","carpetAreaSqFt":840,"facing":"East","view":"Garden","status":"AVAILABLE","releasePhase":"Phase 1"},"message":"Request completed successfully"}` |
| `GET /api/v1/prices?unitId=U` | 200 `{"data":[{"id":"U","code":"T2-0101","basePrice":"21000000","currentPrice":"21000000"}]}` |
| `GET /api/v1/prices/T2-0101` | 200 `{"success":true,"data":{"projectId":"P","unitCode":"T2-0101","baseRatePerSqFt":"25000","listPrice":21000000,"charges":[{"label":"Parking","amount":200000}],"priceHistory":[]},"message":"Request completed successfully"}` |
| `POST /api/v1/holds` `{"unitCode":"T2-0101","phone":"9000000001"}` | 201 `{"data":{"unitCode":"T2-0101","status":"ON_HOLD","expiresAt":"2026-12-21T12:00:00.000Z"}}` |
| `DELETE /api/v1/holds` | 200 `{"data":{"expired":1}}` |
| `POST /api/v1/bookings` `{"unitCode":"T2-0101","phone":"9000000001","paymentPlan":"FLEXI"}` | 201 `{"data":{"id":"B","reference":"AG-ABC123DEF456","listPrice":"21000000","realisedPrice":"21000000"}}` |
| `GET /api/v1/bookings?status=CONFIRMED` | 200 `{"data":[{"id":"B","reference":"AG-ABC123DEF456","status":"CONFIRMED"}]}` |
| `GET /api/v1/bookings/B` | 200 `{"success":true,"data":{"id":"B","unit":{"code":"T2-0101"},"approvedDiscountPercent":"0","listPrice":"21000000","realisedPrice":"21000000","paymentPlan":"FLEXI"},"message":"Request completed successfully"}` |
| `GET /api/v1/discount-requests?projectId=P&status=PENDING` | 200 `{"data":[{"id":"D","status":"PENDING","discountPercent":"2","unit":{"code":"T2-0101"}}]}` |
| `POST /api/v1/discount-requests` `{"projectId":"P","unitId":"U","requesterId":"R","discountPercent":2,"reason":"Competitive offer"}` | 201 `{"data":{"id":"D","status":"PENDING","discountPercent":"2"}}` |
| `POST /api/v1/discount-requests/D/decision` `{"actorId":"M","decision":"APPROVED","comment":"Verified competing offer"}` | 200 `{"data":{"requestId":"D","status":"APPROVED"}}` |
| `POST /api/v1/inventory/import` with `Content-Type: text/csv` and the two-line body under Endpoints | 200 `{"imported":1}` |
| `GET /api/v1/inventory/export` | 200 `Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment; filename=aurum-inventory.csv` |
| `GET /api/v1/bookings/export?status=CONFIRMED` | 200 `Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment; filename=aurum-bookings.csv` |
| `POST /api/v1/webhooks/retry` | 200 `{"delivered":1,"queued":0,"configured":true}` |

Inventory export includes unreleased inventory for active projects. Restrict its use to trusted administrators. Unit and price detail paths use an alphanumeric tower code followed by a hyphen and four digits. Use unique codes across projects for these detail lookups. A missing released unit returns 404. Hold creation returns 400 for invalid input or 409 for unavailable or ambiguous inventory. DELETE sweeps expired holds only.

### First-party application routes

Use a signed-in browser's session cookie for these five methods. The two decision handlers derive the actor from that session. An assigned manager within their authority or an administrator can decide a pending request with a 3 to 1000 character trimmed comment. Missing session returns 401 for decisions, malformed JSON 400 and a refused decision 403. Download routes redirect unauthenticated visitors to login.

| Request and body | HTTP status and sample response |
|---|---|
| `POST /api/v1/discount-requests/D/approve` `{"comment":"Verified competing offer"}` | 200 `{"success":true,"data":{"requestId":"D","status":"APPROVED"},"message":"Request completed successfully"}` |
| `POST /api/v1/discount-requests/D/reject` `{"comment":"Outside commercial terms"}` | 200 `{"success":true,"data":{"requestId":"D","status":"REJECTED"},"message":"Request completed successfully"}` |
| `GET /api/cost-sheets/estimate?unitId=U&paymentPlan=FLEXI&discountRequestId=D` | 200 `Content-Type: application/pdf`, `Content-Disposition: attachment; filename="T2-0101-estimate.pdf"` |
| `GET /api/bookings/B/cost-sheet` | 200 `Content-Type: application/pdf`, `Content-Disposition: attachment; filename="AG-ABC123DEF456-cost-sheet.pdf"` |
| `GET /api/reports/weekly?week=2026-12-21` | 200 `Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment; filename=aurum-weekly-realised-price.csv` |

Estimates require an assigned representative and available released unit. Omit D for list price. Supplying another representative's approval or an invalid plan returns 400. A recorded sheet requires visibility of the booking (404 otherwise). Weekly export covers visible confirmed bookings for the UTC Monday week containing the supplied date (400 on invalid date).

**Internal actions.** Sign-in, release planning and individual release use application server actions. For an individual release, sign in as administrator, select an eligible blue AVAILABLE unit and choose **Release unit**. The unit moves to a compatible open phase and emits `unit.released`. There is no separate REST release URL.

## Endpoints

### `GET /api/v1/units`

List active, released inventory. Query parameters: `projectId`, `towerId`, `tower` (tower code), `floor`, `bhk`, `status` (`AVAILABLE`, `BOOKED`, `BLOCKED`, `ON_HOLD`, `CANCELLED`), and `releasePhase` (name). Example: `GET /api/v1/units?projectId=demo-project&status=AVAILABLE`. Returns `200` and `{ "data": [...] }`; invalid status or a floor outside 1 to 2147483647 returns `400`; missing/invalid key returns `401`. Buyer details are not included.

### `GET /api/v1/units/{unitCode}`

Get a released unit by its existing code. Header: `Authorization: Bearer <INTEGRATION_API_KEY>`. Returns `200` with project ID, unit code, tower, floor, BHK, carpet area, facing, view, status, and release phase. Invalid code format returns `400`; an absent or unreleased unit returns `404`.

### `GET /api/v1/prices/{unitCode}`

Returns the existing pricing engine inputs, stored list price, and up to 20 price-history rows for an active project’s released unit. Returns `200`; invalid code `400`; absent/unreleased unit `404`. Charges are illustrative estimates based on the stored current price.

### `GET /api/v1/prices`

Legacy list endpoint. Optional query parameters: `unitId`, `projectId`, `towerId`. Returns current stored base and current price values in `{ "data": [...] }`. Prefer the unit-code endpoint for the detailed price response.

### `GET /api/v1/bookings`

Query parameters: optional `projectId` and `status` (`CONFIRMED` or `CANCELLED`). Returns visible booking records. `400` for invalid status, `401` for invalid key.

### `POST /api/v1/bookings`

Uses the existing atomic `createBookingRecord` transaction. For the ID-based variant, required JSON: `projectId`, `unitId`, `representativeId`, `buyerName` (2+ characters). Optional: `buyerPhone`, `buyerEmail`, `coApplicantName`, `paymentPlan` (`CONSTRUCTION_LINKED`, `FLEXI`, `DOWN_PAYMENT`). Optional nonzero `discountPercent` requires `discountRequestId` matching an approved request by that same representative for that unit.

```json
{
  "projectId": "fictional-project-id",
  "unitId": "fictional-unit-id",
  "representativeId": "fictional-assigned-rep-id",
  "buyerName": "Asha Demo",
  "buyerPhone": "+919000000001",
  "buyerEmail": "asha@example.test",
  "paymentPlan": "CONSTRUCTION_LINKED"
}
```

Returns `201` with booking ID, reference, list price, and realised price. Invalid data returns `400`; unit conflict, unreleased inventory, or representative assignment failure returns `409`; authentication failure returns `401`. Concurrent attempts use the existing serializable conditional claim, so one succeeds and the other conflicts. **The current external contract still requires internal IDs and a representative ID; direct unit-code + phone booking and an integration service principal have not been implemented.** No API-key-only impersonation is allowed.

### `GET /api/v1/bookings/{id}`

Returns persisted booking ID, reference, project, unit code, status, date, price snapshot, discount, and payment plan. Buyer contact data is omitted. Returns `200`, `404` when missing, and `401` for invalid API key.

### `GET /api/v1/discount-requests`

Optional `projectId`, `status` (`PENDING`, `APPROVED`, `REJECTED`). Returns request records in `{ "data": [...] }`; invalid status returns `400`.

### `POST /api/v1/discount-requests`

Required JSON: `projectId`, `unitId`, `requesterId`, `discountPercent` (greater than 0 and at most 100), and one fixed reason: `Competitive offer`, `Exceptional buyer circumstances`, `Bulk or multiple unit purchase`, `Payment plan adjustment`, `Other approved commercial reason`. The existing service checks representative role, active assignment, unit release/availability, and representative limit. Within-limit requests auto-approve; others await review. Returns `201`, invalid input `400`, service rejection `409`.

### `POST /api/v1/discount-requests/{id}/decision`

Legacy decision route. JSON: `actorId`, `decision` (`APPROVED` or `REJECTED`), `comment` (3–1000 chars). The existing service enforces manager/admin role, project assignment and limit, pending status, and prevents self-decision. Returns `200`; invalid request `400`; authorization/workflow conflict `409`.

### `POST /api/v1/discount-requests/{id}/approve` and `/reject`

Require the normal signed-in application session for a manager or administrator. API key alone is not accepted. JSON body: `{ "comment": "Reviewed against approved commercial terms." }`. The session identity is used as the actor; the existing service enforces role, project scope, approval limit, no self-approval, and pending status. Returns `200`; unauthenticated `401`; invalid comment or unauthorized/workflow decision `403`.

### `POST /api/v1/inventory/import`

CSV request body with header `projectCode,towerCode,unitCode,floor,configuration,areaSqFt,facing,view,status,basePrice,currentPrice`. Status must be `AVAILABLE` or `BLOCKED`. Example:

```csv
projectCode,towerCode,unitCode,floor,configuration,areaSqFt,facing,view,status,basePrice,currentPrice
aurum-gardens,T4,T4-0101,1,2 BHK,852,South,Sea glimpse,AVAILABLE,25000000,25000000
```

Validates the CSV then applies it in a transaction; held and booked units are protected. Returns `{ "imported": 1 }`; malformed rows `400`; unresolved references or transaction conflict `409`. Row validation returns an errors array with row numbers. An unresolved reference aborts the transaction. It requires an active administrator in the database to record price changes.

### `GET /api/v1/inventory/export`

Legacy endpoint; returns active inventory as a CSV attachment using the same header as import. `401` for missing/invalid key.

### `GET /api/v1/bookings/export`

Optional `projectId`, `status`. Returns CSV columns `date,reference,project,unit,tower,buyer,representative,status,listPrice,realisedPrice,discountPercent,paymentPlan`. Buyer name is included; phone and email are omitted. `401` for missing/invalid key.

### `POST /api/v1/webhooks/retry`

Protected by the integration API key; retries up to 25 pending outbox events and returns delivery counts. This is the existing retry mechanism.

## Webhooks

Set `WEBHOOK_URL` and `WEBHOOK_SECRET` server-side. HTTPS is required except localhost in development. Successful database transactions enqueue events in `WebhookEvent`; delivery failure does not roll back the originating transaction. A later retry can deliver pending rows. Delivery uses POST JSON, `x-aurum-event`, and `x-aurum-signature: sha256=<HMAC-SHA256>`. Consumers should deduplicate by event `id`. Failure diagnostics are generic so destination URL credentials are not persisted.

See the [complete booking.created example](integrations.md#webhooks). Other emitted events include `unit.created`, `booking.cancelled`, `discount.requested`, `release.phase_opened`, `release.premium_units_reserved` and `unit.released`. The following are selected data fields.

- `unit.status_changed`: `{ "projectId": "fictional-project-id", "unitCode": "T4-0101", "from": "AVAILABLE", "to": "BOOKED" }`
- `booking.created`: `{ "projectId": "fictional-project-id", "unitCode": "T4-0101", "bookingId": "fictional-booking-id", "reference": "AG-ABC123DEF456" }`
- `price.changed`: `{ "projectId": "fictional-project-id", "unitCode": "T4-0101", "previousPrice": "25000000", "currentPrice": 25250000 }`
- `discount.approved`: `{ "projectId": "fictional-project-id", "unitCode": "T4-0101", "requestId": "fictional-request-id", "discountPercent": 1 }`
- `discount.rejected`: same decision payload shape with `discountPercent` and decision comment.

Discount events include the unit code when available.

## Shared IDs and local use

New-format unit codes use `T1-0504` (tower, two-digit floor, two-digit unit). Existing records include legacy and other tower code formats; this API reads stored codes without rewriting data. When provided, phone numbers are validated. Use a ten-digit Indian mobile starting with 6 to 9 or international format with a leading plus. To try read endpoints locally, run `npm run dev`, set a random `INTEGRATION_API_KEY` in ignored `.env.local`, then send `Authorization: Bearer <INTEGRATION_API_KEY>` to a route. Do not use real buyer data in examples.

## External reservations

Use the same API key header as the other v1 endpoints. Send JSON to `POST /api/v1/holds` with `{"unitCode":"T2-0101","phone":"9000000001"}`. The response is 201 with a UTC expiry two hours later by default. Set `AURUM_HOLD_HOURS` to a whole number from 1 to 8760 before starting the server to choose another duration. Use unitCode without unitId. Send the same body to `POST /api/v1/bookings` to convert the hold or directly book available inventory. Include `buyerName`, `buyerEmail`, `coApplicantName` and `paymentPlan` when known. Include `projectId` to disambiguate duplicate unit codes. The service normalises ten-digit Indian mobile numbers to +91 and also accepts international numbers with a leading plus. A mismatched phone cannot convert an active hold. An unavailable unit returns 409. A booking returns a database ID for lookup and an AG- reference with twelve hexadecimal digits.

Set `AURUM_INTEGRATION_REP_ID` to the active assigned representative responsible for integration sales. With no setting the demo uses the first active assigned representative ordered by ID. Unit-code requests ignore caller-supplied representative IDs. The original ID-based booking contract remains supported.

The server releases expired holds on inventory, availability and booking requests. For idle periods schedule authenticated `DELETE /api/v1/holds` once per minute. This only releases expired reservations. Status transitions use the same webhook outbox as booking changes. Run `POST /api/v1/webhooks/retry` to retry pending deliveries. Receivers should deduplicate by event ID.

The admin-only Inventory action emits `unit.released` with unitId, unitCode, projectId, previousPhaseId and phaseId. It changes the selected unit phase assignment only.
