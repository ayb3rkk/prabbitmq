// Extract a distributed-trace ID from message headers, supporting the most
// common conventions in the wild. Returns the first hit; we don't try to
// reconcile multiple. The user's cluster has a `traceUrlTemplate` like
// `https://app.datadoghq.com/apm/trace/{trace}` — substitute and you get a
// click-through URL straight to your tracing tool.

export interface ExtractedTrace {
  /** The header field where we found it. */
  source: string;
  /** The trace ID (hex, may be 16 or 32 chars). */
  traceId: string;
  /** Raw header value (when meaningfully different from traceId). */
  raw: string;
}

const headerString = (h: Record<string, unknown>, key: string): string | null => {
  const v = h[key];
  if (typeof v === "string") return v;
  if (typeof v === "number") return String(v);
  return null;
};

// Case-insensitive header lookup since AMQP / Spring brokers don't agree.
const findHeader = (h: Record<string, unknown>, ...keys: string[]): { key: string; value: string } | null => {
  const lower = new Map(Object.keys(h).map((k) => [k.toLowerCase(), k]));
  for (const k of keys) {
    const real = lower.get(k.toLowerCase());
    if (!real) continue;
    const v = headerString(h, real);
    if (v != null) return { key: real, value: v };
  }
  return null;
};

export const extractTrace = (headers: Record<string, unknown>): ExtractedTrace | null => {
  // W3C Trace Context: `00-<32-hex-trace-id>-<16-hex-span-id>-<flags>`
  const tp = findHeader(headers, "traceparent");
  if (tp) {
    const m = tp.value.match(/^[0-9a-f]{2}-([0-9a-f]{32})-/i);
    if (m) return { source: tp.key, traceId: m[1]!, raw: tp.value };
  }

  // Datadog: separate `x-datadog-trace-id` (decimal) — we just pass through
  // because Datadog's URL accepts the decimal form.
  const dd = findHeader(headers, "x-datadog-trace-id");
  if (dd) return { source: dd.key, traceId: dd.value, raw: dd.value };

  // Zipkin / B3: 16- or 32-char hex.
  const b3 = findHeader(headers, "x-b3-traceid", "b3");
  if (b3) {
    const id = b3.value.includes("-") ? b3.value.split("-")[0]! : b3.value;
    if (/^[0-9a-f]{16,32}$/i.test(id)) return { source: b3.key, traceId: id, raw: b3.value };
  }

  // AWS X-Ray: `Root=1-<8-hex>-<24-hex>;Parent=...`
  const xr = findHeader(headers, "x-amzn-trace-id");
  if (xr) {
    const m = xr.value.match(/Root=([^;]+)/);
    if (m) return { source: xr.key, traceId: m[1]!, raw: xr.value };
  }

  // Generic fallbacks used by some custom logging stacks.
  const generic = findHeader(headers, "x-trace-id", "trace-id", "x-request-id");
  if (generic) return { source: generic.key, traceId: generic.value, raw: generic.value };

  return null;
};

export const buildTraceUrl = (template: string | undefined, traceId: string): string | null => {
  if (!template) return null;
  if (!template.includes("{trace}")) return null;
  return template.replace("{trace}", encodeURIComponent(traceId));
};

// ─── Spring AMQP __TypeId__ handling ────────────────────────────────────────
// Spring's MessageConverter writes a Java FQCN here so the consumer can
// reconstruct the right type. They're verbose; we render the short class
// name and stash the full path in a tooltip.

export const isJavaFqcn = (s: string): boolean =>
  /^[a-z][\w.]*\.[A-Z][\w$]*$/.test(s);

export const shortenFqcn = (s: string): string => {
  const parts = s.split(".");
  return parts[parts.length - 1] ?? s;
};

// Spring's "I'm a Java thing" header markers. Any header value that's a
// Java FQCN gets pretty-printed; these names trigger it even if the value
// isn't strictly a class (some apps put generic tags here).
export const SPRING_TYPE_HEADER_NAMES = new Set([
  "__typeid__",
  "__contenttypeid__",
  "__keytypeid__",
]);
