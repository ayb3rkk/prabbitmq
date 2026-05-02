import { Search } from "lucide-react";
import { Pill } from "@/components/atoms/Pill";
import { useConnections } from "@/lib/hooks/useBrokerQueries";
import { useUrlParam } from "@/lib/hooks/useUrlParam";

export const ConnectionsPage = () => {
  const { data: connections = [], isLoading } = useConnections();
  const [search, setSearch] = useUrlParam("q", "");
  const filtered = connections.filter(
    (c) =>
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      c.user.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <>
      <div className="tools">
        <div className="tools-search">
          <Search size={14} />
          <input
            placeholder="filter connections…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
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
                <th>Endpoint</th>
                <th>User</th>
                <th>State</th>
                <th style={{ textAlign: "right" }}>Channels</th>
                <th>Protocol</th>
                <th>TLS</th>
                <th style={{ textAlign: "right" }}>Recv</th>
                <th style={{ textAlign: "right" }}>Sent</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => (
                <tr key={c.name}>
                  <td className="tbl-mono">{c.name}</td>
                  <td className="tbl-mono" style={{ color: "var(--fg-2)" }}>
                    {c.user}
                  </td>
                  <td>
                    <Pill kind={c.state === "flow" ? "warn" : c.state === "blocked" ? "crit" : "ok"}>
                      {c.state}
                    </Pill>
                  </td>
                  <td className="tbl-num">{c.channels}</td>
                  <td className="tbl-mono" style={{ color: "var(--fg-2)" }}>
                    {c.protocol}
                  </td>
                  <td>{c.tls && <Pill kind="ok">TLS</Pill>}</td>
                  <td className="tbl-num">{c.recv}</td>
                  <td className="tbl-num">{c.sent}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
};
