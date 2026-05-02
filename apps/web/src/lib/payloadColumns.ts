// Auto-detect "interesting" top-level scalar fields from a peeked message
// sample, so the recent-messages table can show inline columns like orderId
// / customerId / status instead of forcing a click into the JSON viewer.
//
// Heuristic:
//   1. Walk every message's top-level payload.
//   2. Keep only scalar values (string / number / boolean) of reasonable
//      length, with non-metadata keys.
//   3. A column is a "candidate" if it appears in ≥50% of the sample.
//   4. Score by frequency, with a 2x boost for ID-shaped keys (id, orderId,
//      customerId, userId, status, type, etc.). Pick the top N.
//
// This is purely a presentation aid — the real payload is always one click
// away in the inspector drawer.

import type { MessagePeek } from "@/lib/types";

const ID_KEYS = new Set([
  "id",
  "orderid",
  "customerid",
  "userid",
  "accountid",
  "transactionid",
  "tenantid",
  "merchantid",
  "patientid",
  "loanid",
  "applicationid",
  "paymentid",
  "status",
  "type",
  "kind",
  "state",
  "currency",
  "country",
]);

const isUninterestingKey = (k: string): boolean =>
  k.startsWith("__") || k.startsWith("x-") || k.startsWith("_");

const scalarOrNull = (v: unknown): string | null => {
  if (v == null) return null;
  const t = typeof v;
  if (t === "string") {
    const s = v as string;
    if (s.length > 60) return null;
    return s;
  }
  if (t === "number" || t === "boolean") return String(v);
  return null;
};

export interface SmartColumn {
  key: string;
  /** index-in-sample → display string. Missing index = no value for that msg. */
  values: Map<number, string>;
}

export const detectSmartColumns = (
  messages: MessagePeek[],
  maxCols = 3
): SmartColumn[] => {
  if (messages.length === 0) return [];

  // Per-key occurrence counts.
  const counts = new Map<string, number>();
  // Per-(messageIndex, key) extracted display values.
  const valuesPerMessage: Array<Map<string, string>> = [];

  for (const m of messages) {
    const perMsg = new Map<string, string>();
    if (m.payload && typeof m.payload === "object" && !Array.isArray(m.payload)) {
      for (const [k, v] of Object.entries(m.payload as Record<string, unknown>)) {
        if (isUninterestingKey(k)) continue;
        const display = scalarOrNull(v);
        if (display == null) continue;
        perMsg.set(k, display);
        counts.set(k, (counts.get(k) ?? 0) + 1);
      }
    }
    valuesPerMessage.push(perMsg);
  }

  const threshold = Math.max(1, Math.ceil(messages.length * 0.5));
  // Score = occurrence count * (ID-key boost).
  const scored: Array<{ key: string; score: number }> = [];
  for (const [k, count] of counts.entries()) {
    if (count < threshold) continue;
    const boost = ID_KEYS.has(k.toLowerCase()) ? 2 : 1;
    scored.push({ key: k, score: count * boost });
  }
  scored.sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));

  const cols: SmartColumn[] = [];
  for (const { key } of scored.slice(0, maxCols)) {
    const values = new Map<number, string>();
    valuesPerMessage.forEach((perMsg, i) => {
      const v = perMsg.get(key);
      if (v != null) values.set(i, v);
    });
    cols.push({ key, values });
  }
  return cols;
};
