import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, ArrowRight, Search } from "lucide-react";
import { HealthDot } from "@/components/atoms/HealthDot";
import { Pill } from "@/components/atoms/Pill";
import { Sparkline } from "@/components/atoms/Sparkline";
import { useQueues } from "@/lib/hooks/useBrokerQueries";
import { useUrlParam } from "@/lib/hooks/useUrlParam";
import { fmtNum } from "@/lib/format";
import { inferMainQueueName, isDlq } from "@/lib/dlq";

interface Props {
  vhost: string;
}

export const DLQsPage = ({ vhost }: Props) => {
  const { data: allQueues = [], isLoading } = useQueues(vhost);
  const [search, setSearch] = useUrlParam("q", "");
  const [sortRaw, setSortRaw] = useUrlParam("sort", "ready:desc");

  const dlqs = useMemo(() => {
    let rows = allQueues.filter(isDlq);
    if (search) {
      const lower = search.toLowerCase();
      rows = rows.filter(
        (q) => q.name.toLowerCase().includes(lower) || q.vhost.toLowerCase().includes(lower)
      );
    }
    const [k, dir] = sortRaw.split(":");
    const sign = dir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      switch (k) {
        case "name":
          return a.name.localeCompare(b.name) * sign;
        case "rate":
          return (a.messageRate.in - b.messageRate.in) * sign;
        case "ready":
        default:
          return (a.ready - b.ready) * sign;
      }
    });
  }, [allQueues, search, sortRaw]);

  const totals = useMemo(() => {
    const totalReady = dlqs.reduce((a, q) => a + q.ready, 0);
    const totalInflow = dlqs.reduce((a, q) => a + q.messageRate.in, 0);
    // "Active" = currently receiving rejections. That's the real signal for
    // DLQ health, not just "has 0 consumers" (which is expected on DLQs).
    const active = dlqs.filter((q) => q.messageRate.in > 0).length;
    const unbounded = dlqs.filter((q) => q.messageRate.in > 0 && q.ttl == null).length;
    return { totalReady, totalInflow, active, unbounded };
  }, [dlqs]);

  const navigate = useNavigate();

  return (
    <>
      <div className="banner info" style={{ marginBottom: 14 }}>
        <div className="banner-text">
          <b>{dlqs.length}</b> dead-letter queues holding{" "}
          <b>{fmtNum(totals.totalReady)}</b> messages.{" "}
          {totals.active > 0 ? (
            <>
              <span style={{ color: totals.unbounded > 0 ? "var(--crit)" : "var(--warn)" }}>
                {totals.active} actively receiving
              </span>{" "}
              at <b>{totals.totalInflow.toFixed(1)}/s</b>
              {totals.unbounded > 0 && (
                <>
                  {" "}
                  ({totals.unbounded} <b>without TTL</b> — unbounded growth)
                </>
              )}
              .
            </>
          ) : (
            <span style={{ color: "var(--ok)" }}>None currently receiving rejections.</span>
          )}{" "}
          Click any row to drill into error groups.
        </div>
      </div>

      <div className="tools">
        <div className="tools-search">
          <Search size={14} />
          <input
            placeholder="filter DLQs…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {isLoading && (
        <div className="card">
          <div style={{ padding: 14, display: "flex", flexDirection: "column", gap: 6 }}>
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="shim" style={{ height: 24 }} />
            ))}
          </div>
        </div>
      )}

      {!isLoading && dlqs.length === 0 && (
        <div className="card">
          <div className="empty">
            No DLQs detected in this vhost. Names matched against{" "}
            <code className="mono">*.dlq</code>, <code className="mono">*.deadletter</code>,{" "}
            <code className="mono">*.dead-letter</code>, <code className="mono">*.errors</code>,{" "}
            <code className="mono">dlq.*</code>.
          </div>
        </div>
      )}

      {!isLoading && dlqs.length > 0 && (
        <div className="card" style={{ overflow: "hidden" }}>
          <div style={{ overflow: "auto", maxHeight: "calc(100vh - 320px)" }}>
            <table className="tbl">
              <thead>
                <tr>
                  <th
                    className="sortable"
                    onClick={() =>
                      setSortRaw(
                        sortRaw === "name:asc" ? "name:desc" : "name:asc"
                      )
                    }
                  >
                    DLQ name
                  </th>
                  <th>Original queue</th>
                  <th
                    className="sortable"
                    style={{ textAlign: "right" }}
                    onClick={() =>
                      setSortRaw(
                        sortRaw === "ready:desc" ? "ready:asc" : "ready:desc"
                      )
                    }
                  >
                    Ready
                  </th>
                  <th
                    className="sortable"
                    style={{ textAlign: "right" }}
                    onClick={() =>
                      setSortRaw(
                        sortRaw === "rate:desc" ? "rate:asc" : "rate:desc"
                      )
                    }
                  >
                    Inflow
                  </th>
                  <th style={{ textAlign: "right" }}>Cons</th>
                  <th>Trend (12m)</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {dlqs.map((q) => {
                  const main = inferMainQueueName(q.name);
                  return (
                    <tr
                      key={`${q.vhost}/${q.name}`}
                      onClick={() =>
                        navigate(
                          `/queues/${encodeURIComponent(q.vhost)}/${encodeURIComponent(q.name)}`
                        )
                      }
                    >
                      <td className="tbl-name">
                        <HealthDot health={q.health} />
                        <span>{q.name}</span>
                      </td>
                      <td className="tbl-mono" style={{ color: "var(--fg-2)" }}>
                        {main ? (
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                            <ArrowRight size={11} style={{ color: "var(--fg-3)" }} />
                            {main}
                          </span>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td
                        className="tbl-num"
                        style={{
                          color: q.ready > 1000 ? "var(--crit)" : q.ready > 100 ? "var(--warn)" : "inherit",
                        }}
                      >
                        {fmtNum(q.ready)}
                      </td>
                      <td className="tbl-num">{q.messageRate.in.toFixed(1)}/s</td>
                      <td
                        className="tbl-num"
                        style={{ color: q.consumers === 0 ? "var(--crit)" : "inherit" }}
                      >
                        {q.consumers}
                      </td>
                      <td>
                        {q.sparkIn?.length ? (
                          <Sparkline data={q.sparkIn} width={70} height={20} color="var(--accent)" />
                        ) : (
                          <span className="muted" style={{ fontSize: 10 }}>—</span>
                        )}
                      </td>
                      <td>
                        {q.health === "critical" && (
                          <Pill kind="crit">
                            <AlertTriangle size={9} /> growing, no TTL
                          </Pill>
                        )}
                        {q.health === "warn" && (
                          <Pill kind="warn">
                            <AlertTriangle size={9} /> active
                          </Pill>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
};
