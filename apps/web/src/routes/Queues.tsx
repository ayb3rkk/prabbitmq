import { useMemo } from "react";
import { Plus, Search } from "lucide-react";
import { FilterChip } from "@/components/atoms/FilterChip";
import { QueueTable, type SortDir, type SortKey } from "@/components/tables/QueueTable";
import { useQueues } from "@/lib/hooks/useBrokerQueries";
import { useActiveCluster } from "@/lib/hooks/useClusters";
import { useUrlParam } from "@/lib/hooks/useUrlParam";
import { queueBelongsToService } from "@/lib/services";
import { X } from "lucide-react";

interface Props {
  vhost: string;
}

type FilterChipKind = "all" | "unhealthy" | "noConsumers" | "idle";

const parseSort = (raw: string): { key: SortKey; dir: SortDir } => {
  const [k, d] = raw.split(":") as [SortKey, SortDir];
  const validKeys: SortKey[] = ["name", "type", "vhost", "ready", "unacked", "consumers", "rate"];
  const validDirs: SortDir[] = ["asc", "desc"];
  return {
    key: validKeys.includes(k) ? k : "ready",
    dir: validDirs.includes(d) ? d : "desc",
  };
};

export const QueuesPage = ({ vhost }: Props) => {
  const { data: queues = [], isLoading, error } = useQueues(vhost);
  const [search, setSearch] = useUrlParam("q", "");
  const [filter, setFilter] = useUrlParam("filter", "all");
  const [serviceFilter, setServiceFilter] = useUrlParam("service", "");
  const [sortRaw, setSortRaw] = useUrlParam("sort", "ready:desc");
  const { key: sortKey, dir: sortDir } = parseSort(sortRaw);
  const active = useActiveCluster();
  const allowMutations = active?.allowMutations === true;

  const counts = useMemo(
    () => ({
      all: queues.length,
      unhealthy: queues.filter((q) => q.health !== "ok").length,
      noConsumers: queues.filter((q) => q.consumers === 0).length,
      idle: queues.filter((q) => q.state === "idle").length,
    }),
    [queues]
  );

  const filtered = useMemo(() => {
    let rows = queues;
    if (serviceFilter) {
      rows = rows.filter((q) => queueBelongsToService(q.name, serviceFilter));
    }
    if (search) {
      const lower = search.toLowerCase();
      rows = rows.filter(
        (q) =>
          q.name.toLowerCase().includes(lower) ||
          q.vhost.toLowerCase().includes(lower) ||
          q.type.toLowerCase().includes(lower)
      );
    }
    switch (filter as FilterChipKind) {
      case "unhealthy":
        rows = rows.filter((q) => q.health !== "ok");
        break;
      case "noConsumers":
        rows = rows.filter((q) => q.consumers === 0);
        break;
      case "idle":
        rows = rows.filter((q) => q.state === "idle");
        break;
    }
    return rows;
  }, [queues, search, filter, serviceFilter]);

  const onSort = (k: SortKey) => {
    const nextDir: SortDir = sortKey === k && sortDir === "desc" ? "asc" : "desc";
    setSortRaw(`${k}:${nextDir}`);
  };

  return (
    <>
      {serviceFilter && (
        <div className="banner info" style={{ marginBottom: 12 }}>
          <div className="banner-text">
            Filtered to service{" "}
            <b className="mono">{serviceFilter}</b>
            {" — "}
            {filtered.length} of {queues.length} queues.
          </div>
          <button className="btn sm" onClick={() => setServiceFilter("")}>
            <X size={11} /> Clear
          </button>
        </div>
      )}
      <div className="tools">
        <div className="tools-search">
          <Search size={14} />
          <input
            placeholder="filter queues by name, vhost, type…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <FilterChip
          active={filter === "all"}
          count={counts.all}
          onClick={() => setFilter("all")}
        >
          all
        </FilterChip>
        <FilterChip
          active={filter === "unhealthy"}
          count={counts.unhealthy}
          onClick={() => setFilter("unhealthy")}
        >
          unhealthy
        </FilterChip>
        <FilterChip
          active={filter === "noConsumers"}
          count={counts.noConsumers}
          onClick={() => setFilter("noConsumers")}
        >
          no consumers
        </FilterChip>
        <FilterChip
          active={filter === "idle"}
          count={counts.idle}
          onClick={() => setFilter("idle")}
        >
          idle
        </FilterChip>
        {allowMutations && (
          <button className="btn">
            <Plus size={13} /> New queue
          </button>
        )}
      </div>

      {error && (
        <div className="banner">
          <div className="banner-text">Failed to load queues: {(error as Error).message}</div>
          <button className="btn sm" onClick={() => window.location.reload()}>
            Retry
          </button>
        </div>
      )}

      {isLoading ? (
        <div className="card">
          <div style={{ padding: 14, display: "flex", flexDirection: "column", gap: 6 }}>
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="shim" style={{ height: 24 }} />
            ))}
          </div>
        </div>
      ) : (
        <QueueTable
          rows={filtered}
          sortKey={sortKey}
          sortDir={sortDir}
          onSort={onSort}
        />
      )}
    </>
  );
};
