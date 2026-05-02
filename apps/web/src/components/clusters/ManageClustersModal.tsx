import { useEffect, useState } from "react";
import { Check, Edit3, Loader2, Plus, RefreshCw, Trash2, X } from "lucide-react";
import { clusterApi } from "@/lib/api/clusters";
import { Pill } from "@/components/atoms/Pill";
import {
  useActivateCluster,
  useClusters,
  useDeleteCluster,
} from "@/lib/hooks/useClusters";
import type { Cluster } from "@/lib/types";

interface Props {
  onClose: () => void;
  onAdd: () => void;
  onEdit: (c: Cluster) => void;
}

const StatusPill = ({ c }: { c: Cluster }) => {
  if (c.isMock) return <Pill kind="ai">mock</Pill>;
  if (c.status === "ok") return <Pill kind="ok">ok</Pill>;
  if (c.status === "error") return <Pill kind="crit">error</Pill>;
  return <Pill>unknown</Pill>;
};

const ModePill = ({ c }: { c: Cluster }) =>
  c.allowMutations ? (
    <Pill kind="warn">read+write</Pill>
  ) : (
    <Pill kind="info">read-only</Pill>
  );

const fmtTested = (ts?: number): string => {
  if (!ts) return "never";
  const ms = Date.now() - ts;
  if (ms < 60_000) return `${Math.round(ms / 1000)}s ago`;
  if (ms < 3_600_000) return `${Math.round(ms / 60_000)}m ago`;
  return new Date(ts).toLocaleString();
};

export const ManageClustersModal = ({ onClose, onAdd, onEdit }: Props) => {
  const { data: clusters = [] } = useClusters();
  const activate = useActivateCluster();
  const remove = useDeleteCluster();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Cluster | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (confirmDelete) setConfirmDelete(null);
        else onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, confirmDelete]);

  const test = async (c: Cluster) => {
    setBusyId(c.id);
    try {
      await clusterApi.testStored(c.id);
    } finally {
      setBusyId(null);
      // Pull fresh status (refetch happens automatically next polling tick;
      // we trigger one immediately).
      void clusterApi.list();
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal modal-wide"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label="Manage clusters"
      >
        <div className="modal-head">
          <div className="modal-title">Manage clusters</div>
          <div style={{ display: "flex", gap: 6 }}>
            <button type="button" className="btn sm primary" onClick={onAdd}>
              <Plus size={13} /> Add cluster
            </button>
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
              <X size={14} />
            </button>
          </div>
        </div>

        <div className="modal-body" style={{ padding: 0 }}>
          <table className="tbl" style={{ width: "100%" }}>
            <thead>
              <tr>
                <th>Name</th>
                <th>URL</th>
                <th>User</th>
                <th>Status</th>
                <th>Last tested</th>
                <th style={{ textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {clusters.map((c) => (
                <tr key={c.id} style={{ cursor: "default" }}>
                  <td className="tbl-name">
                    {c.name}
                    {c.isActive && <Pill kind="info">active</Pill>}
                  </td>
                  <td className="tbl-mono" style={{ color: "var(--fg-2)" }}>
                    {c.isMock ? "fixtures" : c.url}
                  </td>
                  <td className="tbl-mono" style={{ color: "var(--fg-2)" }}>
                    {c.isMock ? "—" : c.user}
                  </td>
                  <td>
                    <div style={{ display: "inline-flex", gap: 4 }}>
                      <StatusPill c={c} />
                      <ModePill c={c} />
                    </div>
                  </td>
                  <td className="tbl-mono" style={{ color: "var(--fg-3)" }}>
                    {c.isMock ? "—" : fmtTested(c.lastTestedAt)}
                  </td>
                  <td className="tbl-num">
                    <div style={{ display: "inline-flex", gap: 4 }}>
                      {!c.isActive && (
                        <button
                          type="button"
                          className="btn sm"
                          onClick={() => activate.mutate(c.id)}
                          title="Make active"
                        >
                          <Check size={13} /> Activate
                        </button>
                      )}
                      {!c.isMock && (
                        <>
                          <button
                            type="button"
                            className="btn sm"
                            onClick={() => test(c)}
                            disabled={busyId === c.id}
                            title="Test connection"
                          >
                            {busyId === c.id ? (
                              <Loader2 size={13} className="spin" />
                            ) : (
                              <RefreshCw size={13} />
                            )}{" "}
                            Test
                          </button>
                          <button
                            type="button"
                            className="btn sm"
                            onClick={() => onEdit(c)}
                            title="Edit"
                          >
                            <Edit3 size={13} /> Edit
                          </button>
                          <button
                            type="button"
                            className="btn sm danger"
                            onClick={() => setConfirmDelete(c)}
                            title="Delete"
                          >
                            <Trash2 size={13} />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {clusters.find((c) => c.lastError) && (
            <div className="modal-error-list">
              {clusters
                .filter((c) => c.lastError)
                .map((c) => (
                  <div key={c.id} className="banner">
                    <div className="banner-text">
                      <b className="mono">{c.name}</b>: {c.lastError}
                    </div>
                  </div>
                ))}
            </div>
          )}
        </div>

        {confirmDelete && (
          <div
            className="modal-confirm-overlay"
            onClick={() => setConfirmDelete(null)}
          >
            <div className="modal modal-narrow" onClick={(e) => e.stopPropagation()}>
              <div className="modal-head">
                <div className="modal-title">Delete cluster?</div>
              </div>
              <div className="modal-body">
                <p style={{ margin: 0, fontSize: 13 }}>
                  Remove <b className="mono">{confirmDelete.name}</b> ({confirmDelete.url})? This
                  cannot be undone. Stored credentials will be wiped.
                </p>
              </div>
              <div className="modal-foot">
                <button className="btn" onClick={() => setConfirmDelete(null)}>
                  Cancel
                </button>
                <button
                  className="btn danger"
                  onClick={() => {
                    remove.mutate(confirmDelete.id);
                    setConfirmDelete(null);
                  }}
                >
                  <Trash2 size={13} /> Delete
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
