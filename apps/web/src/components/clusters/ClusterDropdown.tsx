import { useEffect, useRef, useState } from "react";
import { Check, Plus, Settings2 } from "lucide-react";
import {
  useActivateCluster,
  useActiveCluster,
  useClusters,
} from "@/lib/hooks/useClusters";
import type { Cluster } from "@/lib/types";

interface Props {
  onAdd: () => void;
  onManage: () => void;
}

const StatusDot = ({ status }: { status: Cluster["status"] }) => {
  const cls =
    status === "ok" ? "ok" : status === "error" ? "crit" : "warn";
  return <span className={`health-dot ${cls}`} aria-label={status} />;
};

export const ClusterDropdown = ({ onAdd, onManage }: Props) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { data: clusters = [] } = useClusters();
  const active = useActiveCluster();
  const activate = useActivateCluster();

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("mousedown", onDoc);
    return () => window.removeEventListener("mousedown", onDoc);
  }, [open]);

  const label = active?.name ?? "no cluster";
  const labelStatus = active?.status ?? "unknown";

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button
        type="button"
        className="brand-cluster brand-cluster-btn"
        onClick={() => setOpen((v) => !v)}
        title={active ? `${active.name} · ${active.url}` : "Choose a cluster"}
      >
        <StatusDot status={labelStatus} />
        cluster <b>{label}</b>
        {active?.isMock && <span style={{ color: "var(--ai)", marginLeft: 4 }}>· mock</span>}
      </button>

      {open && (
        <div className="cluster-menu" role="menu">
          <div className="cluster-menu-label">Switch cluster</div>
          {clusters.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`cluster-menu-item ${c.isActive ? "active" : ""}`}
              onClick={() => {
                if (!c.isActive) activate.mutate(c.id);
                setOpen(false);
              }}
            >
              <StatusDot status={c.status} />
              <div className="cluster-menu-item-body">
                <div className="cluster-menu-item-name">
                  {c.name}
                  {c.isMock && <span className="pill ai" style={{ marginLeft: 6, fontSize: 9 }}>mock</span>}
                </div>
                <div className="cluster-menu-item-meta">
                  {c.isMock ? "fixtures" : c.url}
                </div>
              </div>
              {c.isActive && <Check size={13} style={{ color: "var(--accent)" }} />}
            </button>
          ))}
          <div className="cluster-menu-divider" />
          <button
            type="button"
            className="cluster-menu-action"
            onClick={() => {
              setOpen(false);
              onAdd();
            }}
          >
            <Plus size={13} /> Add cluster
          </button>
          <button
            type="button"
            className="cluster-menu-action"
            onClick={() => {
              setOpen(false);
              onManage();
            }}
          >
            <Settings2 size={13} /> Manage clusters…
          </button>
        </div>
      )}
    </div>
  );
};
