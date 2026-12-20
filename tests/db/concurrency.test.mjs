import { createServer as createHttpServer } from "node:http";
import { randomBytes, createHmac } from "node:crypto";
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AssignmentRole, PrismaClient, Role, UnitStatus } from "@prisma/client";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const nextCli = path.join(projectRoot, "node_modules", "next", "dist", "bin", "next");
const databaseUrl = new URL(process.env.DATABASE_URL ?? "");
const apiKey = process.env.INTEGRATION_API_KEY ?? "";
const prisma = new PrismaClient();
let serverProcess;

after(async () => {
  if (serverProcess && serverProcess.exitCode === null) {
    serverProcess.kill();
    await new Promise((resolve) => {
      const timeout = setTimeout(resolve, 3000);
      serverProcess.once("exit", () => { clearTimeout(timeout); resolve(); });
    });
  }
  await prisma.$disconnect();
});

async function unusedPort() {
  const server = createServer();
  await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return address.port;
}

async function waitForServer(url, child) {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error("Next.js test server exited before it became ready.");
    try {
      const response = await fetch(`${url}/api/v1/units`, { headers: { authorization: `Bearer ${apiKey}` } });
      if (response.ok) return;
    } catch {
      // The local server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error("Next.js test server did not become ready within 60 seconds.");
}

test("simultaneous API bookings cannot double-book one released unit", async (t) => {
  assert.match(databaseUrl.pathname, /^\/aurum_assessment_test_[a-f0-9]{12}$/);
  assert.ok(["localhost", "127.0.0.1", "::1"].includes(databaseUrl.hostname));
  assert.ok(apiKey.length >= 32);

  const suffix = Date.now().toString();
  const project = await prisma.project.create({ data: { name: "Concurrency Test Homes", code: `test-${suffix}`, location: "Demo location" } });
  const tower = await prisma.tower.create({ data: { projectId: project.id, code: "T1", name: "Test Tower", floors: 1, unitsPerFloor: 1 } });
  const phase = await prisma.releasePhase.create({ data: { projectId: project.id, towerId: tower.id, name: "Released test phase", released: true, releasedAt: new Date() } });
  const [repOne, repTwo] = await Promise.all([
    prisma.user.create({ data: { name: "Test Representative One", email: `rep-one-${suffix}@example.com`, passwordHash: randomBytes(32).toString("hex"), role: Role.SALES_REPRESENTATIVE, approvalLimitPercent: 1 } }),
    prisma.user.create({ data: { name: "Test Representative Two", email: `rep-two-${suffix}@example.com`, passwordHash: randomBytes(32).toString("hex"), role: Role.SALES_REPRESENTATIVE, approvalLimitPercent: 1 } }),
  ]);
  const manager = await prisma.user.create({ data: { name: "Test Sales Manager", email: `manager-${suffix}@example.com`, passwordHash: randomBytes(32).toString("hex"), role: Role.SALES_MANAGER, approvalLimitPercent: 3 } });
  await prisma.projectAssignment.createMany({ data: [repOne, repTwo].map((user) => ({ userId: user.id, projectId: project.id, role: AssignmentRole.REPRESENTATIVE })) });
  await prisma.projectAssignment.create({ data: { userId: manager.id, projectId: project.id, role: AssignmentRole.MANAGER } });
  await prisma.pricingRule.create({ data: { projectId: project.id, towerId: tower.id, baseRatePerSqFt: 25_000, bookingsPerIncrease: 1, bookingIncreasePercent: 10 } });
  const unit = await prisma.unit.create({
    data: { projectId: project.id, towerId: tower.id, releasePhaseId: phase.id, code: "T1-0101", floor: 1, configuration: "2 BHK", areaSqFt: 840, facing: "East", view: "Garden", status: UnitStatus.AVAILABLE, basePrice: 21_000_000, currentPrice: 21_000_000 },
  });
  const discountUnit = await prisma.unit.create({
    data: { projectId: project.id, towerId: tower.id, releasePhaseId: phase.id, code: "T1-0102", floor: 1, configuration: "2 BHK", areaSqFt: 840, facing: "East", view: "Garden", status: UnitStatus.AVAILABLE, basePrice: 21_000_000, currentPrice: 21_000_000 },
  });

  const deliveries = [];
  const secret = randomBytes(32).toString("hex");
  let failOnce = true;
  const receiver = createHttpServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    const signature = "sha256=" + createHmac("sha256", secret).update(body).digest("hex");
    if (signature !== req.headers["x-aurum-signature"]) return res.writeHead(401).end();
    if (failOnce) { failOnce = false; return res.writeHead(503).end(); }
    deliveries.push(JSON.parse(body));
    res.writeHead(204).end();
  });
  await new Promise(resolve => receiver.listen(0, "127.0.0.1", resolve));
  t.after(() => receiver.close());
  const receiverUrl = "http://127.0.0.1:" + receiver.address().port;
  const port = await unusedPort();
  const url = `http://127.0.0.1:${port}`;
  serverProcess = spawn(process.execPath, [nextCli, "dev", "--hostname", "127.0.0.1", "--port", String(port)], {
    cwd: projectRoot,
    env: { ...process.env, AURUM_HOLD_HOURS: "3", WEBHOOK_URL: receiverUrl, WEBHOOK_SECRET: secret },
    stdio: "ignore",
    windowsHide: true,
  });
  await waitForServer(url, serverProcess);

  let openRequests = 0;
  let releaseRequests;
  const simultaneousStart = new Promise((resolve) => { releaseRequests = resolve; });
  const book = async (representativeId, buyerSuffix) => {
    openRequests += 1;
    if (openRequests === 2) releaseRequests();
    await simultaneousStart;
    return fetch(`${url}/api/v1/bookings`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ projectId: project.id, unitId: unit.id, representativeId, buyerName: `Fictional Buyer ${buyerSuffix}`, buyerPhone: `+91900000000${buyerSuffix}`, paymentPlan: "CONSTRUCTION_LINKED" }),
    });
  };

  const responses = await Promise.all([book(repOne.id, "1"), book(repTwo.id, "2")]);
  const statuses = responses.map((response) => response.status).sort((a, b) => a - b);
  assert.deepEqual(statuses, [201, 409], "one request must be created and one must conflict");
  const bodies = await Promise.all(responses.map((response) => response.json()));
  assert.equal(bodies.filter((body) => typeof body.data?.id === "string").length, 1);
  assert.equal(bodies.filter((body) => typeof body.error === "string").length, 1);

  const [bookingCount, finalUnit] = await Promise.all([
    prisma.booking.count({ where: { projectId: project.id, unitId: unit.id } }),
    prisma.unit.findUnique({ where: { id: unit.id }, select: { status: true } }),
  ]);
  assert.equal(bookingCount, 1, "exactly one persisted booking must exist");
  assert.equal(finalUnit?.status, UnitStatus.BOOKED, "the unit must end in BOOKED state");
  const firstBooking = await prisma.booking.findFirst({ where: { projectId: project.id, unitId: unit.id } });
  await t.test("one sale advances the ladder exactly once", async () => {
    const ladderUnit = await prisma.unit.findUnique({ where: { id: discountUnit.id }, select: { currentPrice: true } });
    const ladderHistory = await prisma.unitPriceHistory.count({ where: { projectId: project.id, unitId: discountUnit.id } });
    assert.equal(firstBooking?.listPrice.toNumber(), 21_000_000, "the successful booking keeps its original list-price snapshot");
    assert.equal(ladderUnit?.currentPrice.toNumber(), 23_100_000, "the first booking triggers the configured 10 percent tower price step");
    assert.equal(ladderHistory, 1, "one threshold crossing records one price-history entry");
  });

  const unauthenticatedUnits = await fetch(`${url}/api/v1/units`);
  assert.equal(unauthenticatedUnits.status, 401, "integration routes require the API key");

  const submitDiscount = (requesterId, discountPercent) => fetch(`${url}/api/v1/discount-requests`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ projectId: project.id, unitId: discountUnit.id, requesterId, discountPercent, reason: "Competitive offer" }),
  });
  const withinLimitResponse = await submitDiscount(repOne.id, 1);
  const withinLimitBody = await withinLimitResponse.json();
  assert.equal(withinLimitResponse.status, 201);
  assert.equal(withinLimitBody.data.status, "APPROVED", "a discount within the representative's limit is immediately usable");
  assert.equal(withinLimitBody.data.decidedById, null, "automatic approval does not impersonate a manager");

  const [approvalRequestResponse, rejectionRequestResponse] = await Promise.all([submitDiscount(repOne.id, 2.5), submitDiscount(repTwo.id, 2.5)]);
  const approvalRequest = (await approvalRequestResponse.json()).data;
  const rejectionRequest = (await rejectionRequestResponse.json()).data;
  assert.equal(approvalRequestResponse.status, 201);
  assert.equal(rejectionRequestResponse.status, 201);
  assert.equal(approvalRequest.status, "PENDING");
  assert.equal(rejectionRequest.status, "PENDING");

  const decision = (requestId, actorId, value) => fetch(`${url}/api/v1/discount-requests/${requestId}/decision`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ actorId, decision: value, comment: "Reviewed against the approved commercial terms." }),
  });
  await t.test("pending discount cannot fund a booking and a manager cannot exceed 3%", async () => {
    const pending = await fetch(url + "/api/v1/bookings", {
      method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + apiKey },
      body: JSON.stringify({ projectId: project.id, unitId: discountUnit.id, representativeId: repOne.id,
        buyerName: "Pending Discount Buyer", discountRequestId: approvalRequest.id, discountPercent: 2.5 }),
    });
    assert.equal(pending.status, 400);
    assert.equal(await prisma.booking.count({ where: { unitId: discountUnit.id } }), 0);
    const escalated = await submitDiscount(repOne.id, 4);
    assert.equal(escalated.status, 201);
    const { data } = await escalated.json();
    assert.equal((await decision(data.id, manager.id, "APPROVED")).status, 409);
    assert.equal((await prisma.discountRequest.findUniqueOrThrow({ where: { id: data.id } })).status, "PENDING");
  });
  const selfApproval = await decision(approvalRequest.id, repOne.id, "APPROVED");
  assert.equal(selfApproval.status, 409, "a representative cannot approve or decide requests");
  const [approvedResponse, rejectedResponse] = await Promise.all([
    decision(approvalRequest.id, manager.id, "APPROVED"),
    decision(rejectionRequest.id, manager.id, "REJECTED"),
  ]);
  assert.equal(approvedResponse.status, 200);
  assert.equal(rejectedResponse.status, 200);

  const rejectedBookingResponse = await fetch(`${url}/api/v1/bookings`, {
    method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ projectId: project.id, unitId: discountUnit.id, representativeId: repTwo.id, buyerName: "Rejected Discount Buyer", discountRequestId: rejectionRequest.id, discountPercent: 2.5 }),
  });
  assert.equal(rejectedBookingResponse.status, 400, "a rejected discount cannot be applied to a booking");
  const discountedBookingResponse = await fetch(`${url}/api/v1/bookings`, {
    method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ projectId: project.id, unitId: discountUnit.id, representativeId: repOne.id, buyerName: "Approved Discount Buyer", discountRequestId: approvalRequest.id, discountPercent: 2.5 }),
  });
  assert.equal(discountedBookingResponse.status, 201);
  const discountedBooking = (await discountedBookingResponse.json()).data;
  assert.equal(Number(discountedBooking.listPrice), 23_100_000);
  assert.equal(Number(discountedBooking.realisedPrice), 22_522_500, "approved discount applies to the locked list price");

  const closedPhase = await prisma.releasePhase.create({ data: { projectId: project.id, towerId: tower.id, name: "Second test phase", released: false, previousCompletionThreshold: 100 } });
  await t.test("earlier booking retains list and realised prices after a second sale", async () => {
    const saved = await prisma.booking.findUniqueOrThrow({ where: { id: firstBooking.id } });
    assert.equal(saved.listPrice.toNumber(), 21_000_000);
    assert.equal(saved.realisedPrice.toNumber(), 21_000_000);
  });
  const unreleasedUnit = await prisma.unit.create({ data: { projectId: project.id, towerId: tower.id, releasePhaseId: closedPhase.id, code: "T1-0103", floor: 1, configuration: "2 BHK", areaSqFt: 840, facing: "East", view: "Garden", status: UnitStatus.AVAILABLE, basePrice: 21_000_000, currentPrice: 21_000_000 } });
  const unreleasedResponse = await fetch(`${url}/api/v1/bookings`, {
    method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ projectId: project.id, unitId: unreleasedUnit.id, representativeId: repOne.id, buyerName: "Unreleased Buyer" }),
  });
  assert.equal(unreleasedResponse.status, 409, "an unreleased unit must be rejected by the API");
  assert.equal(await prisma.booking.count({ where: { projectId: project.id, unitId: unreleasedUnit.id } }), 0);

  const csvHeaders = "projectCode,towerCode,unitCode,floor,configuration,areaSqFt,facing,view,status,basePrice,currentPrice";
  const csvRow = `${project.code},T1,T1-0104,1,2 BHK,840,East,Garden,AVAILABLE,21000000,21000000`;
  const csvImport = await fetch(`${url}/api/v1/inventory/import`, {
    method: "POST", headers: { "content-type": "text/csv", authorization: `Bearer ${apiKey}` }, body: `${csvHeaders}\n${csvRow}`,
  });
  assert.equal(csvImport.status, 200);
  assert.equal((await csvImport.json()).imported, 1);
  const badCsvImport = await fetch(`${url}/api/v1/inventory/import`, {
    method: "POST", headers: { "content-type": "text/csv", authorization: `Bearer ${apiKey}` }, body: `${csvHeaders}\n${project.code},T1,T1-0105,not-a-floor,2 BHK,840,East,Garden,AVAILABLE,21000000,21000000`,
  });
  assert.equal(badCsvImport.status, 400, "an invalid CSV row is rejected before any import");
  assert.equal(await prisma.unit.count({ where: { projectId: project.id, code: "T1-0105" } }), 0);
  const csvExport = await fetch(`${url}/api/v1/inventory/export`, { headers: { authorization: `Bearer ${apiKey}` } });
  assert.equal(csvExport.status, 200);
  assert.match(await csvExport.text(), /T1-0104/);

  const webhookTypes = await prisma.webhookEvent.groupBy({ by: ["eventType"], _count: { _all: true } });
  const counts = new Map(webhookTypes.map((entry) => [entry.eventType, entry._count._all]));
  assert.equal(counts.get("booking.created"), 2, "only successful bookings emit booking-created events");
  assert.equal(counts.get("unit.status_changed"), 2, "successful booking status changes are queued");
  assert.ok((counts.get("price.changed") ?? 0) >= 1, "the price ladder queues a price-change event");
  assert.equal(counts.get("discount.approved"), 2, "automatic and manager approvals emit approval events");
  assert.equal(counts.get("discount.rejected"), 1, "rejection emits a rejection event");
  console.log("Verified API concurrency, price ladder/lock, release rejection, discount authority/decisions, API-key protection, CSV import/export, and transactional webhook events.");
  const api = (path, input, method = input ? "POST" : "GET") => fetch(url + "/api/v1/" + path, {
    method, headers: { "x-api-key": apiKey, "content-type": "application/json" },
    body: input ? JSON.stringify(input) : undefined,
  });
  for (const path of ["units", "units/T1-0101", "prices", "prices/T1-0102", "bookings", "discount-requests", "bookings/export", "inventory/export"]) {
    assert.equal((await fetch(url + "/api/v1/" + path)).status, 401, path);
    assert.equal((await api(path)).status, 200, path);
  }
  for (const path of ["holds", "bookings", "discount-requests", "webhooks/retry", "inventory/import"]) {
    assert.equal((await fetch(url + "/api/v1/" + path, { method: "POST", headers: { "x-api-key": "invalid" } })).status, 401, path);
  }
  assert.equal((await api("prices/T1-0103")).status, 404);
  assert.equal((await api("units/T1-0103")).status, 404);
  assert.equal((await (await api("prices/T1-0102")).json()).data.listPrice, 23_100_000, "the detailed price endpoint retains the second booking price");
  assert.equal((await api("units?floor=x")).status, 400);
  for (const path of ["discount-requests", "discount-requests/" + approvalRequest.id + "/decision", "bookings"]) {
    const malformed = await fetch(url + "/api/v1/" + path, { method: "POST", headers: { "x-api-key": apiKey, "content-type": "application/json" }, body: "null" });
    assert.equal(malformed.status, 400, path);
  }
  for (const action of ["approve", "reject"]) {
    assert.equal((await api("discount-requests/" + approvalRequest.id + "/" + action, { comment: "Missing session" })).status, 401);
  }
  assert.equal((await fetch(url + "/api/v1/discount-requests/" + approvalRequest.id + "/decision", { method: "POST" })).status, 401);
  assert.equal((await fetch(url + "/api/v1/holds", { method: "DELETE" })).status, 401);
  const hold = { unitCode: "T1-0104", phone: "9000000001" };
  assert.equal((await api("holds", { ...hold, phone: "x" })).status, 400);
  const reservation = await api("holds", hold);
  assert.equal(reservation.status, 201);
  const remaining = Date.parse((await reservation.json()).data.expiresAt) - Date.now();
  assert.ok(Math.abs(remaining - 3 * 3600000) < 60000, "hold respects configured hours");
  assert.equal((await api("holds", hold)).status, 409);
  assert.equal((await api("bookings", { ...hold, phone: "9000000002" })).status, 409);
  await prisma.$executeRaw`UPDATE "ExternalHold" SET "expiresAt" = NOW() - INTERVAL '1 minute'`;
  assert.equal((await (await api("holds", null, "DELETE")).json()).data.expired, 1);
  assert.equal((await api("holds", hold)).status, 201);
  const booked = await api("bookings", { ...hold, phone: "+919000000001", buyerName: "External Test" });
  assert.equal(booked.status, 201);
  assert.equal((await api("units/T1-0103")).status, 200, "100% sold opens the next release phase");
  const receipt = (await booked.json()).data;
  assert.match(receipt.reference, /^AG-[A-F0-9]{12}$/);
  assert.equal((await api("bookings/" + receipt.id)).status, 200);
  assert.equal((await fetch(url + "/api/v1/bookings/" + receipt.id)).status, 401);
  assert.equal((await api("bookings/export?status=unknown")).status, 400);
  assert.equal((await api("bookings", hold)).status, 409);
  assert.ok((await (await api("bookings/export")).text()).includes(receipt.reference));
  assert.equal((await api("webhooks/retry", {})).status, 200);
  for (const type of ["booking.created", "unit.status_changed", "price.changed", "discount.approved", "discount.rejected"]) {
    assert.ok(deliveries.some(event => event.type === type && event.id), type);
  }
  assert.equal(await prisma.webhookEvent.count({ where: { deliveredAt: null } }), 0);
  assert.ok(await prisma.webhookEvent.count({ where: { attemptCount: { gt: 1 } } }));
});
