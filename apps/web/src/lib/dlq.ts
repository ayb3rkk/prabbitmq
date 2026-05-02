// DLQ detection. Heuristic-only — RabbitMQ has no formal "this is a DLQ"
// flag, so we use naming convention. Catches the patterns we've seen on
// real Spring AMQP / Spring Cloud Stream brokers:
//
//   foo.dlq            (Spring Cloud Stream default)
//   foo.deadletter     (Spring Cloud Stream "useNativeEncoding=false" variant)
//   foo.dead-letter    (older Spring AMQP)
//   dlq.foo            (some teams put the prefix at the front)
//   foo.errors         (custom convention)
//
// If a queue we'd otherwise miss is in fact a DLQ, the user can still open
// the error-groups view manually from the URL — this is just for sidebar /
// page-routing convenience.

import type { Queue } from "@/lib/types";

const DLQ_PATTERNS: RegExp[] = [
  /\.dlq$/i,
  /\.dlx$/i,
  /\.deadletter$/i,
  /\.dead-letter$/i,
  /^dlq\./i,
  /^dead-letter\./i,
  /\.errors$/i,
];

export const isDlqName = (name: string): boolean =>
  DLQ_PATTERNS.some((re) => re.test(name));

export const isDlq = (q: Queue): boolean => isDlqName(q.name);

/** Best-effort guess at the "main" queue name from a DLQ name, e.g.
 *  `orders.created.dlq` → `orders.created`. Used to deeplink from a DLQ
 *  detail back to its source consumer. */
export const inferMainQueueName = (dlqName: string): string | null => {
  for (const re of [/\.dlq$/i, /\.deadletter$/i, /\.dead-letter$/i, /\.errors$/i]) {
    if (re.test(dlqName)) return dlqName.replace(re, "");
  }
  if (/^dlq\./i.test(dlqName)) return dlqName.replace(/^dlq\./i, "");
  if (/^dead-letter\./i.test(dlqName)) return dlqName.replace(/^dead-letter\./i, "");
  return null;
};
