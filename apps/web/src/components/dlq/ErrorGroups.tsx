// "Error analysis" section that appears on the queue detail page when the
// queue is detected as a DLQ. Calls /error-groups, renders fingerprint
// buckets, expandable to show top stack frames + sample messages.
//
// The user clicks a sample → opens the message drawer (delegated up via
// onOpenMessage callback, identical pattern to the recent-messages table).

import { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Code2,
  Loader2,
  PlayCircle,
  RefreshCw,
} from "lucide-react";
import { brokerApi } from "@/lib/api/broker";
import { useErrorGroups } from "@/lib/hooks/useBrokerQueries";
import { fmtAge, fmtNum } from "@/lib/format";
import type { ErrorGroup, MessagePeek } from "@/lib/types";
import { AgeHistogramFromTimestamps } from "./AgeHistogram";

interface Props {
  vhost: string;
  name: string;
  /** Total ready+unacked count from the queue, used for "X of Y sampled" copy. */
  queueTotal: number;
  /** Click a sample to open the inspector drawer with the full message. */
  onOpenMessage: (m: MessagePeek) => void;
}

export const ErrorGroups = ({ vhost, name, queueTotal, onOpenMessage }: Props) => {
  const [count, setCount] = useState(50);
  const [autoRun, setAutoRun] = useState(false);
  const { data, isLoading, isFetching, error, refetch } = useErrorGroups(
    vhost,
    name,
    autoRun,
    count
  );

  // Initial state: explicit "Analyze" button so the user knowingly triggers a
  // peek (it has the side effect of incrementing redelivered counters).
  if (!autoRun) {
    return (
      <div className="card error-groups-card">
        <div className="card-head">
          <div className="card-title">
            <AlertTriangle size={14} style={{ color: "var(--warn)" }} /> Error analysis
            <span className="card-title-tag">group {fmtNum(queueTotal)} messages by root cause</span>
          </div>
        </div>
        <div className="card-body">
          <p style={{ margin: "0 0 12px", fontSize: 12, color: "var(--fg-2)", lineHeight: 1.55 }}>
            We'll peek up to{" "}
            <select
              className="form-input"
              style={{ width: 70, display: "inline-block", padding: "2px 6px", fontSize: 12 }}
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
            >
              <option value={20}>20</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
              <option value={200}>200</option>
            </select>{" "}
            messages from this DLQ, extract their exception class + stack frames, and group them
            by fingerprint. Messages stay in the queue (read-safe peek), but the broker's{" "}
            <code className="mono" style={{ background: "var(--bg-2)", padding: "1px 4px", borderRadius: 3 }}>
              redelivered
            </code>{" "}
            counter increments by the sample count as a side effect.
          </p>
          <button className="btn primary" onClick={() => setAutoRun(true)}>
            <PlayCircle size={13} /> Analyze {count} messages
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="card error-groups-card">
      <div className="card-head">
        <div className="card-title">
          <AlertTriangle size={14} style={{ color: "var(--warn)" }} /> Error analysis
          {data && (
            <span className="card-title-tag">
              {fmtNum(data.totalSampled)} sampled · {data.groups.length} group(s) · {data.fingerprinted}{" "}
              fingerprinted, {data.unmatched} unmatched
            </span>
          )}
        </div>
        <button
          className="btn sm"
          onClick={() => refetch()}
          disabled={isFetching}
          title="Re-peek and re-group"
        >
          {isFetching ? <Loader2 size={13} className="spin" /> : <RefreshCw size={13} />} Re-analyze
        </button>
      </div>

      <div className="card-body" style={{ padding: 0 }}>
        {error && (
          <div className="banner" style={{ margin: 14 }}>
            <div className="banner-text">Failed: {(error as Error).message}</div>
            <button className="btn sm" onClick={() => refetch()}>
              Retry
            </button>
          </div>
        )}

        {isLoading && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              color: "var(--fg-2)",
              padding: "30px 16px",
              justifyContent: "center",
              fontSize: 12,
              fontFamily: "var(--font-mono)",
            }}
          >
            <Loader2 size={14} className="spin" />
            Peeking {count} messages and computing fingerprints…
          </div>
        )}

        {data && data.groups.length === 0 && (
          <div className="empty">No messages in queue to analyze.</div>
        )}

        {data && data.groups.length > 0 && (
          <>
            {data.sampledTimestamps.length > 0 && (
              <div style={{ padding: 14, paddingBottom: 0 }}>
                <AgeHistogramFromTimestamps timestamps={data.sampledTimestamps} />
              </div>
            )}
            <ErrorGroupList
              groups={data.groups}
              totalSampled={data.totalSampled}
              queueVhost={vhost}
              queueName={name}
              onOpenMessage={onOpenMessage}
            />
          </>
        )}
      </div>
    </div>
  );
};

interface GroupListProps {
  groups: ErrorGroup[];
  totalSampled: number;
  queueVhost: string;
  queueName: string;
  onOpenMessage: (m: MessagePeek) => void;
}

const ErrorGroupList = ({
  groups,
  totalSampled,
  queueVhost,
  queueName,
  onOpenMessage,
}: GroupListProps) => {
  // Largest group expanded by default; rest collapsed.
  const [openFp, setOpenFp] = useState<string>(groups[0]?.fingerprint ?? "");
  const [loadingMessageId, setLoadingMessageId] = useState<string | null>(null);

  const openMessage = async (messageId: string) => {
    // The grouping result includes payload previews but not full payloads.
    // We re-peek a small batch and pick by messageId. If not found
    // (broker rotated past it), peek 5 fresh and just open the first.
    setLoadingMessageId(messageId);
    try {
      const sample = await brokerApi.peek(queueVhost, queueName, 20);
      const found = sample.find((m) => m.properties.messageId === messageId) ?? sample[0];
      if (found) onOpenMessage(found);
    } finally {
      setLoadingMessageId(null);
    }
  };

  return (
    <div className="error-group-list">
      {groups.map((g) => {
        const isOpen = openFp === g.fingerprint;
        const pct = totalSampled > 0 ? (g.count / totalSampled) * 100 : 0;
        return (
          <div key={g.fingerprint} className={`error-group ${isOpen ? "open" : ""}`}>
            <button
              type="button"
              className="error-group-head"
              onClick={() => setOpenFp(isOpen ? "" : g.fingerprint)}
            >
              <span className="error-group-chevron">
                {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              </span>
              <div className="error-group-count">
                <span className="error-group-count-num">{g.count}</span>
                <span className="error-group-count-pct">{pct.toFixed(0)}%</span>
              </div>
              <div className="error-group-title-wrap">
                <div className="error-group-title">
                  {g.exceptionClassShort && (
                    <span className="error-group-class">{g.exceptionClassShort}</span>
                  )}
                  <span className="error-group-reason">{g.reason}</span>
                </div>
                {g.exceptionClass && g.exceptionClass !== g.exceptionClassShort && (
                  <div className="error-group-fqcn">{g.exceptionClass}</div>
                )}
              </div>
              {g.originalRoutingKey && (
                <span className="error-group-orig" title="original routing key">
                  <ArrowRight size={10} /> {g.originalRoutingKey}
                </span>
              )}
            </button>

            {isOpen && (
              <div className="error-group-body">
                {g.topFrames.length > 0 && (
                  <>
                    <div className="error-group-section-label">
                      <Code2 size={11} /> Top frames (line numbers and identity hashes normalized)
                    </div>
                    <pre className="error-group-stack">{g.topFrames.join("\n")}</pre>
                  </>
                )}

                {g.samples.length > 0 && (
                  <>
                    <div className="error-group-section-label">
                      Sample messages ({g.samples.length})
                    </div>
                    <div className="error-group-samples">
                      {g.samples.map((s) => (
                        <button
                          key={s.messageId}
                          className="error-group-sample"
                          onClick={() => openMessage(s.messageId)}
                          disabled={loadingMessageId === s.messageId}
                        >
                          <div className="error-group-sample-meta">
                            <span className="mono" style={{ color: "var(--fg-2)", fontSize: 10 }}>
                              {s.messageId}
                            </span>
                            {s.timestamp && (
                              <span style={{ color: "var(--fg-3)", fontSize: 10 }}>
                                {fmtAge(s.timestamp)}
                              </span>
                            )}
                          </div>
                          <div className="error-group-sample-preview mono">{s.payloadPreview}</div>
                        </button>
                      ))}
                    </div>
                  </>
                )}

                {g.retryCountMax != null && (
                  <div className="error-group-meta">
                    Max retry count: <b>{g.retryCountMax}</b>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
