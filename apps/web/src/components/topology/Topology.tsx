import { Cable, Cpu, Inbox, Shuffle, Trash2 } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { HealthDot } from "@/components/atoms/HealthDot";
import { fmtNum, fmtRate } from "@/lib/format";
import type { Binding, Queue } from "@/lib/types";

interface Props {
  queue: Queue;
  bindings?: Binding[];
}

interface NodeProps {
  Icon: LucideIcon;
  title: string;
  sub: string;
  highlight?: boolean;
  active?: boolean;
  dim?: boolean;
  health?: "ok" | "warn" | "critical";
}

const TopoNode = ({ Icon, title, sub, highlight, active, dim, health }: NodeProps) => (
  <div
    style={{
      border: `1px solid ${highlight ? "var(--accent-line)" : active ? "var(--ok)" : "var(--line)"}`,
      background: highlight ? "var(--accent-soft)" : active ? "var(--ok-soft)" : "var(--bg)",
      borderRadius: 6,
      padding: "10px 12px",
      minWidth: 110,
      textAlign: "center",
      opacity: dim ? 0.55 : 1,
    }}
  >
    <div
      style={{
        color: highlight ? "var(--accent)" : active ? "var(--ok)" : "var(--fg-2)",
        marginBottom: 4,
        display: "grid",
        placeItems: "center",
      }}
    >
      <Icon size={16} />
    </div>
    <div
      style={{
        fontWeight: 500,
        color: "var(--fg)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 5,
      }}
    >
      {health && <HealthDot health={health} />}
      {title}
    </div>
    <div style={{ color: "var(--fg-3)", fontSize: 10, marginTop: 2 }}>{sub}</div>
  </div>
);

const Arrow = ({ label, dim }: { label: string; dim?: boolean }) => (
  <div
    style={{
      flex: "0 0 auto",
      textAlign: "center",
      color: "var(--fg-3)",
      fontSize: 10,
      opacity: dim ? 0.5 : 1,
    }}
  >
    <div>{label}</div>
    <div
      style={{
        height: 1,
        background: "var(--line)",
        width: 60,
        margin: "4px auto",
        position: "relative",
      }}
    >
      <span
        style={{
          position: "absolute",
          right: -2,
          top: -3,
          color: "var(--fg-3)",
        }}
      >
        ›
      </span>
    </div>
  </div>
);

export const Topology = ({ queue, bindings }: Props) => {
  // Pick the most-connected source exchange when bindings are available;
  // fall back to a heuristic so the UI still renders in MOCK_MODE without /bindings.
  const exchangeName =
    bindings?.[0]?.source ||
    (queue.name.startsWith("orders")
      ? "orders.events"
      : queue.name.startsWith("payments")
      ? "payments.events"
      : queue.name.startsWith("notifications")
      ? "notifications.fanout"
      : queue.name.startsWith("analytics")
      ? "amq.topic"
      : "amq.direct");

  const routingKey =
    bindings?.[0]?.routing_key || `#.${queue.name.split(".").pop() ?? ""}`;

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 24,
        fontFamily: "var(--font-mono)",
        fontSize: 12,
      }}
    >
      <TopoNode Icon={Cable} title="publishers" sub={`${queue.consumers + 2} producers`} />
      <Arrow label={`↓ ${fmtRate(queue.messageRate.in)}`} />
      <TopoNode Icon={Shuffle} title={exchangeName} sub="topic" highlight />
      <Arrow label={routingKey} />
      <TopoNode Icon={Inbox} title={queue.name} sub={`${fmtNum(queue.total)} msgs`} active />
      <Arrow label={`↑ ${fmtRate(queue.messageRate.out)}`} />
      <TopoNode
        Icon={Cpu}
        title="consumers"
        sub={`${queue.consumers} attached`}
        health={queue.consumers === 0 ? "critical" : "ok"}
      />
      {queue.dlx && (
        <>
          <Arrow label="rejected" dim />
          <TopoNode Icon={Trash2} title={queue.dlx} sub="DLX" dim />
        </>
      )}
    </div>
  );
};
