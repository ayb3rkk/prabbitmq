import { useEffect, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  Copy,
  Download,
  ExternalLink,
  Send,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { Pill } from "@/components/atoms/Pill";
import { useHotkey } from "@/lib/hooks/useHotkey";
import { useActiveCluster } from "@/lib/hooks/useClusters";
import { renderJSON } from "@/lib/json";
import { analyzeStream } from "@/lib/api/cortex";
import {
  buildTraceUrl,
  extractTrace,
  isJavaFqcn,
  shortenFqcn,
  SPRING_TYPE_HEADER_NAMES,
} from "@/lib/trace";
import type { Insight, MessagePeek } from "@/lib/types";

interface Props {
  message: MessagePeek;
  onClose: () => void;
}

type Tab = "payload" | "headers" | "properties" | "ai";

export const MessageDrawer = ({ message, onClose }: Props) => {
  const [tab, setTab] = useState<Tab>("payload");
  const [aiInsights, setAiInsights] = useState<Insight[]>([]);
  const [aiAnalyzing, setAiAnalyzing] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const active = useActiveCluster();
  const allowMutations = active?.allowMutations === true;
  const trace = extractTrace(message.headers);
  const traceUrl = trace ? buildTraceUrl(active?.traceUrlTemplate, trace.traceId) : null;

  useHotkey({ combo: "esc", onTrigger: onClose });

  const runAI = () => {
    setAiAnalyzing(true);
    setAiError(null);
    setAiInsights([]);
    setTab("ai");
    const ctrl = new AbortController();
    analyzeStream({
      context: { kind: "message", payload: message },
      intent: "schema-check",
      signal: ctrl.signal,
      onInsight: (ins) => setAiInsights((prev) => [...prev, ins]),
      onError: (err) => setAiError(err),
      onDone: () => setAiAnalyzing(false),
    }).catch(() => {
      setAiAnalyzing(false);
    });
    return () => ctrl.abort();
  };

  // Auto-run when the AI tab is opened the first time.
  useEffect(() => {
    if (tab === "ai" && !aiAnalyzing && aiInsights.length === 0 && !aiError) {
      runAI();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  return (
    <>
      <div className="drawer-backdrop" onClick={onClose} />
      <div className="drawer" role="dialog" aria-label="Message inspector">
        <div className="drawer-head">
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize: 11,
                fontFamily: "var(--font-mono)",
                color: "var(--fg-2)",
                display: "flex",
                alignItems: "center",
                gap: 6,
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {message.queue} · {message.routingKey}
              {message.redelivered && (
                <Pill kind="warn">redelivered</Pill>
              )}
            </div>
            <div
              style={{
                fontFamily: "var(--font-mono)",
                fontSize: 14,
                marginTop: 2,
                display: "flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              {message.properties.messageId}
              {trace &&
                (traceUrl ? (
                  <a
                    href={traceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="trace-pill"
                    title={`${trace.source}: ${trace.traceId}`}
                  >
                    <ExternalLink size={10} /> trace
                  </a>
                ) : (
                  <span
                    className="trace-pill trace-pill-disabled"
                    title={`Trace ID found in ${trace.source} but no traceUrlTemplate set on this cluster`}
                  >
                    trace
                  </span>
                ))}
            </div>
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <button className="btn ai sm" onClick={runAI} disabled={aiAnalyzing}>
              <Sparkles size={13} /> {aiAnalyzing ? "Analyzing…" : "Analyze with Cortex"}
            </button>
            <button className="btn sm">
              <Copy size={13} /> Copy
            </button>
            <button className="btn sm" onClick={onClose} title="Close">
              <X size={13} />
            </button>
          </div>
        </div>

        <div className="drawer-tabs">
          {(["payload", "headers", "properties", "ai"] as Tab[]).map((t) => (
            <button
              key={t}
              className={`drawer-tab ${tab === t ? "active" : ""}`}
              onClick={() => setTab(t)}
            >
              {t === "ai" ? (
                <>
                  <Sparkles size={12} /> AI
                </>
              ) : (
                t
              )}
            </button>
          ))}
        </div>

        <div className="drawer-body">
          {tab === "payload" && (
            <>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: 10,
                }}
              >
                <span
                  style={{
                    fontSize: 11,
                    color: "var(--fg-2)",
                    fontFamily: "var(--font-mono)",
                  }}
                >
                  {message.properties.contentType ?? "—"} · {message.payloadBytes} bytes
                </span>
                <div style={{ display: "flex", gap: 6 }}>
                  {allowMutations && (
                    <button className="btn sm">
                      <Download size={13} /> Save
                    </button>
                  )}
                  <button
                    className="btn sm"
                    onClick={() =>
                      navigator.clipboard?.writeText(JSON.stringify(message.payload, null, 2))
                    }
                  >
                    <Copy size={13} /> Copy JSON
                  </button>
                </div>
              </div>
              <pre className="code">{renderJSON(message.payload)}</pre>
            </>
          )}
          {tab === "headers" && (
            <HeadersView headers={message.headers} traceUrlTemplate={active?.traceUrlTemplate} />
          )}
          {tab === "properties" && (
            <dl className="kv-grid">
              {Object.entries(message.properties).map(([k, v]) => (
                <DrawerKV key={k} k={k} v={v} />
              ))}
            </dl>
          )}
          {tab === "ai" && (
            <div>
              {aiAnalyzing && aiInsights.length === 0 && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    color: "var(--fg-2)",
                    padding: 30,
                    justifyContent: "center",
                  }}
                >
                  <span className="cortex-thinking-dots">
                    <span />
                    <span />
                    <span />
                  </span>
                  Cortex is analyzing the payload…
                </div>
              )}
              {aiError && (
                <div className="banner">
                  <div className="banner-text">Cortex error: {aiError}</div>
                  <button className="btn sm" onClick={runAI}>
                    Retry
                  </button>
                </div>
              )}
              {aiInsights.map((ins, i) => (
                <div
                  key={i}
                  className={`insight ${ins.level === "crit" ? "crit" : ins.level === "warn" ? "warn" : ""}`}
                  style={{ marginBottom: 10 }}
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
                  </div>
                  <div
                    className="insight-body"
                    dangerouslySetInnerHTML={{ __html: ins.body }}
                  />
                  {ins.code && (
                    <pre className="code" style={{ margin: "0 12px 12px" }}>
                      {ins.code}
                    </pre>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {allowMutations ? (
          <div className="drawer-foot">
            <button className="btn">
              <Copy size={13} /> Republish
            </button>
            <button className="btn">
              <Send size={13} /> Move to…
            </button>
            <button className="btn danger">
              <Trash2 size={13} /> Nack &amp; DLX
            </button>
          </div>
        ) : (
          <div className="drawer-foot drawer-foot-readonly">
            <span style={{ color: "var(--fg-3)", fontSize: 11, fontFamily: "var(--font-mono)" }}>
              read-only cluster · republish / move / nack are disabled
            </span>
          </div>
        )}
      </div>
    </>
  );
};

const DrawerKV = ({ k, v }: { k: string; v: unknown }) => {
  let display: string;
  if (k === "timestamp" && typeof v === "number") display = new Date(v).toISOString();
  else if (v == null) display = "—";
  else display = String(v);
  return (
    <>
      <dt>{k}</dt>
      <dd>{display}</dd>
    </>
  );
};

// Pretty headers view: kv-grid with two affordances over the raw JSON dump:
//   1. Trace IDs (traceparent / x-b3 / x-datadog / x-amzn) become a clickable
//      pill that opens the cluster's traceUrlTemplate.
//   2. Java FQCNs (especially Spring's __TypeId__ family) render as the
//      short class name with the full path in the tooltip.
const HeadersView = ({
  headers,
  traceUrlTemplate,
}: {
  headers: Record<string, unknown>;
  traceUrlTemplate?: string;
}) => {
  const trace = extractTrace(headers);
  const entries = Object.entries(headers);
  if (entries.length === 0) {
    return <div className="empty">No headers.</div>;
  }
  return (
    <dl className="kv-grid">
      {entries.map(([k, v]) => (
        <HeaderRow
          key={k}
          k={k}
          v={v}
          isTraceField={trace?.source === k}
          traceId={trace?.source === k ? trace.traceId : undefined}
          traceUrlTemplate={traceUrlTemplate}
        />
      ))}
    </dl>
  );
};

const HeaderRow = ({
  k,
  v,
  isTraceField,
  traceId,
  traceUrlTemplate,
}: {
  k: string;
  v: unknown;
  isTraceField?: boolean;
  traceId?: string;
  traceUrlTemplate?: string;
}) => {
  const lower = k.toLowerCase();
  const valueStr = typeof v === "string" || typeof v === "number" ? String(v) : JSON.stringify(v);

  // Spring __TypeId__ et al, or any header value that's a Java FQCN.
  const isType = SPRING_TYPE_HEADER_NAMES.has(lower) || (typeof v === "string" && isJavaFqcn(v));
  if (isType && typeof v === "string" && isJavaFqcn(v)) {
    return (
      <>
        <dt>{k}</dt>
        <dd>
          <span
            className="type-pill mono"
            title={v}
          >
            {shortenFqcn(v)}
          </span>
          <span style={{ color: "var(--fg-3)", fontSize: 10, marginLeft: 6 }}>{v}</span>
        </dd>
      </>
    );
  }

  if (isTraceField && traceId) {
    const url = buildTraceUrl(traceUrlTemplate, traceId);
    return (
      <>
        <dt>{k}</dt>
        <dd style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span className="mono" style={{ wordBreak: "break-all" }}>{valueStr}</span>
          {url ? (
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="trace-pill"
              title="Open in your tracing tool"
            >
              <ExternalLink size={10} /> open trace
            </a>
          ) : (
            <span
              className="trace-pill trace-pill-disabled"
              title="Set traceUrlTemplate on this cluster to enable deeplinks"
            >
              trace detected
            </span>
          )}
        </dd>
      </>
    );
  }

  return (
    <>
      <dt>{k}</dt>
      <dd className="mono">{valueStr}</dd>
    </>
  );
};
