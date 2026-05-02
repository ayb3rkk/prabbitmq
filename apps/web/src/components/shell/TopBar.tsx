import { Bell, Lock, Moon, RefreshCw, Search, Sparkles, Sun } from "lucide-react";
import { useTweaks } from "@/lib/tweaks";
import { ClusterDropdown } from "@/components/clusters/ClusterDropdown";
import { useActiveCluster } from "@/lib/hooks/useClusters";

interface Props {
  onOpenPalette: () => void;
  onRefresh: () => void;
  onAddCluster: () => void;
  onManageClusters: () => void;
  hasAlerts?: boolean;
}

export const TopBar = ({
  onOpenPalette,
  onRefresh,
  onAddCluster,
  onManageClusters,
  hasAlerts = false,
}: Props) => {
  const { tweaks, setTweak } = useTweaks();
  const active = useActiveCluster();
  const isReadOnly = active && !active.allowMutations;
  return (
    <header className="topbar">
      <div className="brand">
        <div className="brand-mark">P</div>
        prabbitmq
        <ClusterDropdown onAdd={onAddCluster} onManage={onManageClusters} />
        {isReadOnly && (
          <span
            className="pill info readonly-pill"
            title="Read-only mode: prabbitmq blocks all broker mutations (purge, delete, replay) at the proxy layer. Toggle off in cluster settings if you need writes."
          >
            <Lock size={9} /> read-only
          </span>
        )}
      </div>

      <button className="kbar" onClick={onOpenPalette}>
        <Search size={13} />
        <span className="kbar-text">Search queues, exchanges, pages…</span>
        <span className="kbar-kbd">⌘K</span>
      </button>

      <div className="top-actions">
        <button
          className="icon-btn"
          title={tweaks.theme === "dark" ? "Switch to light" : "Switch to dark"}
          onClick={() => setTweak("theme", tweaks.theme === "dark" ? "light" : "dark")}
        >
          {tweaks.theme === "dark" ? <Sun size={14} /> : <Moon size={14} />}
        </button>
        <button className="icon-btn" title="Refresh" onClick={onRefresh}>
          <RefreshCw size={14} />
        </button>
        <button className="icon-btn" title="Notifications">
          <Bell size={14} />
          {hasAlerts && <span className="dot" />}
        </button>
        <button
          className="icon-btn"
          title={tweaks.showCortex ? "Hide Cortex" : "Show Cortex"}
          onClick={() => setTweak("showCortex", !tweaks.showCortex)}
        >
          <Sparkles size={14} />
        </button>
        <div className="user-chip">
          <span className="user-chip-avatar">JR</span>
          <span style={{ color: "var(--fg-2)", fontSize: 11 }}>j.rivera</span>
        </div>
      </div>
    </header>
  );
};
