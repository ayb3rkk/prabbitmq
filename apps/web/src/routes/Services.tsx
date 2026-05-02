import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, Search } from "lucide-react";
import { HealthDot } from "@/components/atoms/HealthDot";
import { Pill } from "@/components/atoms/Pill";
import { useQueues } from "@/lib/hooks/useBrokerQueries";
import { groupQueuesByService } from "@/lib/services";
import { fmtNum } from "@/lib/format";
import { useUrlParam } from "@/lib/hooks/useUrlParam";

interface Props {
  vhost: string;
}

const healthFromString = (h: "ok" | "warn" | "critical") => h;

export const ServicesPage = ({ vhost }: Props) => {
  const { data: queues = [], isLoading } = useQueues(vhost);
  const [search, setSearch] = useUrlParam("q", "");
  const navigate = useNavigate();

  const services = useMemo(() => {
    const all = groupQueuesByService(queues);
    if (!search) return all;
    const lower = search.toLowerCase();
    return all.filter((s) => s.name.toLowerCase().includes(lower));
  }, [queues, search]);

  const totals = useMemo(() => {
    return {
      services: services.length,
      queues: services.reduce((a, s) => a + s.totals.queueCount, 0),
      dlqs: services.reduce((a, s) => a + s.totals.dlqCount, 0),
      unhealthy: services.filter((s) => s.health !== "ok").length,
    };
  }, [services]);

  return (
    <>
      <div className="banner info" style={{ marginBottom: 14 }}>
        <div className="banner-text">
          <b>{totals.services}</b> services across <b>{fmtNum(totals.queues)}</b> queues
          {" · "}
          {totals.dlqs} DLQ{totals.dlqs === 1 ? "" : "s"} total
          {totals.unhealthy > 0 && (
            <>
              {" · "}
              <span style={{ color: "var(--crit)" }}>
                {totals.unhealthy} service{totals.unhealthy === 1 ? "" : "s"} need attention
              </span>
            </>
          )}
        </div>
      </div>

      <div className="tools">
        <div className="tools-search">
          <Search size={14} />
          <input
            placeholder="filter services…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {isLoading && (
        <div className="card">
          <div style={{ padding: 14, display: "flex", flexDirection: "column", gap: 6 }}>
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="shim" style={{ height: 24 }} />
            ))}
          </div>
        </div>
      )}

      {!isLoading && services.length > 0 && (
        <div className="card" style={{ overflow: "hidden" }}>
          <div style={{ overflow: "auto", maxHeight: "calc(100vh - 320px)" }}>
            <table className="tbl">
              <thead>
                <tr>
                  <th>Service</th>
                  <th style={{ textAlign: "right" }}>Queues</th>
                  <th style={{ textAlign: "right" }}>DLQs</th>
                  <th style={{ textAlign: "right" }}>Ready</th>
                  <th style={{ textAlign: "right" }}>Unack</th>
                  <th style={{ textAlign: "right" }}>Cons</th>
                  <th style={{ textAlign: "right" }}>In/s</th>
                  <th style={{ textAlign: "right" }}>Out/s</th>
                  <th>Issues</th>
                </tr>
              </thead>
              <tbody>
                {services.map((svc) => (
                  <tr
                    key={svc.name}
                    onClick={() =>
                      navigate(`/queues?service=${encodeURIComponent(svc.name)}`)
                    }
                    style={{ opacity: svc.isSystem ? 0.7 : 1 }}
                  >
                    <td className="tbl-name">
                      <HealthDot health={healthFromString(svc.health)} />
                      <span>{svc.name}</span>
                      {svc.isSystem && <Pill>system</Pill>}
                    </td>
                    <td className="tbl-num">{svc.totals.queueCount}</td>
                    <td
                      className="tbl-num"
                      style={{ color: svc.totals.dlqCount > 0 ? "var(--warn)" : "inherit" }}
                    >
                      {svc.totals.dlqCount || <span className="muted">—</span>}
                    </td>
                    <td className="tbl-num">{fmtNum(svc.totals.ready)}</td>
                    <td className="tbl-num">{fmtNum(svc.totals.unacked)}</td>
                    <td
                      className="tbl-num"
                      style={{
                        color:
                          svc.totals.consumers === 0 && svc.totals.queueCount > 0
                            ? "var(--fg-3)"
                            : "inherit",
                      }}
                    >
                      {svc.totals.consumers}
                    </td>
                    <td className="tbl-num">{svc.totals.inRate.toFixed(1)}</td>
                    <td className="tbl-num">{svc.totals.outRate.toFixed(1)}</td>
                    <td>
                      {svc.issues.length > 0 ? (
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 5,
                            color: "var(--warn)",
                            fontSize: 11,
                            fontFamily: "var(--font-mono)",
                          }}
                          title={svc.issues.join(" · ")}
                        >
                          <AlertTriangle size={11} />
                          {svc.issues.length} issue{svc.issues.length === 1 ? "" : "s"}
                        </span>
                      ) : (
                        <span className="muted" style={{ fontSize: 10 }}>healthy</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
};
