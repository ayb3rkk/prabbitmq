import { useCallback, useMemo, useState } from "react";
import { Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Download, Sparkles } from "lucide-react";
import { TopBar } from "@/components/shell/TopBar";
import { SideNav } from "@/components/shell/SideNav";
import { TweaksPanel } from "@/components/tweaks/TweaksPanel";
import { CommandPalette } from "@/components/palette/CommandPalette";
import { CortexPanel } from "@/components/cortex/CortexPanel";
import { MessageDrawer } from "@/components/drawer/MessageDrawer";
import { OverviewPage } from "@/routes/Overview";
import { QueuesPage } from "@/routes/Queues";
import { QueueDetailPage } from "@/routes/QueueDetail";
import { DLQsPage } from "@/routes/DLQs";
import { ServicesPage } from "@/routes/Services";
import { ExchangesPage } from "@/routes/Exchanges";
import { ConnectionsPage } from "@/routes/Connections";
import { NodesPage } from "@/routes/Nodes";
import {
  useConnections,
  useExchanges,
  useMeta,
  useNodes,
  useOverview,
  useQueueDetail,
  useQueues,
  useVhosts,
} from "@/lib/hooks/useBrokerQueries";
import { useHotkey } from "@/lib/hooks/useHotkey";
import { useTweaks } from "@/lib/tweaks";
import { useActiveCluster } from "@/lib/hooks/useClusters";
import { ClusterFormModal } from "@/components/clusters/ClusterFormModal";
import { ManageClustersModal } from "@/components/clusters/ManageClustersModal";
import { FirstRunGate } from "@/components/clusters/FirstRunGate";
import { ToastStack, type ToastItem } from "@/components/toasts/ToastStack";
import { useAnomalyDetector, type Anomaly } from "@/lib/hooks/useAnomalyDetector";
import type { Cluster, CortexContext, MessagePeek } from "@/lib/types";
import { useUrlParam } from "@/lib/hooks/useUrlParam";

const titleFor = (pathname: string, queueName?: string): string => {
  if (pathname === "/") return "Cluster overview";
  if (pathname === "/queues") return "Queues";
  if (pathname.startsWith("/queues/") && queueName) return queueName;
  if (pathname === "/dlqs") return "Dead-letter queues";
  if (pathname === "/services") return "Services";
  if (pathname === "/exchanges") return "Exchanges";
  if (pathname === "/connections") return "Connections";
  if (pathname === "/nodes") return "Nodes";
  if (pathname === "/users") return "Users & policies";
  return "prabbitmq";
};

export const App = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();

  const { tweaks, setTweak } = useTweaks();
  const { data: meta } = useMeta();
  const { data: overview } = useOverview();
  const { data: vhosts = [] } = useVhosts();
  const [vhost, setVhost] = useUrlParam("vhost", "*");
  const { data: queues = [] } = useQueues(vhost);
  const { data: exchanges = [] } = useExchanges();
  const { data: connections = [] } = useConnections();
  const { data: nodes = [] } = useNodes();

  const [openMessage, setOpenMessage] = useState<MessagePeek | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [addingCluster, setAddingCluster] = useState(false);
  const [managingClusters, setManagingClusters] = useState(false);
  const [editingCluster, setEditingCluster] = useState<Cluster | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const activeCluster = useActiveCluster();

  // Anomalies surface as toasts. We keep at most 8 in memory; oldest dropped.
  const pushToast = useCallback((a: Anomaly) => {
    setToasts((prev) => {
      if (prev.some((t) => t.id === a.id)) return prev; // dedupe
      return [a, ...prev].slice(0, 8);
    });
  }, []);
  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);
  // Disable on mock cluster (synthetic data won't change between polls anyway)
  // and skip the very first paint while data is hydrating.
  useAnomalyDetector(queues, !activeCluster?.isMock, pushToast);

  useHotkey({
    combo: "mod+k",
    onTrigger: () => setPaletteOpen((v) => !v),
  });
  useHotkey({
    combo: "esc",
    onTrigger: () => {
      if (openMessage) setOpenMessage(null);
      else if (paletteOpen) setPaletteOpen(false);
    },
    enabled: !!openMessage || paletteOpen,
  });

  // Detect /queues/:vhost/:name to feed Cortex with the active queue.
  const detail = useDetailParams(location.pathname);
  const { data: queueInDetail } = useQueueDetail(detail?.vhost, detail?.name);

  const cortexContext: CortexContext = useMemo(() => {
    if (openMessage) return { kind: "message", payload: openMessage };
    if (queueInDetail) return { kind: "queue", payload: queueInDetail };
    return {
      kind: "cluster",
      payload: { overview, queues, exchanges, connections, nodes },
    };
  }, [openMessage, queueInDetail, overview, queues, exchanges, connections, nodes]);

  const refresh = useCallback(() => {
    queryClient.invalidateQueries();
  }, [queryClient]);

  const cortexVisible = tweaks.showCortex;
  const hasAlerts =
    queues.some((q) => q.health === "critical") || (overview?.totalUnacked ?? 0) > 100_000;

  const subtitle = useMemo(() => {
    if (!overview) return "loading…";
    const where = activeCluster?.isMock
      ? "mock cluster"
      : `${activeCluster?.name ?? overview.clusterName}`;
    if (location.pathname === "/")
      return `live · ${where} · refresh 5s`;
    if (location.pathname === "/queues")
      return `${queues.length} queues across ${new Set(queues.map((q) => q.vhost)).size} vhost(s)`;
    if (location.pathname === "/dlqs") {
      const count = queues.filter((q) =>
        /\.dlq$|\.dlx$|\.deadletter$|\.dead-letter$|\.errors$|^dlq\./i.test(q.name)
      ).length;
      return `${count} dead-letter queue${count === 1 ? "" : "s"} in ${vhost === "*" ? "all vhosts" : vhost}`;
    }
    if (location.pathname === "/services")
      return `auto-grouped from ${queues.length} queues by name prefix`;
    if (location.pathname.startsWith("/queues/") && queueInDetail)
      return `vhost ${queueInDetail.vhost} · ${queueInDetail.type} · policy ${queueInDetail.policy ?? "none"}`;
    if (location.pathname === "/exchanges") return `${exchanges.length} exchanges`;
    if (location.pathname === "/connections")
      return `${connections.length} connections · ${connections.reduce((a, c) => a + c.channels, 0)} channels`;
    if (location.pathname === "/nodes") return `${nodes.length} nodes online`;
    return "";
  }, [overview, activeCluster, location.pathname, queues, queueInDetail, exchanges, connections, nodes]);

  return (
    <FirstRunGate>
    <div className="app">
      <TopBar
        onOpenPalette={() => setPaletteOpen(true)}
        onRefresh={refresh}
        onAddCluster={() => setAddingCluster(true)}
        onManageClusters={() => setManagingClusters(true)}
        hasAlerts={hasAlerts}
      />

      <SideNav
        queues={queues}
        exchangesCount={exchanges.length}
        connectionsCount={connections.length}
        nodesCount={nodes.length}
        vhost={vhost}
        vhosts={vhosts}
        onChangeVhost={setVhost}
        rabbitVersion={overview?.rabbitVersion ?? "—"}
      />

      <div className={`main ${cortexVisible ? "" : "no-cortex"}`}>
        <main className="content">
          <div className="content-header">
            <div>
              <h1 className="content-title">
                {titleFor(location.pathname, queueInDetail?.name)}
              </h1>
              <div className="content-subtitle">{subtitle}</div>
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <button className="btn sm">
                <Download size={13} /> Export
              </button>
              {activeCluster?.isMock && (
                <span className="pill ai">
                  <Sparkles size={10} /> mock cluster
                </span>
              )}
              {meta && !meta.hasSecret && !activeCluster?.isMock && (
                <span className="pill warn" title="PRABBITMQ_SECRET is not set — broker passwords will be lost on server restart.">
                  ephemeral key
                </span>
              )}
            </div>
          </div>
          <div className="content-body">
            {overview?.alarms && overview.alarms.length > 0 && (
              <div className="banner" style={{ borderLeftColor: "var(--crit)", marginBottom: 14 }}>
                <div className="banner-text">
                  <b>Broker alarms active:</b>{" "}
                  {overview.alarms.map((a, i) => (
                    <span key={i} className="mono" style={{ color: "var(--crit)", marginRight: 10 }}>
                      {a}
                    </span>
                  ))}
                  {" — "}publishers may be throttled or refused.
                </div>
              </div>
            )}
            <Routes>
              <Route path="/" element={<OverviewPage />} />
              <Route path="/queues" element={<QueuesPage vhost={vhost} />} />
              <Route
                path="/queues/:vhost/:name"
                element={<QueueDetailPage onOpenMessage={setOpenMessage} />}
              />
              <Route path="/dlqs" element={<DLQsPage vhost={vhost} />} />
              <Route path="/services" element={<ServicesPage vhost={vhost} />} />
              <Route path="/exchanges" element={<ExchangesPage />} />
              <Route path="/connections" element={<ConnectionsPage />} />
              <Route path="/nodes" element={<NodesPage />} />
              <Route
                path="/users"
                element={
                  <div className="empty">Users & policies — out of scope for v1.</div>
                }
              />
              <Route
                path="*"
                element={
                  <div className="empty">
                    Page not found.{" "}
                    <button className="btn sm" onClick={() => navigate("/")}>
                      Go to overview
                    </button>
                  </div>
                }
              />
            </Routes>
          </div>
        </main>

        {cortexVisible && (
          <CortexPanel
            context={cortexContext}
            onClose={() => setTweak("showCortex", false)}
          />
        )}
      </div>

      {openMessage && (
        <MessageDrawer message={openMessage} onClose={() => setOpenMessage(null)} />
      )}

      {paletteOpen && <CommandPalette onClose={() => setPaletteOpen(false)} />}

      <ToastStack toasts={toasts} onDismiss={dismissToast} />

      {addingCluster && (
        <ClusterFormModal mode="create" onClose={() => setAddingCluster(false)} />
      )}
      {editingCluster && (
        <ClusterFormModal
          mode="edit"
          cluster={editingCluster}
          onClose={() => setEditingCluster(null)}
        />
      )}
      {managingClusters && (
        <ManageClustersModal
          onClose={() => setManagingClusters(false)}
          onAdd={() => {
            setManagingClusters(false);
            setAddingCluster(true);
          }}
          onEdit={(c) => {
            setManagingClusters(false);
            setEditingCluster(c);
          }}
        />
      )}

      <TweaksPanel />
    </div>
    </FirstRunGate>
  );
};

const useDetailParams = (pathname: string): { vhost: string; name: string } | null => {
  const match = pathname.match(/^\/queues\/([^/]+)\/([^/]+)/);
  if (!match) return null;
  return { vhost: decodeURIComponent(match[1]!), name: decodeURIComponent(match[2]!) };
};
