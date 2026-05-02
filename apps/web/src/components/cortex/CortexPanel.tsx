import { useEffect, useRef, useState } from "react";
import { AlertTriangle, BookOpen, Sparkles, X } from "lucide-react";
import { Pill } from "@/components/atoms/Pill";
import { analyzeStream } from "@/lib/api/cortex";
import type { CortexContext, Insight } from "@/lib/types";

interface Props {
  context: CortexContext;
  onClose: () => void;
}

const ctxKey = (c: CortexContext): string => {
  switch (c.kind) {
    case "queue": {
      const q = c.payload as { vhost?: string; name?: string } | undefined;
      return `queue:${q?.vhost ?? ""}/${q?.name ?? ""}`;
    }
    case "message": {
      const m = c.payload as { properties?: { messageId?: string } } | undefined;
      return `msg:${m?.properties?.messageId ?? ""}`;
    }
    case "cluster":
      return "cluster";
  }
};

export const CortexPanel = ({ context, onClose }: Props) => {
  const [insights, setInsights] = useState<Insight[]>([]);
  const [running, setRunning] = useState(false);
  const [meta, setMeta] = useState<{ stub?: boolean; model?: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setInsights([]);
    setError(null);
    setMeta(null);
    setRunning(true);
    analyzeStream({
      context,
      signal: ctrl.signal,
      onStart: setMeta,
      onInsight: (ins) => setInsights((prev) => [...prev, ins]),
      onError: setError,
      onDone: () => setRunning(false),
    }).catch(() => setRunning(false));
    return () => ctrl.abort();
    // ctxKey collapses identity changes that shouldn't re-trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctxKey(context)]);

  return (
    <aside className="cortex">
      <div className="cortex-head">
        <div className="cortex-head-title">
          <Sparkles size={15} />
          Cortex
          <Pill kind="ai" withDot>
            {meta?.stub ? "stub" : running ? "live" : "ready"}
          </Pill>
        </div>
        <button className="icon-btn" onClick={onClose} title="Hide Cortex">
          <X size={14} />
        </button>
      </div>

      <div className="cortex-tabs">
        <span className="cortex-tab active">insights</span>
        <span style={{ marginLeft: "auto", padding: "5px 4px", fontSize: 10, color: "var(--fg-3)" }}>
          {context.kind}
        </span>
      </div>

      <div className="cortex-body">
        {error && (
          <div className="banner">
            <div className="banner-text">Cortex error: {error}</div>
          </div>
        )}

        {running && insights.length === 0 && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              color: "var(--fg-2)",
              fontSize: 12,
              padding: "20px 6px",
              justifyContent: "center",
            }}
          >
            <span className="cortex-thinking-dots">
              <span />
              <span />
              <span />
            </span>
            Cortex is thinking…
          </div>
        )}

        {!running && insights.length === 0 && !error && (
          <div className="muted" style={{ fontSize: 12, textAlign: "center", padding: "30px 10px" }}>
            <Sparkles size={20} />
            <div style={{ marginTop: 10 }}>No issues detected.</div>
            <div style={{ marginTop: 4, fontSize: 11 }}>The view looks healthy.</div>
          </div>
        )}

        {insights.map((ins, i) => (
          <div
            key={i}
            className={`insight ${ins.level === "crit" ? "crit" : ins.level === "warn" ? "warn" : ""}`}
          >
            <div
              className="insight-head"
              style={{
                color:
                  ins.level === "crit"
                    ? "var(--crit)"
                    : ins.level === "warn"
                    ? "var(--warn)"
                    : "var(--ai)",
              }}
            >
              {ins.level === "crit" || ins.level === "warn" ? (
                <AlertTriangle size={14} />
              ) : (
                <BookOpen size={14} />
              )}
              <span style={{ color: "var(--fg)" }}>{ins.title}</span>
              {ins.level !== "info" && <Pill kind={ins.level}>{ins.level}</Pill>}
            </div>
            <div className="insight-body" dangerouslySetInnerHTML={{ __html: ins.body }} />
            {ins.code && (
              <pre className="code" style={{ margin: "0 12px 12px" }}>
                {ins.code}
              </pre>
            )}
          </div>
        ))}
      </div>
    </aside>
  );
};
