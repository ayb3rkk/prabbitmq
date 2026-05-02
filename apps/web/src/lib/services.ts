// Group 1k+ queues into ~30 logical "services" by name prefix. Pure name
// heuristic — no broker support needed.
//
// Convention: split queue name on '.' or '-', take the first segment.
//
//   orders.created             → service "orders"
//   orders.created.dlq         → service "orders"
//   payments.process.retry     → service "payments"
//   billing-invoices           → service "billing"
//   audit                      → service "audit"
//   amq.gen-Foo123             → service "_system" (always last)
//
// If a single-segment queue exists, it forms its own service of one.

import type { Queue } from "@/lib/types";
import { isDlq } from "./dlq";

/** Special bucket for amq.* queues, generated reply-tos, etc. */
const SYSTEM_SERVICE = "_system";
const SYSTEM_PATTERNS: RegExp[] = [/^amq\./i, /^reply-to-/i, /^[0-9a-f-]{20,}$/i];

const isSystemQueue = (name: string): boolean =>
  SYSTEM_PATTERNS.some((re) => re.test(name));

const inferService = (name: string): string => {
  if (isSystemQueue(name)) return SYSTEM_SERVICE;
  // Split on first . or - whichever comes first; that's the service name.
  const idx = name.search(/[.\-]/);
  if (idx <= 0) return name;
  return name.slice(0, idx);
};

export interface ServiceGroup {
  name: string;
  isSystem: boolean;
  queues: Queue[];
  totals: {
    queueCount: number;
    dlqCount: number;
    ready: number;
    unacked: number;
    consumers: number;
    inRate: number;
    outRate: number;
  };
  /** Worst health across queues. critical > warn > ok. */
  health: "ok" | "warn" | "critical";
  /** Active issues for the service: zero-consumer queues, growing DLQs etc. */
  issues: string[];
}

const worseHealth = (
  a: "ok" | "warn" | "critical",
  b: "ok" | "warn" | "critical"
): "ok" | "warn" | "critical" => {
  if (a === "critical" || b === "critical") return "critical";
  if (a === "warn" || b === "warn") return "warn";
  return "ok";
};

export const groupQueuesByService = (queues: Queue[]): ServiceGroup[] => {
  const map = new Map<string, ServiceGroup>();

  for (const q of queues) {
    const svcName = inferService(q.name);
    let svc = map.get(svcName);
    if (!svc) {
      svc = {
        name: svcName,
        isSystem: svcName === SYSTEM_SERVICE,
        queues: [],
        totals: {
          queueCount: 0,
          dlqCount: 0,
          ready: 0,
          unacked: 0,
          consumers: 0,
          inRate: 0,
          outRate: 0,
        },
        health: "ok",
        issues: [],
      };
      map.set(svcName, svc);
    }
    svc.queues.push(q);
    svc.totals.queueCount++;
    if (isDlq(q)) svc.totals.dlqCount++;
    svc.totals.ready += q.ready;
    svc.totals.unacked += q.unacked;
    svc.totals.consumers += q.consumers;
    svc.totals.inRate += q.messageRate.in;
    svc.totals.outRate += q.messageRate.out;
    svc.health = worseHealth(svc.health, q.health);
  }

  // Compute per-service issues.
  for (const svc of map.values()) {
    const stuckQueues = svc.queues.filter(
      (q) => !isDlq(q) && q.consumers === 0 && q.ready > 100
    );
    if (stuckQueues.length > 0) {
      svc.issues.push(
        `${stuckQueues.length} queue(s) with no consumers and >100 backlog`
      );
    }
    const growingDlqs = svc.queues.filter(
      (q) => isDlq(q) && q.messageRate.in > 0
    );
    if (growingDlqs.length > 0) {
      svc.issues.push(`${growingDlqs.length} DLQ(s) actively receiving rejections`);
    }
    const slow = svc.queues.filter(
      (q) => !isDlq(q) && q.unacked > q.ready * 0.5 && q.unacked > 50
    );
    if (slow.length > 0) {
      svc.issues.push(`${slow.length} queue(s) with high unack ratio`);
    }
  }

  // Sort: unhealthy first, then by inRate desc; system bucket always last.
  const healthRank = { critical: 0, warn: 1, ok: 2 } as const;
  return [...map.values()].sort((a, b) => {
    if (a.isSystem && !b.isSystem) return 1;
    if (b.isSystem && !a.isSystem) return -1;
    if (a.health !== b.health) return healthRank[a.health] - healthRank[b.health];
    return b.totals.inRate - a.totals.inRate;
  });
};

/** True if a queue belongs to the given service (used for URL filtering). */
export const queueBelongsToService = (queueName: string, service: string): boolean =>
  inferService(queueName) === service;
