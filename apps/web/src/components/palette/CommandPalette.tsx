import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import {
  Cable,
  Inbox,
  LayoutDashboard,
  Search,
  Server,
  Shuffle,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { HealthDot } from "@/components/atoms/HealthDot";
import { useExchanges, useQueues } from "@/lib/hooks/useBrokerQueries";
import { fmtNum } from "@/lib/format";

interface Props {
  onClose: () => void;
}

interface Item {
  kind: "queue" | "exchange" | "nav";
  label: string;
  meta?: string;
  icon: LucideIcon | "queue-dot";
  health?: "ok" | "warn" | "critical";
  to: string;
}

const navItems: Item[] = [
  { kind: "nav", label: "Go to Overview", to: "/", icon: LayoutDashboard },
  { kind: "nav", label: "Go to Queues", to: "/queues", icon: Inbox },
  { kind: "nav", label: "Go to Exchanges", to: "/exchanges", icon: Shuffle },
  { kind: "nav", label: "Go to Connections", to: "/connections", icon: Cable },
  { kind: "nav", label: "Go to Nodes", to: "/nodes", icon: Server },
];

const Highlight = ({ text, q }: { text: string; q: string }): ReactNode => {
  if (!q) return text;
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return text;
  return (
    <>
      {text.slice(0, i)}
      <b>{text.slice(i, i + q.length)}</b>
      {text.slice(i + q.length)}
    </>
  );
};

export const CommandPalette = ({ onClose }: Props) => {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const { data: queues = [] } = useQueues();
  const { data: exchanges = [] } = useExchanges();

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const lower = q.toLowerCase();
  const items: Item[] = useMemo(() => {
    const queueMatches: Item[] = queues
      .filter((qu) => qu.name.toLowerCase().includes(lower))
      .slice(0, 5)
      .map((qu) => ({
        kind: "queue",
        label: qu.name,
        meta: `${qu.vhost} · ${fmtNum(qu.total)} msgs · ${qu.consumers} cons`,
        icon: "queue-dot",
        health: qu.health,
        to: `/queues/${encodeURIComponent(qu.vhost)}/${encodeURIComponent(qu.name)}`,
      }));
    const exchangeMatches: Item[] = exchanges
      .filter((x) => x.name.toLowerCase().includes(lower))
      .slice(0, 3)
      .map((x) => ({
        kind: "exchange",
        label: x.name || "(default)",
        meta: x.type,
        icon: Shuffle,
        to: "/exchanges",
      }));
    const navMatches = navItems.filter((n) => n.label.toLowerCase().includes(lower));
    return [...queueMatches, ...exchangeMatches, ...navMatches];
  }, [queues, exchanges, lower]);

  useEffect(() => {
    setActiveIdx(0);
  }, [q]);

  const exec = (it: Item) => {
    navigate(it.to);
    onClose();
  };

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) => Math.min(items.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter") {
      const it = items[activeIdx];
      if (it) exec(it);
    } else if (e.key === "Escape") {
      onClose();
    }
  };

  // Group display
  const queueItems = items.filter((i) => i.kind === "queue");
  const exchangeItems = items.filter((i) => i.kind === "exchange");
  const navMatches = items.filter((i) => i.kind === "nav");

  let counter = 0;
  const renderItem = (it: Item) => {
    const idx = counter++;
    const Icon = it.icon === "queue-dot" ? null : it.icon;
    return (
      <button
        key={`${it.kind}:${it.to}`}
        className={`palette-item ${idx === activeIdx ? "active" : ""}`}
        onClick={() => exec(it)}
        onMouseEnter={() => setActiveIdx(idx)}
      >
        {Icon ? (
          <Icon size={14} className="palette-item-icon" />
        ) : (
          <HealthDot health={it.health} />
        )}
        <span className={`palette-item-name ${it.kind === "queue" || it.kind === "exchange" ? "mono" : ""}`}>
          <Highlight text={it.label} q={q} />
        </span>
        {it.meta && <span className="palette-item-meta">{it.meta}</span>}
      </button>
    );
  };

  return (
    <div className="palette-backdrop" onClick={onClose}>
      <div className="palette" onClick={(e) => e.stopPropagation()}>
        <div className="palette-input-row">
          <Search size={16} />
          <input
            ref={inputRef}
            className="palette-input"
            placeholder="Search queues, exchanges, pages…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKey}
          />
          <span className="palette-mode">search</span>
        </div>
        <div className="palette-results">
          {queueItems.length > 0 && (
            <>
              <div className="palette-section-label">Queues</div>
              {queueItems.map(renderItem)}
            </>
          )}
          {exchangeItems.length > 0 && (
            <>
              <div className="palette-section-label">Exchanges</div>
              {exchangeItems.map(renderItem)}
            </>
          )}
          {navMatches.length > 0 && (
            <>
              <div className="palette-section-label">Navigate</div>
              {navMatches.map(renderItem)}
            </>
          )}
          {q && items.length === 0 && (
            <div className="empty">No matches.</div>
          )}
        </div>
        <div className="palette-foot">
          <span>
            <kbd>↑↓</kbd> navigate
          </span>
          <span>
            <kbd>↵</kbd> select
          </span>
          <span>
            <kbd>esc</kbd> close
          </span>
        </div>
      </div>
    </div>
  );
};
