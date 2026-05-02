import { useState } from "react";
import {
  AlertTriangle,
  Cable,
  ChevronDown,
  Inbox,
  LayoutDashboard,
  Layers,
  Server,
  Shuffle,
  User,
  type LucideIcon,
} from "lucide-react";
import { NavLink } from "react-router-dom";
import { HealthDot } from "@/components/atoms/HealthDot";
import { isDlq } from "@/lib/dlq";
import { groupQueuesByService } from "@/lib/services";
import type { Queue, Vhost } from "@/lib/types";

interface Props {
  queues: Queue[];
  exchangesCount: number;
  connectionsCount: number;
  nodesCount: number;
  vhost: string;
  vhosts: Vhost[];
  onChangeVhost: (next: string) => void;
  rabbitVersion: string;
}

interface ItemDef {
  to: string;
  icon: LucideIcon;
  label: string;
  count?: number;
  health?: "ok" | "warn" | "crit" | null;
  end?: boolean;
}

export const SideNav = ({
  queues,
  exchangesCount,
  connectionsCount,
  nodesCount,
  vhost,
  vhosts,
  onChangeVhost,
  rabbitVersion,
}: Props) => {
  const [vhostOpen, setVhostOpen] = useState(false);

  const queueHealth: "ok" | "warn" | "crit" = queues.some((q) => q.health === "critical")
    ? "crit"
    : queues.some((q) => q.health === "warn")
    ? "warn"
    : "ok";
  const pinned = queues.filter((q) => q.health !== "ok").slice(0, 3);

  // DLQ count + worst-state — surfaced as its own first-class nav item so
  // engineers can jump straight to "what's broken" instead of finding it
  // through the queue list.
  const dlqs = queues.filter(isDlq);
  const dlqHealth: "ok" | "warn" | "crit" | null = dlqs.some(
    (q) => q.consumers === 0 && q.ready > 0
  )
    ? "crit"
    : dlqs.some((q) => q.messageRate.in > 0)
    ? "warn"
    : dlqs.length > 0
    ? "ok"
    : null;

  const services = groupQueuesByService(queues).filter((s) => !s.isSystem);
  const servicesHealth: "ok" | "warn" | "crit" = services.some((s) => s.health === "critical")
    ? "crit"
    : services.some((s) => s.health === "warn")
    ? "warn"
    : "ok";

  const items: ItemDef[] = [
    { to: "/", icon: LayoutDashboard, label: "Overview", end: true },
    {
      to: "/services",
      icon: Layers,
      label: "Services",
      count: services.length,
      health: services.length ? servicesHealth : null,
    },
    { to: "/queues", icon: Inbox, label: "Queues", count: queues.length, health: queueHealth },
    { to: "/dlqs", icon: AlertTriangle, label: "DLQs", count: dlqs.length, health: dlqHealth },
    { to: "/exchanges", icon: Shuffle, label: "Exchanges", count: exchangesCount },
    { to: "/connections", icon: Cable, label: "Connections", count: connectionsCount },
    { to: "/nodes", icon: Server, label: "Nodes", count: nodesCount },
    { to: "/users", icon: User, label: "Users & policies" },
  ];

  return (
    <nav className="nav">
      {items.map(({ to, icon: I, label, count, health, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
        >
          <I size={14} />
          <span>{label}</span>
          {health && health !== "ok" ? (
            <span className={`nav-item-bullet ${health}`} />
          ) : count != null ? (
            <span className="nav-item-count">{count}</span>
          ) : null}
        </NavLink>
      ))}

      {pinned.length > 0 && (
        <>
          <div className="nav-section-label">Pinned</div>
          {pinned.map((q) => (
            <NavLink
              key={q.name}
              to={`/queues/${encodeURIComponent(q.vhost)}/${encodeURIComponent(q.name)}`}
              className="nav-item"
            >
              <HealthDot health={q.health} />
              <span
                style={{
                  fontFamily: "var(--font-mono)",
                  fontSize: 11,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {q.name}
              </span>
            </NavLink>
          ))}
        </>
      )}

      <div className="nav-vhost">
        {vhostOpen && (
          <div className="nav-vhost-menu">
            {[{ name: "*", description: "All vhosts" } as Vhost, ...vhosts].map((v) => (
              <button
                key={v.name}
                className={`nav-vhost-option ${v.name === vhost ? "active" : ""}`}
                onClick={() => {
                  onChangeVhost(v.name);
                  setVhostOpen(false);
                }}
              >
                <span>{v.name === "*" ? "all" : v.name}</span>
                {v.description && (
                  <span style={{ color: "var(--fg-3)", fontSize: 10 }}>
                    {v.description}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
        <div className="nav-vhost-label">Virtual host</div>
        <button
          type="button"
          className="nav-vhost-value"
          onClick={() => setVhostOpen((v) => !v)}
          style={{ width: "100%", textAlign: "left", color: "inherit" }}
        >
          <span>{vhost === "*" ? "all" : vhost}</span>
          <ChevronDown size={12} />
        </button>
      </div>

      <div
        style={{
          marginTop: "auto",
          padding: "8px 10px",
          fontSize: 10,
          color: "var(--fg-3)",
          fontFamily: "var(--font-mono)",
        }}
      >
        v{rabbitVersion}
      </div>
    </nav>
  );
};
