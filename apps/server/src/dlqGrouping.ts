// Group dead-letter-queue messages by error fingerprint so a 12k-message DLQ
// becomes a 5-bucket "what's actually broken" view instead of a wall of JSON.
//
// Spring AMQP / Spring Cloud Stream is by far the dominant publisher we see,
// so this module knows that header dialect well. It also gracefully handles
// pure RabbitMQ x-death-only messages (no Spring headers at all).

import { createHash } from "node:crypto";

// ─── Inputs ─────────────────────────────────────────────────────────────────

export interface PeekedMessage {
  queue: string;
  exchange: string;
  routingKey: string;
  redelivered: boolean;
  properties: {
    contentType?: string;
    contentEncoding?: string;
    deliveryMode?: number;
    priority?: number;
    correlationId?: string;
    messageId?: string;
    timestamp?: number;
    type?: string;
    appId?: string;
    expiration?: string;
  };
  headers: Record<string, unknown>;
  payloadBytes: number;
  payload: unknown;
}

// ─── Extracted shape ────────────────────────────────────────────────────────

interface ExtractedError {
  /** Short, human-friendly reason. Always populated. */
  reason: string;
  /** Fully-qualified root cause class, e.g. "java.io.FileNotFoundException". */
  rootClass: string | null;
  /** Just the trailing class name. Used for compact UI rendering. */
  rootClassShort: string | null;
  /** Top frames from the deepest cause, line numbers and identity hashes
   *  stripped so independent occurrences fingerprint the same. */
  topFrames: string[];
  /** Where the message came from (Spring AMQP records this on dead-letter). */
  originalExchange: string | null;
  originalRoutingKey: string | null;
  retryCount: number | null;
  /** W3C trace context, useful for tracing-tool deeplinks later. */
  traceParent: string | null;
}

const STRIP_IDENTITY_HASH = /@[0-9a-f]{6,}/g;
const STRIP_LINE_NUMBERS = /:\d+\)/g;

const headerString = (h: Record<string, unknown>, key: string): string | null => {
  // Spring AMQP encodes headers as raw strings, but some clients wrap
  // values in {bytes, contentType}; we only ever read scalars here.
  const v = h[key];
  if (typeof v === "string") return v;
  if (typeof v === "number") return String(v);
  return null;
};

/** Look up a header under several aliases (kebab vs. camel etc.). */
const headerAny = (h: Record<string, unknown>, ...keys: string[]): string | null => {
  for (const k of keys) {
    const v = headerString(h, k);
    if (v != null) return v;
  }
  return null;
};

// Try to parse `org.springframework.messaging.MessageHandlingException: foo bar`
// → ["org.springframework.messaging.MessageHandlingException", "foo bar"].
const parseExceptionLine = (line: string): { fqcn: string; msg: string } | null => {
  const m = line.match(/^([a-zA-Z][\w.$]+(?:Exception|Error|Throwable))(?::\s*(.*))?$/);
  if (!m) return null;
  return { fqcn: m[1]!, msg: (m[2] ?? "").trim() };
};

const shortClass = (fqcn: string): string => {
  const parts = fqcn.split(".");
  return parts[parts.length - 1] ?? fqcn;
};

/** Walk through `Caused by: ` chain and return the deepest exception class +
 *  its top frames, with normalization that makes equivalent stacks hash the
 *  same (object identity hashes and line numbers stripped). */
const parseStack = (
  stack: string
): { rootClass: string | null; rootMessage: string | null; topFrames: string[] } => {
  if (!stack) return { rootClass: null, rootMessage: null, topFrames: [] };

  // Split into "frames" within each exception block. Each `Caused by:` starts
  // a new block. We want the LAST block (deepest cause) and its top "at"
  // frames.
  const lines = stack.split(/\r?\n/);
  // Locate the deepest "Caused by:" or use line 0 as the only block.
  let blockStart = 0;
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i]!.trim();
    if (ln.startsWith("Caused by:")) blockStart = i;
  }

  // The header line of the deepest block:
  const headerLine = (lines[blockStart] ?? "").replace(/^Caused by:\s*/, "").trim();
  const parsed = parseExceptionLine(headerLine);
  const rootClass = parsed?.fqcn ?? null;
  const rootMessage = parsed?.msg || null;

  // Collect up to N normalized frames from that block.
  const frames: string[] = [];
  for (let i = blockStart + 1; i < lines.length && frames.length < 3; i++) {
    const ln = lines[i]!.trim();
    if (ln.startsWith("Caused by:") || ln.startsWith("Suppressed:")) break;
    if (!ln.startsWith("at ")) continue;
    const norm = ln.replace(STRIP_IDENTITY_HASH, "@*").replace(STRIP_LINE_NUMBERS, ":*)");
    frames.push(norm);
  }
  return { rootClass, rootMessage, topFrames: frames };
};

export const extractError = (msg: PeekedMessage): ExtractedError => {
  const h = msg.headers ?? {};
  const exMsg = headerAny(h, "x-exception-message");
  const stack = headerAny(h, "x-exception-stacktrace") ?? "";
  const { rootClass, rootMessage, topFrames } = parseStack(stack);

  // Fall back through several places to populate `reason`. Order matters:
  // x-exception-message is the most curated; root cause message from the
  // stack is next; finally x-death reason for non-Spring publishers.
  const xDeath = h["x-death"];
  const xDeathReason =
    Array.isArray(xDeath) && xDeath.length > 0 && typeof xDeath[0] === "object"
      ? (xDeath[0] as { reason?: string }).reason ?? null
      : null;

  const reason =
    exMsg ||
    rootMessage ||
    xDeathReason ||
    (rootClass ? `unhandled ${shortClass(rootClass)}` : "unknown error");

  return {
    reason,
    rootClass,
    rootClassShort: rootClass ? shortClass(rootClass) : null,
    topFrames,
    originalExchange: headerAny(h, "x-original-exchange"),
    originalRoutingKey: headerAny(
      h,
      "x-original-routing-key", // spring-amqp kebab-case
      "x-original-routingKey" // spring-cloud-stream camel-case
    ),
    retryCount: parseRetryCount(h),
    traceParent: headerAny(h, "traceparent", "x-trace-id"),
  };
};

const parseRetryCount = (h: Record<string, unknown>): number | null => {
  const s = headerAny(h, "retry-count", "x-retry-count");
  if (s != null) {
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
  }
  // Fall back to x-death cumulative count.
  const d = h["x-death"];
  if (Array.isArray(d) && d.length > 0 && typeof d[0] === "object") {
    const c = (d[0] as { count?: number }).count;
    return typeof c === "number" ? c : null;
  }
  return null;
};

// ─── Fingerprint + group ────────────────────────────────────────────────────

const fingerprint = (e: ExtractedError): string => {
  // Two messages fingerprint the same if root class + normalized top frames
  // match. We deliberately do NOT include the human message, because the
  // same exception with a different runtime detail (e.g. different filename)
  // is the same root cause.
  const key = [e.rootClass ?? "<no-stack>", ...e.topFrames].join("\n");
  return createHash("sha1").update(key).digest("hex").slice(0, 12);
};

export interface ErrorGroupSample {
  messageId: string;
  routingKey: string;
  timestamp?: number;
  reasonDetail: string;
  payloadPreview: string;
}

export interface ErrorGroup {
  fingerprint: string;
  /** Pretty title, e.g. "MessageConversionException: Cannot convert from..." */
  title: string;
  exceptionClass: string | null;
  exceptionClassShort: string | null;
  reason: string;
  topFrames: string[];
  count: number;
  /** Up to 5 sample messages drawn from the peeked batch. */
  samples: ErrorGroupSample[];
  /** From the peeked batch only — earliest message timestamp seen. */
  firstSeenTs?: number;
  lastSeenTs?: number;
  retryCountMax: number | null;
  originalExchange: string | null;
  originalRoutingKey: string | null;
}

const stringifyPreview = (payload: unknown, maxLen = 240): string => {
  try {
    if (typeof payload === "string") return payload.slice(0, maxLen);
    return JSON.stringify(payload).slice(0, maxLen);
  } catch {
    return "(unserializable payload)";
  }
};

export interface GroupingResult {
  groups: ErrorGroup[];
  /** How many messages we actually peeked. */
  totalSampled: number;
  /** How many had at least an exception class identifiable. */
  fingerprinted: number;
  /** How many fell into the "no clear error metadata" bucket. */
  unmatched: number;
  /** Every peeked message's timestamp, used to draw an age histogram so the
   *  user can see "are these 12k failures from the last hour, or stale". */
  sampledTimestamps: number[];
}

export const groupMessages = (messages: PeekedMessage[]): GroupingResult => {
  const byFp = new Map<string, ErrorGroup>();
  let fingerprinted = 0;
  let unmatched = 0;
  const sampledTimestamps: number[] = [];

  for (const msg of messages) {
    const e = extractError(msg);
    const fp = fingerprint(e);

    if (msg.properties.timestamp) sampledTimestamps.push(msg.properties.timestamp);
    if (e.rootClass) fingerprinted++;
    else unmatched++;

    let group = byFp.get(fp);
    if (!group) {
      group = {
        fingerprint: fp,
        title: e.rootClassShort ? `${e.rootClassShort}: ${e.reason}` : e.reason,
        exceptionClass: e.rootClass,
        exceptionClassShort: e.rootClassShort,
        reason: e.reason,
        topFrames: e.topFrames,
        count: 0,
        samples: [],
        retryCountMax: null,
        originalExchange: e.originalExchange,
        originalRoutingKey: e.originalRoutingKey,
      };
      byFp.set(fp, group);
    }

    group.count++;
    if (group.samples.length < 5) {
      group.samples.push({
        messageId: msg.properties.messageId ?? `msg_${group.count}`,
        routingKey: msg.routingKey,
        timestamp: msg.properties.timestamp,
        reasonDetail: e.reason,
        payloadPreview: stringifyPreview(msg.payload),
      });
    }

    const ts = msg.properties.timestamp;
    if (ts) {
      group.firstSeenTs = group.firstSeenTs == null ? ts : Math.min(group.firstSeenTs, ts);
      group.lastSeenTs = group.lastSeenTs == null ? ts : Math.max(group.lastSeenTs, ts);
    }
    if (e.retryCount != null) {
      group.retryCountMax = group.retryCountMax == null
        ? e.retryCount
        : Math.max(group.retryCountMax, e.retryCount);
    }
  }

  // Largest groups first.
  const groups = [...byFp.values()].sort((a, b) => b.count - a.count);

  return {
    groups,
    totalSampled: messages.length,
    fingerprinted,
    unmatched,
    sampledTimestamps,
  };
};
