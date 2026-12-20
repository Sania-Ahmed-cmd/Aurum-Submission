import "server-only";
import { createHmac } from "node:crypto";
import { prisma } from "@/lib/prisma";
import type { Prisma, WebhookEvent } from "@prisma/client";

export async function queueWebhook(tx: Prisma.TransactionClient, eventType: string, payload: Prisma.InputJsonValue) {
  await tx.webhookEvent.create({ data: { eventType, payload } });
}

/** Durable outbox delivery; failures remain queued for a later retry. */
export async function dispatchPendingWebhooks(limit = 10) {
  const endpoint = process.env.WEBHOOK_URL;
  const secret = process.env.WEBHOOK_SECRET;
  if (!endpoint || !secret) return { delivered: 0, queued: 0, configured: false };
  let url: URL;
  try {
    url = new URL(endpoint);
    if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
      return { delivered: 0, queued: 0, configured: false };
    }
  } catch {
    return { delivered: 0, queued: 0, configured: false };
  }

  const events = await prisma.webhookEvent.findMany({
    where: { deliveredAt: null },
    orderBy: { createdAt: "asc" },
    take: Math.max(1, Math.min(limit, 25)),
  });
  let delivered = 0;
  for (const event of events) {
    if (await deliverWebhook(event, url, secret)) delivered += 1;
  }
  return { delivered, queued: events.length - delivered, configured: true };
}

async function deliverWebhook(event: WebhookEvent, url: URL, secret: string) {
  const body = JSON.stringify({ id: event.id, type: event.eventType, createdAt: event.createdAt.toISOString(), data: event.payload });
  const signature = createHmac("sha256", secret).update(body).digest("hex");
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-aurum-signature": `sha256=${signature}`, "x-aurum-event": event.eventType },
      body,
      signal: AbortSignal.timeout(3000),
      cache: "no-store",
    });
    if (!response.ok) throw new Error(`Webhook returned HTTP ${response.status}`);
    await prisma.webhookEvent.update({ where: { id: event.id }, data: { deliveredAt: new Date(), attemptCount: { increment: 1 }, lastError: null } });
    return true;
  } catch {
    // Fetch errors can include the configured destination URL. Keep the durable
    // diagnostic generic so URL credentials or tokens cannot be persisted.
    await prisma.webhookEvent.update({ where: { id: event.id }, data: { attemptCount: { increment: 1 }, lastError: "Delivery failed; check webhook destination and receiver logs." } });
    return false;
  }
}
