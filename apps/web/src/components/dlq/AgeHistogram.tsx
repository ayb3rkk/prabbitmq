// "How stale is this DLQ?" — bucketize peeked-message ages into 6 ranges
// and render a tiny inline bar chart. Helps decide urgency: are these
// failures from the last 5 minutes (active incident), or a 3-day pile-up?

import { useMemo } from "react";
import { fmtNum } from "@/lib/format";
import type { MessagePeek } from "@/lib/types";

interface Props {
  messages: MessagePeek[] | undefined;
}

interface TimestampsProps {
  timestamps: number[] | undefined;
}

interface Bucket {
  label: string;
  maxMs: number;
  count: number;
}

const newBuckets = (): Bucket[] => [
  { label: "< 1m", maxMs: 60_000, count: 0 },
  { label: "< 10m", maxMs: 600_000, count: 0 },
  { label: "< 1h", maxMs: 3_600_000, count: 0 },
  { label: "< 6h", maxMs: 21_600_000, count: 0 },
  { label: "< 24h", maxMs: 86_400_000, count: 0 },
  { label: "≥ 24h", maxMs: Infinity, count: 0 },
];

const bucketize = (timestamps: number[]): Bucket[] => {
  const out = newBuckets();
  const now = Date.now();
  for (const ts of timestamps) {
    if (!ts) continue;
    const age = now - ts;
    for (const b of out) {
      if (age < b.maxMs) {
        b.count++;
        break;
      }
    }
  }
  return out;
};

export const AgeHistogramFromTimestamps = ({ timestamps }: TimestampsProps) => {
  const buckets = useMemo(() => bucketize(timestamps ?? []), [timestamps]);
  return <Render buckets={buckets} />;
};

export const AgeHistogram = ({ messages }: Props) => {
  const buckets = useMemo(
    () => bucketize((messages ?? []).map((m) => m.properties.timestamp ?? 0)),
    [messages]
  );
  return <Render buckets={buckets} />;
};

const Render = ({ buckets }: { buckets: Bucket[] }) => {

  const total = buckets.reduce((a, b) => a + b.count, 0);
  if (total === 0) return null;
  const max = Math.max(...buckets.map((b) => b.count), 1);

  return (
    <div className="age-histogram">
      <div className="age-histogram-label">message age (peeked sample, n={total})</div>
      <div className="age-histogram-row">
        {buckets.map((b) => (
          <div key={b.label} className="age-histogram-bucket">
            <div className="age-histogram-bar-wrap">
              <div
                className="age-histogram-bar"
                style={{
                  height: `${b.count > 0 ? Math.max(8, (b.count / max) * 40) : 0}px`,
                  background:
                    b.maxMs <= 600_000
                      ? "var(--ok)"
                      : b.maxMs <= 3_600_000
                      ? "var(--accent)"
                      : "var(--warn)",
                }}
                title={`${b.label}: ${b.count} message(s)`}
              />
            </div>
            <div className="age-histogram-count">{fmtNum(b.count)}</div>
            <div className="age-histogram-tick">{b.label}</div>
          </div>
        ))}
      </div>
    </div>
  );
};
