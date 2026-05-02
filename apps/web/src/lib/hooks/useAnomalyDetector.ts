// Diffs each polling tick against the previous one and classifies anomalies.
// Designed for medium-to-large clusters where the user can't possibly notice
// 1-of-1000 queues silently spiking.
//
// Three classes of anomaly we surface:
//   - rate_spike      : in-rate jumped >50% AND >10/s absolute
//   - backlog_jump    : ready grew by >1000 in one tick
//   - consumers_dropped : consumers went from N>0 to 0 (and ready > 100)
//
// Each anomaly is fired once per (queue, kind) until the queue returns to a
// non-anomalous state — preventing repeat toasts every 5 seconds while a
// problem persists.

import { useEffect, useRef } from "react";
import type { Queue } from "@/lib/types";

export interface Anomaly {
  id: string; // stable per (queue, kind) so we can dedupe / dismiss
  kind: "rate_spike" | "backlog_jump" | "consumers_dropped";
  vhost: string;
  queueName: string;
  level: "warn" | "crit";
  title: string;
  detail: string;
  detectedAt: number;
}

interface PrevSnapshot {
  ready: number;
  consumers: number;
  inRate: number;
}

const SPIKE_RATIO = 1.5; // 50% jump
const SPIKE_ABS_FLOOR = 10; // ignore tiny absolute moves
const BACKLOG_JUMP = 1_000;
const CONSUMER_COLLAPSE_READY_FLOOR = 100;

const queueKey = (q: Queue) => `${q.vhost}/${q.name}`;

export const useAnomalyDetector = (
  queues: Queue[] | undefined,
  enabled: boolean,
  onAnomaly: (a: Anomaly) => void
): void => {
  const prevRef = useRef<Map<string, PrevSnapshot> | null>(null);
  // Per (queue, kind) suppression — clear when queue returns to healthy.
  const firedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!enabled || !queues) return;
    const prev = prevRef.current;

    // First tick: just record baseline. No anomalies on first sight.
    if (!prev) {
      const snap = new Map<string, PrevSnapshot>();
      for (const q of queues) {
        snap.set(queueKey(q), {
          ready: q.ready,
          consumers: q.consumers,
          inRate: q.messageRate.in,
        });
      }
      prevRef.current = snap;
      return;
    }

    const next = new Map<string, PrevSnapshot>();
    const fired = firedRef.current;

    for (const q of queues) {
      const k = queueKey(q);
      const p = prev.get(k);
      next.set(k, {
        ready: q.ready,
        consumers: q.consumers,
        inRate: q.messageRate.in,
      });
      if (!p) continue; // newly seen queue; baseline only

      // ─── rate spike ───
      const spikeKey = `${k}:spike`;
      const ratio = p.inRate > 0 ? q.messageRate.in / p.inRate : Infinity;
      const isSpiking =
        q.messageRate.in > SPIKE_ABS_FLOOR && ratio > SPIKE_RATIO && p.inRate > 0;
      if (isSpiking && !fired.has(spikeKey)) {
        fired.add(spikeKey);
        onAnomaly({
          id: spikeKey,
          kind: "rate_spike",
          vhost: q.vhost,
          queueName: q.name,
          level: "warn",
          title: `${q.name} rate spiked`,
          detail: `${p.inRate.toFixed(0)}/s → ${q.messageRate.in.toFixed(0)}/s (+${Math.round(
            (ratio - 1) * 100
          )}%)`,
          detectedAt: Date.now(),
        });
      } else if (!isSpiking && fired.has(spikeKey)) {
        fired.delete(spikeKey);
      }

      // ─── backlog jump ───
      const backlogKey = `${k}:backlog`;
      const backlogDelta = q.ready - p.ready;
      const isBacklogJumping = backlogDelta > BACKLOG_JUMP;
      if (isBacklogJumping && !fired.has(backlogKey)) {
        fired.add(backlogKey);
        onAnomaly({
          id: backlogKey,
          kind: "backlog_jump",
          vhost: q.vhost,
          queueName: q.name,
          level: "warn",
          title: `${q.name} backlog jumped`,
          detail: `+${backlogDelta.toLocaleString()} ready in one tick (now ${q.ready.toLocaleString()})`,
          detectedAt: Date.now(),
        });
      } else if (!isBacklogJumping && fired.has(backlogKey)) {
        fired.delete(backlogKey);
      }

      // ─── consumer collapse ───
      const consKey = `${k}:cons`;
      const isConsumerCollapse =
        p.consumers > 0 &&
        q.consumers === 0 &&
        q.ready > CONSUMER_COLLAPSE_READY_FLOOR;
      if (isConsumerCollapse && !fired.has(consKey)) {
        fired.add(consKey);
        onAnomaly({
          id: consKey,
          kind: "consumers_dropped",
          vhost: q.vhost,
          queueName: q.name,
          level: "crit",
          title: `${q.name} lost all consumers`,
          detail: `${p.consumers} → 0 with ${q.ready.toLocaleString()} messages ready`,
          detectedAt: Date.now(),
        });
      } else if (!isConsumerCollapse && fired.has(consKey) && q.consumers > 0) {
        fired.delete(consKey);
      }
    }

    prevRef.current = next;
  }, [queues, enabled, onAnomaly]);
};
