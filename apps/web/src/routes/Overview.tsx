import { AlertTriangle, ArrowDown, ArrowUp } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { ThroughputChart } from "@/components/charts/ThroughputChart";
import { Bar } from "@/components/atoms/Bar";
import { HealthDot } from "@/components/atoms/HealthDot";
import { KPI } from "@/components/atoms/KPI";
import { Pill } from "@/components/atoms/Pill";
import { QueueTable } from "@/components/tables/QueueTable";
import { useNodes, useOverview, useQueues } from "@/lib/hooks/useBrokerQueries";
import { fmtNum } from "@/lib/format";

export const OverviewPage = () => {
  const { data: overview, isLoading: ovLoading } = useOverview();
  const { data: queues = [] } = useQueues();
  const { data: nodes = [] } = useNodes();
  const navigate = useNavigate();

  const stuck = queues.filter((q) => q.health !== "ok");

  return (
    <>
      <div className="kpi-grid">
        <KPI
          label={
            <>
              <ArrowDown size={10} /> Publish
            </>
          }
          value={ovLoading ? "—" : fmtNum(overview?.publishRate)}
          suffix="/s"
          delta="+8.2% vs 1h"
          deltaKind="up"
          spark={overview?.sparkPublish}
          sparkColor="var(--accent)"
        />
        <KPI
          label={
            <>
              <ArrowUp size={10} /> Deliver
            </>
          }
          value={ovLoading ? "—" : fmtNum(overview?.deliverRate)}
          suffix="/s"
          delta="+7.6% vs 1h"
          deltaKind="up"
          spark={overview?.sparkDeliver}
          sparkColor="var(--ok)"
        />
        <KPI
          label="Ready"
          value={ovLoading ? "—" : fmtNum(overview?.totalReady)}
          delta="+18.4k last 5m"
          deltaKind="down"
          spark={overview?.sparkUnacked}
          sparkColor="var(--warn)"
        />
        <KPI
          label="Unacked"
          value={ovLoading ? "—" : fmtNum(overview?.totalUnacked)}
          delta="stable"
          deltaKind="flat"
        />
      </div>

      <div className="chart-row">
        <div className="card">
          <div className="card-head">
            <div className="card-title">
              Throughput
              <span className="card-title-tag">last 60m · publish vs deliver</span>
            </div>
            <div
              style={{
                display: "flex",
                gap: 12,
                fontSize: 11,
                color: "var(--fg-2)",
                fontFamily: "var(--font-mono)",
              }}
            >
              <span>
                <span
                  style={{
                    display: "inline-block",
                    width: 8,
                    height: 2,
                    background: "var(--accent)",
                    verticalAlign: "middle",
                    marginRight: 5,
                  }}
                />
                publish
              </span>
              <span>
                <span
                  style={{
                    display: "inline-block",
                    width: 8,
                    height: 2,
                    background: "var(--ok)",
                    verticalAlign: "middle",
                    marginRight: 5,
                  }}
                />
                deliver
              </span>
            </div>
          </div>
          <div className="card-body" style={{ padding: "16px 20px" }}>
            <ThroughputChart
              publish={overview?.sparkPublish ?? []}
              deliver={overview?.sparkDeliver ?? []}
            />
          </div>
        </div>
        <div className="card">
          <div className="card-head">
            <div className="card-title">
              Cluster nodes <span className="card-title-tag">{nodes.length} online</span>
            </div>
          </div>
          <div className="card-body" style={{ padding: "8px 0" }}>
            {nodes.map((n) => (
              <div
                key={n.name}
                style={{
                  padding: "8px 14px",
                  borderBottom: "1px solid var(--line-soft)",
                  display: "grid",
                  gridTemplateColumns: "1fr auto",
                  gap: 6,
                  alignItems: "center",
                }}
              >
                <div>
                  <div
                    style={{
                      fontFamily: "var(--font-mono)",
                      fontSize: 12,
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                    }}
                  >
                    <HealthDot health="ok" /> {n.name}
                    <Pill kind={n.type === "ram" ? "info" : "default"}>{n.type}</Pill>
                  </div>
                  <div
                    style={{
                      fontFamily: "var(--font-mono)",
                      fontSize: 10,
                      color: "var(--fg-3)",
                      marginTop: 2,
                    }}
                  >
                    erlang {n.erlang} · up {n.uptime}
                  </div>
                </div>
                <div
                  style={{
                    textAlign: "right",
                    fontFamily: "var(--font-mono)",
                    fontSize: 11,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "flex-end",
                    gap: 2,
                  }}
                >
                  <span>
                    {n.mem.used}/{n.mem.total}G
                  </span>
                  <Bar ratio={n.mem.used / n.mem.total} color="var(--accent)" width={80} />
                  <span style={{ color: "var(--fg-3)", fontSize: 10 }}>
                    fd {n.fdUsed} · sock {n.sockets}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {stuck.length > 0 && (
        <>
          <div className="section-title">
            <AlertTriangle size={13} /> Needs attention · {stuck.length}
          </div>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))",
              gap: 12,
            }}
          >
            {stuck.map((q) => (
              <button
                key={`${q.vhost}/${q.name}`}
                className="card"
                style={{ textAlign: "left", padding: 0, cursor: "pointer", color: "inherit" }}
                onClick={() =>
                  navigate(
                    `/queues/${encodeURIComponent(q.vhost)}/${encodeURIComponent(q.name)}`
                  )
                }
              >
                <div className="card-head">
                  <div className="card-title">
                    <HealthDot health={q.health} />
                    <span style={{ fontFamily: "var(--font-mono)" }}>{q.name}</span>
                  </div>
                  <Pill kind={q.health === "critical" ? "crit" : "warn"}>{q.health}</Pill>
                </div>
                <div className="card-body" style={{ padding: 14 }}>
                  <ul
                    style={{
                      margin: 0,
                      paddingLeft: 16,
                      fontSize: 12,
                      color: "var(--fg-1)",
                      lineHeight: 1.6,
                    }}
                  >
                    {q.issues?.map((iss) => (
                      <li key={iss}>{iss}</li>
                    ))}
                  </ul>
                  <div style={{ marginTop: 10, display: "flex", gap: 6 }}>
                    <span className="btn sm">Inspect</span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </>
      )}

      <div className="section-title">Top queues by throughput</div>
      <QueueTable
        rows={[...queues].sort((a, b) => b.messageRate.in - a.messageRate.in).slice(0, 6)}
        sortKey="rate"
        sortDir="desc"
        onSort={() => undefined}
        compact
      />
    </>
  );
};
