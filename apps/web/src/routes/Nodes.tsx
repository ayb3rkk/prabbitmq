import { HealthDot } from "@/components/atoms/HealthDot";
import { Pill } from "@/components/atoms/Pill";
import { useNodes } from "@/lib/hooks/useBrokerQueries";

interface StatProps {
  label: string;
  value: string | number;
  max: string | number;
  ratio: number;
  color: string;
}

const NodeStat = ({ label, value, max, ratio, color }: StatProps) => (
  <div style={{ marginBottom: 10 }}>
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        fontSize: 11,
        fontFamily: "var(--font-mono)",
        marginBottom: 4,
      }}
    >
      <span style={{ color: "var(--fg-2)" }}>{label}</span>
      <span>
        <b style={{ color: "var(--fg)" }}>{value}</b>{" "}
        <span style={{ color: "var(--fg-3)" }}>/ {max}</span>
      </span>
    </div>
    <div
      style={{
        height: 4,
        background: "var(--bg-3)",
        borderRadius: 2,
        overflow: "hidden",
      }}
    >
      <div
        style={{
          width: `${Math.min(100, ratio * 100)}%`,
          height: "100%",
          background: color,
        }}
      />
    </div>
  </div>
);

export const NodesPage = () => {
  const { data: nodes = [], isLoading } = useNodes();
  if (isLoading) {
    return <div className="shim" style={{ height: 200 }} />;
  }
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fill, minmax(360px, 1fr))",
        gap: 12,
      }}
    >
      {nodes.map((n) => (
        <div key={n.name} className="card">
          <div className="card-head">
            <div className="card-title">
              <HealthDot health="ok" />
              <span style={{ fontFamily: "var(--font-mono)" }}>{n.name}</span>
              <Pill kind={n.type === "ram" ? "info" : "default"}>{n.type}</Pill>
            </div>
            <span
              style={{
                fontFamily: "var(--font-mono)",
                fontSize: 10,
                color: "var(--fg-3)",
              }}
            >
              up {n.uptime}
            </span>
          </div>
          <div className="card-body" style={{ padding: 16 }}>
            <NodeStat
              label="Memory"
              value={`${n.mem.used} GB`}
              max={`${n.mem.total} GB`}
              ratio={n.mem.used / n.mem.total}
              color="var(--accent)"
            />
            <NodeStat
              label="Disk"
              value={`${n.disk.free} GB free`}
              max={`${n.disk.total} GB`}
              ratio={1 - n.disk.free / n.disk.total}
              color="var(--info)"
            />
            <NodeStat
              label="File descriptors"
              value={n.fdUsed}
              max="65536"
              ratio={n.fdUsed / 65536}
              color="var(--ok)"
            />
            <NodeStat
              label="Sockets"
              value={n.sockets}
              max="58893"
              ratio={n.sockets / 58893}
              color="var(--ai)"
            />
            <div
              style={{
                marginTop: 12,
                fontSize: 11,
                fontFamily: "var(--font-mono)",
                color: "var(--fg-3)",
              }}
            >
              erlang {n.erlang}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
};
