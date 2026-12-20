# REST API and external integrations

Start with the [complete 21-method reference](API.md#request-and-response-examples). This guide expands selected flows.

The session-only `/approve` and `/reject` routes derive identity from the signed-in manager or administrator. All other `/api/v1/*` methods require an API key configured as `INTEGRATION_API_KEY` in the server environment. Send it as `Authorization: Bearer <key>` or `x-api-key: <key>`. Keys shorter than 32 characters are rejected. Do not put keys in URLs or webhook bodies. JSON success responses use `{ "data": ... }` except where noted; detail and session decision errors use `{"success":false,"error":{"code":"...","message":"..."}}`, while most collection errors use `{"error":"..."}`.

## JSON API endpoints

| Method and route | Authentication | Request / query | Success | Common errors |
| --- | --- | --- | --- | --- |
| `GET /api/v1/units` | API key | Optional `projectId`, `towerId`, integer `floor`, and enum `status` | `200 {"data":[{"id":"...","projectId":"...","code":"T1-0504","status":"AVAILABLE","releasePhase":{"released":true}}]}` | `401` missing/invalid key; `400` invalid status |
| `GET /api/v1/prices` | API key | Optional `unitId`, `projectId`, `towerId` | `200 {"data":[{"id":"...","code":"T1-0504","basePrice":"25000000","currentPrice":"25000000"}]}` | `401` missing/invalid key |
| `GET /api/v1/bookings` | API key | Optional `projectId`, `status=CONFIRMED\|CANCELLED` | `200 {"data":[{"id":"...","reference":"AG-...","status":"CONFIRMED","listPrice":"25000000","realisedPrice":"25000000"}]}` | `401` missing/invalid key; `400` invalid status |
| `POST /api/v1/bookings` | API key | JSON below | `201 {"data":{"id":"...","reference":"AG-...","listPrice":"25000000","realisedPrice":"25000000"}}` | `400` invalid/missing fields or unapproved discount; `409` unavailable, unreleased or unassigned |
| `GET /api/v1/discount-requests` | API key | Optional `projectId`, valid `status` | `200 {"data":[{"id":"...","status":"PENDING","discountPercent":"2.5"}]}` | `401`; `400` invalid status |
| `POST /api/v1/discount-requests` | API key | JSON below | `201 {"data":{"id":"...","status":"PENDING"}}`; in-limit requests return `APPROVED` | `400` invalid field or reason; `409` unavailable unit or requester |
| `POST /api/v1/discount-requests/{id}/decision` | API key | JSON below | `200 {"data":{"requestId":"...","status":"APPROVED"}}` | `400` invalid decision/comment; `409` unauthorized actor, self-decision, out-of-scope, or already decided |

### Create a booking

`POST /api/v1/bookings` accepts either unitCode and phone, or the unit database ID with an assigned representative and buyer name. Booking claims, price snapshots, price ladder changes, release checks, and outbox events run in the same serializable transaction as the internal booking flow.

```json
{
  "projectId": "project-id",
  "unitId": "unit-id",
  "representativeId": "representative-id",
  "buyerName": "Fictional Buyer",
  "buyerEmail": "buyer@example.com",
  "buyerPhone": "+919000000001",
  "coApplicantName": "Second Fictional Buyer",
  "paymentPlan": "CONSTRUCTION_LINKED"
}
```

Optional discounts require a matching approved request:

```json
{
  "projectId": "project-id",
  "unitId": "unit-id",
  "representativeId": "representative-id",
  "buyerName": "Fictional Buyer",
  "discountRequestId": "approved-request-id",
  "discountPercent": 2.5,
  "paymentPlan": "FLEXI"
}
```

Possible `paymentPlan` values are `CONSTRUCTION_LINKED`, `FLEXI`, and `DOWN_PAYMENT`. Concurrent claims return one `201` and a conflict `409` for the losing request. A request for an unreleased unit also returns `409`.

### Discount requests and decisions

Allowed reasons are `Competitive offer`, `Exceptional buyer circumstances`, `Bulk or multiple unit purchase`, `Payment plan adjustment`, and `Other approved commercial reason`.

```json
{
  "projectId": "project-id",
  "unitId": "unit-id",
  "requesterId": "representative-id",
  "discountPercent": 2.5,
  "reason": "Competitive offer"
}
```

Discounts at or below the representative's configured approval limit are approved automatically. Larger requests remain pending for manager or administrator review.

```json
{
  "actorId": "manager-id",
  "decision": "APPROVED",
  "comment": "Reviewed against the approved commercial terms."
}
```

`decision` must be `APPROVED` or `REJECTED`; a manager must be assigned to the request's project and within their limit. An administrator can review escalated requests. A requester cannot decide their own request.

## CSV endpoints

| Method and route | Authentication | Format / result |
| --- | --- | --- |
| `POST /api/v1/inventory/import` | API key | CSV body with headers `projectCode,towerCode,unitCode,floor,configuration,areaSqFt,facing,view,status,basePrice,currentPrice`; `200 {"imported":N}` |
| `GET /api/v1/inventory/export` | API key | CSV attachment of active project inventory |
| `GET /api/v1/bookings/export` | API key | CSV attachment of persisted bookings; optional `projectId` and `status` query filters |

Inventory import validates every row before the transaction, then applies rows in one transaction. It accepts AVAILABLE and BLOCKED rows and refuses to overwrite booked or held units. Invalid CSV shape/values return `400`; project, tower, uniqueness or locked-booking conflicts return `409`. Export routes return CSV rather than a JSON envelope.

## Session-authenticated endpoints

These routes use the signed-in application session and normal role/project scoping, not the integration API key.

| Method and route | Access | Request / result |
| --- | --- | --- |
| `GET /api/cost-sheets/estimate?unitId={id}&paymentPlan={key}&discountRequestId={id}` | Assigned sales representative | Downloadable pre-booking PDF. `unitId` is required; the optional discount must already be approved for that representative and unit. |
| `GET /api/bookings/{id}/cost-sheet` | User allowed to view that booking | Downloadable PDF generated from the persisted booking price snapshot. |
| `GET /api/reports/weekly?week=YYYY-MM-DD` | Signed-in user | CSV for the Monday-to-Monday week containing the date; project and representative visibility is enforced. Invalid dates return `400`. |

Both sheets include pricing, approved discounts when applied, the payment plan and instalments. The recorded booking sheet also identifies applicants. Parking, GST, stamp duty and registration estimates use the demo assumptions in the README.

## Webhooks

Verify the unchanged request bytes before parsing JSON. In Node.js, pass the raw Buffer, the value of x-aurum-signature and the server's configured signing secret to this function. Reject invalid signatures, check x-aurum-event against the verified type, deduplicate by event id and return a 2xx response once accepted.

```js
import { createHmac, timingSafeEqual } from "node:crypto";
function verifyEvent(raw, header, secret) {
  if (!secret || typeof header !== "string" || !/^sha256=[a-f0-9]{64}$/.test(header)) return false;
  const expected = createHmac("sha256", secret).update(raw).digest();
  return timingSafeEqual(expected, Buffer.from(header.slice(7), "hex"));
}
```

Configure `WEBHOOK_URL` and `WEBHOOK_SECRET` in the server environment. Only HTTPS endpoints (or localhost for development) are accepted. Each delivery is an HTTP `POST` with `Content-Type: application/json`, `x-aurum-event`, and `x-aurum-signature: sha256=<hex>`. The signature is HMAC-SHA256 over the exact UTF-8 request body. Secrets are not included in the JSON payload. Failed deliveries keep their outbox record, attempt count and last error for later retry.

Example shared envelope:

```json
{
  "id": "event-id",
  "type": "booking.created",
  "createdAt": "2026-12-19T12:00:00.000Z",
  "data": {
    "bookingId": "booking-id",
    "reference": "AG-ABC123DEF456",
    "projectId": "project-id",
    "unitId": "unit-id",
    "unitCode": "T1-0504",
    "representativeId": "representative-id",
    "listPrice": 25000000,
    "realisedPrice": 25000000,
    "paymentPlan": "CONSTRUCTION_LINKED"
  }
}
```

Representative event `data` examples:

```json
{"unitId":"unit-id","unitCode":"T1-0504","projectId":"project-id","from":"AVAILABLE","to":"BOOKED","bookingReference":"AG-ABC123DEF456"}
```

```json
{"projectId":"project-id","unitId":"unit-id","unitCode":"T1-0504","previousPrice":"25000000","currentPrice":25250000,"reason":"Booking threshold price ladder"}
```

```json
{"requestId":"request-id","projectId":"project-id","unitId":"unit-id","requesterId":"representative-id","decidedById":"manager-id","discountPercent":2.5,"reason":"Competitive offer","comment":"Approved."}
```

The implemented event names include `unit.created`, `unit.released`, `unit.status_changed`, `booking.created`, `booking.cancelled`, `price.changed`, `discount.requested`, `discount.approved`, `discount.rejected`, `release.phase_opened`, and `release.premium_units_reserved`. Some payloads have `decidedById: null` and `approvalType: "within_representative_authority"` for an automatic in-limit approval.

`POST /api/v1/webhooks/retry` requires the integration key and returns delivery counts, for example `{"delivered":2,"queued":1,"configured":true}`. If no valid webhook destination and secret are configured, events remain queued.

## External reservations

See [API examples and expiry](API.md#external-reservations).
