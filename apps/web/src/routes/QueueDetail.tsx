import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowRight, Eye, Pause, PlayCircle, RefreshCw, Trash2 } from "lucide-react";
import { HealthDot } from "@/components/atoms/HealthDot";
import { KPI } from "@/components/atoms/KPI";
import { Pill } from "@/components/atoms/Pill";
import { Topology } from "@/components/topology/Topology";
import { ErrorGroups } from "@/components/dlq/ErrorGroups";
import { ReplayModal } from "@/components/dlq/ReplayModal";
import { useBindings, usePeek, useQueueDetail } from "@/lib/hooks/useBrokerQueries";
import { useActiveCluster } from "@/lib/hooks/useClusters";
import { isDlq } from "@/lib/dlq";
import { fmtAge, fmtDur, fmtNum, fmtRate } from "@/lib/format";
import { detectSmartColumns } from "@/lib/payloadColumns";
import type { MessagePeek } from "@/lib/types";
import { useMemo } from "react";

interface Props {
  onOpenMessage: (m: MessagePeek) => void;
}

const pillKindFor = (type: string): "info" | "ai" | "default" =>
  type === "quorum" ? "info" : type === "stream" ? "ai" : "default";

export const QueueDetailPage = ({ onOpenMessage }: Props) => {
  const { vhost: vhostParam, name } = useParams<{ vhost: string; name: string }>();
  const navigate = useNavigate();
  const vhost = vhostParam ? decodeURIComponent(vhostParam) : undefined;
  const { data: queue, isLoading, error } = useQueueDetail(vhost, name);
  const { data: peek } = usePeek(vhost, name, 5);
  const { data: bindings } = useBindings(vhost, name);
  const [confirming, setConfirming] = useState<"purge" | "delete" | null>(null);
  const [replayOpen, setReplayOpen] = useState(false);
  const active = useActiveCluster();
  const allowMutations = active?.allowMutations === true;
  // Auto-pick the most-frequent scalar fields from the peeked sample so
  // engineers can scan for "the one stuck order" without opening each msg.
  const smartColumns = useMemo(() => detectSmartColumns(peek ?? [], 3), [peek]);

  if (isLoading || !queue) {
    return (
      <>
        <div className="shim" style={{ height: 32, marginBottom: 16 }} />
        <div className="queue-detail-grid">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="shim" style={{ height: 90 }} />
          ))}
        </div>
        {error && (
          <div className="banner">
            <div className="banner-text">Failed to load queue: {(error as Error).message}</div>
          </div>
        )}
      </>
    );
  }

  return (
    <>
      <div className="tools">
        <button className="btn sm" onClick={() => navigate("/queues")}>
          <ArrowRight size={11} style={{ transform: "rotate(180deg)" }} /> All queues
        </button>
        <span style={{ color: "var(--fg-3)", fontFamily: "var(--font-mono)", fontSize: 11 }}>
          queue ›
        </span>
        <span
          style={{
            fontFamily: "var(--font-mono)",
            fontSize: 13,
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <HealthDot health={queue.health} />
          {queue.name}
        </span>
        <Pill kind={pillKindFor(queue.type)}>{queue.type}</Pill>
        {queue.policy && <Pill>{queue.policy}</Pill>}
        <div style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
          <button className="btn sm" onClick={() => window.location.reload()}>
            <RefreshCw size={13} /> Refresh
          </button>
          {isDlq(queue) && queue.total > 0 && (
            <button className="btn sm" onClick={() => setReplayOpen(true)}>
              <PlayCircle size={13} /> Replay
              {!allowMutations && (
                <span className="pill info" style={{ marginLeft: 4, fontSize: 9 }}>
                  preview
                </span>
              )}
            </button>
          )}
          {allowMutations && (
            <>
              <button className="btn sm">
                <Pause size={13} /> Pause
              </button>
              <button
                className="btn sm danger"
                onClick={() => setConfirming(confirming === "purge" ? null : "purge")}
              >
                <Trash2 size={13} /> Purge
              </button>
            </>
          )}
        </div>
      </div>

      {replayOpen && (
        <ReplayModal
          vhost={queue.vhost}
          queueName={queue.name}
          maxAvailable={queue.total}
          allowMutations={allowMutations}
          onClose={() => setReplayOpen(false)}
        />
      )}

      {allowMutations && confirming && (
        <div className="banner warn">
          <div className="banner-text">
            {confirming === "purge"
              ? `Purging will discard ${fmtNum(queue.ready)} ready messages from `
              : "This will permanently delete "}
            <code style={{ fontFamily: "var(--font-mono)" }}>{queue.name}</code>. This cannot be undone.
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <button className="btn sm" onClick={() => setConfirming(null)}>
              Cancel
            </button>
            <button className="btn sm danger">Confirm</button>
          </div>
        </div>
      )}

      <div className="queue-detail-grid">
        <KPI
          label="Ready"
          value={fmtNum(queue.ready)}
          delta={`in ${fmtRate(queue.messageRate.in)}`}
          deltaKind={queue.messageRate.in > queue.messageRate.out ? "up" : "flat"}
          spark={queue.sparkIn}
          sparkColor="var(--accent)"
        />
        <KPI
          label="Unacked"
          value={fmtNum(queue.unacked)}
          delta={`out ${fmtRate(queue.messageRate.out)}`}
          deltaKind={queue.messageRate.out >= queue.messageRate.in ? "up" : "down"}
          spark={queue.sparkOut}
          sparkColor="var(--ok)"
        />
        <KPI
          label="Consumers"
          value={queue.consumers}
          suffix={queue.consumers === 0 ? " — none" : undefined}
          delta={`${queue.memory} mem`}
          deltaKind={queue.consumers === 0 ? "down" : "flat"}
        />
      </div>

      {isDlq(queue) && queue.total > 0 && (
        <>
          <div className="section-title">
            Error analysis
            <span style={{ marginLeft: "auto", fontSize: 11, color: "var(--fg-3)" }}>
              auto-grouped by root cause
            </span>
          </div>
          <ErrorGroups
            vhost={queue.vhost}
            name={queue.name}
            queueTotal={queue.total}
            onOpenMessage={onOpenMessage}
          />
        </>
      )}

      <div className="section-title">
        Recent messages{" "}
        <span style={{ marginLeft: "auto", fontSize: 11, color: "var(--fg-3)" }}>
          peek without consuming
        </span>
      </div>
      <div className="card" style={{ overflow: "hidden" }}>
        <table className="tbl">
          <thead>
            <tr>
              <th style={{ width: 30 }}></th>
              <th>routing key</th>
              {smartColumns.map((c) => (
                <th key={c.key} title={`Auto-detected from payload (${c.values.size} of ${peek?.length ?? 0} messages)`}>
                  {c.key}
                  <span style={{ color: "var(--fg-3)", marginLeft: 4, fontSize: 8, fontWeight: 400 }}>
                    auto
                  </span>
                </th>
              ))}
              <th>type</th>
              <th>age</th>
              <th style={{ textAlign: "right" }}>size</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {!peek?.length && (
              <tr>
                <td colSpan={6 + smartColumns.length} style={{ color: "var(--fg-3)", textAlign: "center", padding: 18 }}>
                  No messages to peek.
                </td>
              </tr>
            )}
            {peek?.map((m, i) => (
              <tr key={i} onClick={() => onOpenMessage(m)}>
                <td>
                  {m.redelivered ? (
                    <span title="redelivered" style={{ color: "var(--warn)" }}>
                      <RefreshCw size={12} />
                    </span>
                  ) : null}
                </td>
                <td className="tbl-mono">{m.routingKey}</td>
                {smartColumns.map((c) => (
                  <td key={c.key} className="tbl-mono" style={{ color: "var(--fg-1)" }}>
                    {c.values.get(i) ?? <span className="muted">—</span>}
                  </td>
                ))}
                <td>{m.properties.type ? <Pill>{m.properties.type}</Pill> : <span className="muted">—</span>}</td>
                <td className="tbl-mono" style={{ color: "var(--fg-2)" }}>
                  {fmtAge(m.properties.timestamp)}
                </td>
                <td className="tbl-num">{fmtNum(m.payloadBytes)}B</td>
                <td className="tbl-num">
                  <span className="btn sm">
                    <Eye size={13} /> Inspect
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="section-title">Bindings &amp; topology</div>
      <div className="topology">
        <Topology queue={queue} bindings={bindings} />
      </div>

      <div className="section-title">Configuration</div>
      <div className="card">
        <dl className="kv-grid" style={{ padding: 16, margin: 0 }}>
          <dt>durable</dt>
          <dd>{String(queue.durable)}</dd>
          <dt>auto-delete</dt>
          <dd>{String(queue.autoDelete)}</dd>
          <dt>exclusive</dt>
          <dd>{String(queue.exclusive)}</dd>
          <dt>x-message-ttl</dt>
          <dd>{queue.ttl ? fmtDur(queue.ttl) : "—"}</dd>
          <dt>x-dead-letter-exchange</dt>
          <dd>{queue.dlx ?? <span className="muted">— not set</span>}</dd>
          <dt>policy</dt>
          <dd>{queue.policy ?? "—"}</dd>
          <dt>vhost</dt>
          <dd>{queue.vhost}</dd>
          <dt>node</dt>
          <dd>{queue.node ?? "—"}</dd>
        </dl>
      </div>
    </>
  );
};
