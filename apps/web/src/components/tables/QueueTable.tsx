import { useNavigate } from "react-router-dom";
import { ChevronDown, ChevronUp } from "lucide-react";
import { HealthDot } from "@/components/atoms/HealthDot";
import { Pill } from "@/components/atoms/Pill";
import { Sparkline } from "@/components/atoms/Sparkline";
import { fmtNum } from "@/lib/format";
import type { Queue } from "@/lib/types";

export type SortKey = "name" | "type" | "vhost" | "ready" | "unacked" | "consumers" | "rate";
export type SortDir = "asc" | "desc";

interface Props {
  rows: Queue[];
  sortKey: SortKey;
  sortDir: SortDir;
  onSort: (k: SortKey) => void;
  selectedKey?: string;
  compact?: boolean;
}

const cmpString = (a: string, b: string) => a.localeCompare(b);
const cmpNumber = (a: number, b: number) => a - b;

const sortQueues = (rows: Queue[], key: SortKey, dir: SortDir): Queue[] => {
  const sign = dir === "asc" ? 1 : -1;
  const sorted = [...rows].sort((a, b) => {
    switch (key) {
      case "name":
        return cmpString(a.name, b.name) * sign;
      case "type":
        return cmpString(a.type, b.type) * sign;
      case "vhost":
        return cmpString(a.vhost, b.vhost) * sign;
      case "ready":
        return cmpNumber(a.ready, b.ready) * sign;
      case "unacked":
        return cmpNumber(a.unacked, b.unacked) * sign;
      case "consumers":
        return cmpNumber(a.consumers, b.consumers) * sign;
      case "rate":
        return cmpNumber(a.messageRate.in, b.messageRate.in) * sign;
    }
  });
  return sorted;
};

const pillKindFor = (type: Queue["type"]): "info" | "ai" | "default" =>
  type === "quorum" ? "info" : type === "stream" ? "ai" : "default";

const SortHeader = ({
  k,
  current,
  dir,
  onSort,
  align = "left",
  children,
}: {
  k: SortKey;
  current: SortKey;
  dir: SortDir;
  onSort: (k: SortKey) => void;
  align?: "left" | "right";
  children: React.ReactNode;
}) => (
  <th
    className="sortable"
    style={{ textAlign: align }}
    onClick={() => onSort(k)}
  >
    {children}
    {current === k && (
      <span className="sort-arrow">
        {dir === "asc" ? <ChevronUp size={10} /> : <ChevronDown size={10} />}
      </span>
    )}
  </th>
);

const queueKey = (q: Queue) => `${q.vhost}/${q.name}`;

export const QueueTable = ({
  rows,
  sortKey,
  sortDir,
  onSort,
  selectedKey,
  compact = false,
}: Props) => {
  const navigate = useNavigate();
  const sorted = sortQueues(rows, sortKey, sortDir);

  if (sorted.length === 0) {
    return (
      <div className="card">
        <div className="empty">No queues match the current filter.</div>
      </div>
    );
  }

  return (
    <div className="card" style={{ overflow: "hidden" }}>
      <div style={{ overflow: "auto", maxHeight: compact ? "auto" : "calc(100vh - 280px)" }}>
        <table className="tbl">
          <thead>
            <tr>
              <SortHeader k="name" current={sortKey} dir={sortDir} onSort={onSort}>
                Name
              </SortHeader>
              <SortHeader k="type" current={sortKey} dir={sortDir} onSort={onSort}>
                Type
              </SortHeader>
              <SortHeader k="vhost" current={sortKey} dir={sortDir} onSort={onSort}>
                vhost
              </SortHeader>
              <SortHeader
                k="ready"
                current={sortKey}
                dir={sortDir}
                onSort={onSort}
                align="right"
              >
                Ready
              </SortHeader>
              <SortHeader
                k="unacked"
                current={sortKey}
                dir={sortDir}
                onSort={onSort}
                align="right"
              >
                Unack
              </SortHeader>
              <SortHeader
                k="consumers"
                current={sortKey}
                dir={sortDir}
                onSort={onSort}
                align="right"
              >
                Cons
              </SortHeader>
              <th>In/Out (last 12m)</th>
              <SortHeader
                k="rate"
                current={sortKey}
                dir={sortDir}
                onSort={onSort}
                align="right"
              >
                Rate
              </SortHeader>
              <th>DLX</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((q) => {
              const k = queueKey(q);
              return (
                <tr
                  key={k}
                  className={selectedKey === k ? "selected" : ""}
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
                  <td>
                    <Pill kind={pillKindFor(q.type)}>{q.type}</Pill>
                  </td>
                  <td className="tbl-mono" style={{ color: "var(--fg-2)" }}>
                    {q.vhost}
                  </td>
                  <td className="tbl-num">{fmtNum(q.ready)}</td>
                  <td
                    className="tbl-num"
                    style={{
                      color:
                        q.unacked > q.ready * 0.5 && q.total > 0 ? "var(--warn)" : "inherit",
                    }}
                  >
                    {fmtNum(q.unacked)}
                  </td>
                  <td
                    className="tbl-num"
                    style={{
                      color:
                        q.consumers === 0 && q.total > 0 ? "var(--crit)" : "inherit",
                    }}
                  >
                    {q.consumers}
                  </td>
                  <td>
                    <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                      <Sparkline data={q.sparkIn} width={70} height={20} color="var(--accent)" />
                      <Sparkline data={q.sparkOut} width={70} height={20} color="var(--ok)" />
                    </div>
                  </td>
                  <td className="tbl-num">
                    <span style={{ color: "var(--accent)" }}>
                      ↓{fmtNum(q.messageRate.in)}
                    </span>{" "}
                    <span style={{ color: "var(--ok)" }}>↑{fmtNum(q.messageRate.out)}</span>
                  </td>
                  <td className="tbl-mono" style={{ color: "var(--fg-2)" }}>
                    {q.dlx ?? <span className="muted">—</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
