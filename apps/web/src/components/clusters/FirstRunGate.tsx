import { useState } from "react";
import { Sparkles } from "lucide-react";
import { Pill } from "@/components/atoms/Pill";
import { useActivateCluster, useClusters } from "@/lib/hooks/useClusters";
import { ClusterFormModal } from "./ClusterFormModal";

interface Props {
  /** Children render normally once at least one real cluster exists OR the
   *  user explicitly chose the mock cluster. */
  children: React.ReactNode;
}

// Shown the very first time the app boots with no real broker configured.
// The user can either connect their first broker or click "Try mock cluster"
// to dismiss the gate and explore with fixtures.
export const FirstRunGate = ({ children }: Props) => {
  const { data: clusters = [], isLoading } = useClusters();
  const activate = useActivateCluster();
  const [adding, setAdding] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  if (isLoading) return null;

  const realClusters = clusters.filter((c) => !c.isMock);
  const showGate = realClusters.length === 0 && !dismissed;

  if (!showGate) return <>{children}</>;

  return (
    <div className="firstrun-shell">
      <div className="firstrun-card">
        <div className="firstrun-mark">P</div>
        <h1 className="firstrun-title">Connect your first RabbitMQ broker</h1>
        <p className="firstrun-sub">
          prabbitmq needs to know where your broker lives and how to authenticate. Credentials
          are stored encrypted on the server (never in your browser) and only used to proxy
          requests to the management API on your behalf.
        </p>

        <div className="firstrun-actions">
          <button className="btn primary" onClick={() => setAdding(true)}>
            Add broker
          </button>
          <button
            className="btn"
            onClick={() => {
              const mock = clusters.find((c) => c.isMock);
              if (mock && !mock.isActive) activate.mutate(mock.id);
              setDismissed(true);
            }}
          >
            <Sparkles size={13} /> Try mock cluster
          </button>
        </div>

        <div className="firstrun-meta">
          <Pill kind="info">tip</Pill>
          <span>
            Don't have a broker handy? Run{" "}
            <code className="mono">docker compose up rabbitmq -d</code> from the project root to
            spin one up locally on <code className="mono">:15672</code> with{" "}
            <code className="mono">guest</code> / <code className="mono">guest</code>.
          </span>
        </div>
      </div>

      {adding && (
        <ClusterFormModal
          mode="create"
          onClose={() => setAdding(false)}
          onSaved={() => setAdding(false)}
        />
      )}
    </div>
  );
};
