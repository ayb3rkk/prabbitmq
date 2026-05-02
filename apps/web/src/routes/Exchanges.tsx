import { Plus, Search, Shuffle } from "lucide-react";
import { Pill } from "@/components/atoms/Pill";
import { useExchanges } from "@/lib/hooks/useBrokerQueries";
import { useActiveCluster } from "@/lib/hooks/useClusters";
import { fmtRate } from "@/lib/format";
import { useUrlParam } from "@/lib/hooks/useUrlParam";

export const ExchangesPage = () => {
  const { data: exchanges = [], isLoading } = useExchanges();
  const [search, setSearch] = useUrlParam("q", "");
  const active = useActiveCluster();
  const allowMutations = active?.allowMutations === true;
  const filtered = exchanges.filter((x) =>
    x.name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <>
      <div className="tools">
        <div className="tools-search">
          <Search size={14} />
          <input
            placeholder="filter exchanges…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        {allowMutations && (
          <button className="btn">
            <Plus size={13} /> New exchange
          </button>
        )}
      </div>

      <div className="card" style={{ overflow: "hidden" }}>
        {isLoading ? (
          <div style={{ padding: 14 }}>
            <div className="shim" style={{ height: 24 }} />
          </div>
        ) : (
          <table className="tbl">
            <thead>
              <tr>
                <th>Name</th>
                <th>Type</th>
                <th>vhost</th>
                <th style={{ textAlign: "right" }}>Bindings</th>
                <th style={{ textAlign: "right" }}>Msg rate</th>
                <th>Flags</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((x) => (
                <tr key={`${x.vhost}/${x.name}`}>
                  <td className="tbl-name">
                    <Shuffle size={13} /> {x.name || <span className="muted">(default)</span>}
                  </td>
                  <td>
                    <Pill kind={x.type === "topic" ? "info" : x.type === "fanout" ? "ai" : "default"}>
                      {x.type}
                    </Pill>
                  </td>
                  <td className="tbl-mono" style={{ color: "var(--fg-2)" }}>
                    {x.vhost}
                  </td>
                  <td className="tbl-num">{x.bindings}</td>
                  <td className="tbl-num">
                    {x.msgRate ? fmtRate(x.msgRate) : <span className="muted">—</span>}
                  </td>
                  <td>
                    {x.durable && <Pill>durable</Pill>}{" "}
                    {x.internal && <Pill kind="info">internal</Pill>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
};
