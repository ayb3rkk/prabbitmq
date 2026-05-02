// DLQ replay: take messages off a dead-letter queue and re-publish them to
// their original exchange + routing key. Two flavors:
//
//   plan(name, count)    — read-safe. Peeks (ack_requeue_true) and computes
//                          what WOULD happen. Surfaces destinations, sample
//                          payloads, and a copyable curl command. Always
//                          allowed, even on read-only clusters.
//
//   execute(name, opts)  — mutating. Per-message: publish to original; on
//                          success, ack-and-remove from the DLQ. Stops at
//                          the first publish failure. Gated by the cluster's
//                          allowMutations flag in the route.
//
// We deliberately re-publish *one at a time* even though it costs N round
// trips: this gives clean atomicity (publish then ack) and lets us report
// exact partial-success counts when something blows up halfway through.

import type { PeekedMessage } from "./dlqGrouping.js";
import { rabbitFetch, type RabbitFetchTarget } from "./broker.js";

const enc = (s: string) => encodeURIComponent(s);

// Headers we strip when re-publishing — these are "this message failed"
// metadata that shouldn't ride along on the retry. The user can opt out via
// stripExceptionHeaders=false (rarely useful, but supported).
const STRIPPABLE_HEADERS = new Set([
  "x-exception-message",
  "x-exception-stacktrace",
  "x-original-exchange",
  "x-original-routing-key",
  "x-original-routingkey", // spring-cloud-stream camel variant
  "x-death",
  "x-first-death-exchange",
  "x-first-death-queue",
  "x-first-death-reason",
  "x-last-death-exchange",
  "x-last-death-queue",
  "x-last-death-reason",
]);

export interface ReplayPlanItem {
  /** Stable identifier for this position (1-based) — also used as the message
   *  ID when the broker doesn't supply one. */
  index: number;
  messageId: string;
  /** Where it would be re-published to. */
  destinationExchange: string;
  destinationRoutingKey: string;
  /** Headers we'd strip vs keep. */
  strippedHeaders: string[];
  keptHeaders: string[];
  payloadBytes: number;
  /** Truncated payload preview, JSON-stringified. */
  payloadPreview: string;
  /** Cause of the original failure, surfaced to the user. */
  reasonHint: string | null;
}

export interface ReplayPlan {
  queue: string;
  vhost: string;
  total: number;
  items: ReplayPlanItem[];
  /** Distribution of destinations so the UI can summarise "all going to X". */
  destinationCounts: Record<string, number>;
  /** Number of messages we couldn't infer a destination for — these would
   *  be skipped on execute (no x-original-exchange header). */
  undeliverable: number;
  /** A curl command the user can paste to replay the head message manually. */
  sampleCurl: string;
}

const stringifyPayloadPreview = (payload: unknown, maxLen = 200): string => {
  try {
    if (typeof payload === "string") return payload.slice(0, maxLen);
    return JSON.stringify(payload).slice(0, maxLen);
  } catch {
    return "(unserializable payload)";
  }
};

const headerString = (h: Record<string, unknown>, ...keys: string[]): string | null => {
  for (const k of keys) {
    const v = h[k];
    if (typeof v === "string") return v;
    if (typeof v === "number") return String(v);
  }
  return null;
};

const inferDestination = (
  msg: PeekedMessage
): { exchange: string; routingKey: string } | null => {
  const origExchange =
    headerString(msg.headers, "x-original-exchange") ?? msg.exchange ?? null;
  const origRoutingKey =
    headerString(msg.headers, "x-original-routing-key", "x-original-routingKey") ??
    msg.routingKey ??
    null;
  if (!origExchange || !origRoutingKey) return null;
  return { exchange: origExchange, routingKey: origRoutingKey };
};

const splitHeaders = (
  headers: Record<string, unknown>,
  strip: boolean
): { stripped: string[]; kept: string[]; output: Record<string, unknown> } => {
  const stripped: string[] = [];
  const kept: string[] = [];
  const output: Record<string, unknown> = {};
  for (const k of Object.keys(headers)) {
    if (strip && STRIPPABLE_HEADERS.has(k.toLowerCase())) {
      stripped.push(k);
    } else {
      kept.push(k);
      output[k] = headers[k];
    }
  }
  return { stripped, kept, output };
};

/** Build a read-only replay plan from a peeked sample. Pure function. */
export const buildPlan = (
  vhost: string,
  queueName: string,
  messages: PeekedMessage[],
  stripExceptionHeaders = true
): ReplayPlan => {
  const items: ReplayPlanItem[] = [];
  const destinationCounts: Record<string, number> = {};
  let undeliverable = 0;

  messages.forEach((m, i) => {
    const dest = inferDestination(m);
    if (!dest) {
      undeliverable++;
      return;
    }
    const { stripped, kept } = splitHeaders(m.headers, stripExceptionHeaders);
    const reasonHint =
      headerString(m.headers, "x-exception-message") ??
      (Array.isArray(m.headers["x-death"]) &&
      m.headers["x-death"].length > 0 &&
      typeof m.headers["x-death"][0] === "object"
        ? (m.headers["x-death"][0] as { reason?: string }).reason ?? null
        : null);

    items.push({
      index: i + 1,
      messageId: m.properties.messageId ?? `pos_${i + 1}`,
      destinationExchange: dest.exchange,
      destinationRoutingKey: dest.routingKey,
      strippedHeaders: stripped,
      keptHeaders: kept,
      payloadBytes: m.payloadBytes,
      payloadPreview: stringifyPayloadPreview(m.payload),
      reasonHint,
    });
    const k = `${dest.exchange} → ${dest.routingKey}`;
    destinationCounts[k] = (destinationCounts[k] ?? 0) + 1;
  });

  // A copy-pasteable example for the head message — useful when you want
  // to verify the path manually before running the bulk replay.
  const head = items[0];
  const sampleCurl = head
    ? `curl -u USER:PASS -X POST \\
  https://YOUR_BROKER/api/exchanges/${enc(vhost)}/${enc(head.destinationExchange)}/publish \\
  -H 'content-type: application/json' \\
  -d '{
    "properties": {},
    "routing_key": ${JSON.stringify(head.destinationRoutingKey)},
    "payload": ${JSON.stringify(JSON.stringify(messages[0]?.payload ?? null))},
    "payload_encoding": "string"
  }'`
    : "";

  return {
    queue: queueName,
    vhost,
    total: messages.length,
    items,
    destinationCounts,
    undeliverable,
    sampleCurl,
  };
};

// ─── Execution ──────────────────────────────────────────────────────────────

export interface ReplayExecuteRequest {
  count: number;
  mode: "publish-only" | "publish-and-remove";
  stripExceptionHeaders?: boolean;
  /** Reset the `retry-count` header to 0 so downstream consumers don't
   *  immediately drop the replay back to DLQ on their first failure. */
  resetRetryCount?: boolean;
}

export interface ReplayExecuteResult {
  requested: number;
  published: number;
  removed: number;
  failures: Array<{ index: number; messageId: string; error: string }>;
  destinationCounts: Record<string, number>;
}

interface ExecuteDeps {
  /** Peek N messages with the given ackmode. Returns null on transport error. */
  peek: (
    target: RabbitFetchTarget,
    vhost: string,
    name: string,
    count: number,
    ackmode: "ack_requeue_true" | "ack_requeue_false"
  ) => Promise<PeekedMessage[] | null>;
}

/** Per-message replay loop. Documented atomicity: publish first, then if the
 *  remove mode is requested, consume one head message with ack_requeue_false.
 *  There's a small race window if new messages arrive at the head between
 *  steps — for DLQs with no inflow (the common case) this is a non-issue. */
export const executeReplay = async (
  target: RabbitFetchTarget,
  vhost: string,
  name: string,
  req: ReplayExecuteRequest,
  deps: ExecuteDeps
): Promise<ReplayExecuteResult> => {
  const stripExceptionHeaders = req.stripExceptionHeaders ?? true;
  const failures: Array<{ index: number; messageId: string; error: string }> = [];
  const destinationCounts: Record<string, number> = {};
  let published = 0;
  let removed = 0;

  // First, peek the batch with safe ackmode so we can plan out the destinations
  // and bail early if nothing's actionable.
  const sample = await deps.peek(target, vhost, name, req.count, "ack_requeue_true");
  if (!sample) throw new Error("peek failed (network or auth)");
  if (sample.length === 0) {
    return { requested: 0, published: 0, removed: 0, failures: [], destinationCounts: {} };
  }

  for (let i = 0; i < sample.length; i++) {
    const msg = sample[i]!;
    const dest = inferDestination(msg);
    const messageId = msg.properties.messageId ?? `pos_${i + 1}`;
    if (!dest) {
      failures.push({ index: i + 1, messageId, error: "no x-original-exchange / routingKey" });
      // Stop the loop — we can't safely advance past a message we won't replay.
      break;
    }

    const { output: outHeaders } = splitHeaders(msg.headers, stripExceptionHeaders);
    if (req.resetRetryCount) outHeaders["retry-count"] = 0;

    const props: Record<string, unknown> = {
      content_type: msg.properties.contentType,
      content_encoding: msg.properties.contentEncoding,
      delivery_mode: msg.properties.deliveryMode ?? 2,
      priority: msg.properties.priority,
      correlation_id: msg.properties.correlationId,
      message_id: msg.properties.messageId,
      timestamp: msg.properties.timestamp,
      type: msg.properties.type,
      app_id: msg.properties.appId,
      expiration: msg.properties.expiration,
      headers: outHeaders,
    };
    // Strip undefined props to keep the publish body clean.
    for (const k of Object.keys(props)) if (props[k] === undefined) delete props[k];

    const payloadString =
      typeof msg.payload === "string" ? msg.payload : JSON.stringify(msg.payload);

    const publishRes = await rabbitFetch(target, `/exchanges/${enc(vhost)}/${enc(dest.exchange)}/publish`, {
      method: "POST",
      body: JSON.stringify({
        properties: props,
        routing_key: dest.routingKey,
        payload: payloadString,
        payload_encoding: "string",
      }),
    });

    if (!publishRes.ok) {
      failures.push({
        index: i + 1,
        messageId,
        error: `publish failed: HTTP ${publishRes.status}`,
      });
      break;
    }

    const publishBody = (await publishRes.json().catch(() => ({}))) as { routed?: boolean };
    if (publishBody.routed === false) {
      failures.push({
        index: i + 1,
        messageId,
        error: `published but not routed (no binding for ${dest.routingKey})`,
      });
      break;
    }

    published++;
    const k = `${dest.exchange} → ${dest.routingKey}`;
    destinationCounts[k] = (destinationCounts[k] ?? 0) + 1;

    // Remove from DLQ by consuming the head message destructively. This is
    // the race window — for DLQs with non-zero inflow, the head may have
    // changed. publish-only mode skips this step (messages stay on DLQ).
    if (req.mode === "publish-and-remove") {
      const removeRes = await deps.peek(target, vhost, name, 1, "ack_requeue_false");
      if (removeRes && removeRes.length === 1) removed++;
      // If the remove fails, we've now duplicated this message in the
      // upstream queue. Worth a warning, but not a hard failure.
    }
  }

  return {
    requested: sample.length,
    published,
    removed,
    failures,
    destinationCounts,
  };
};

// Re-export so the route can call buildPlan with peeked messages.
export type { PeekedMessage };
