// Replay messages off a DLQ. Two modes:
//
//   read-only cluster  → "Replay plan" only. Shows what would happen,
//                        copyable curl, no execution.
//   allowMutations on  → "Replay plan" + Execute button (with confirm).
//                        Per-message progress + final summary.
//
// Always loads the plan first so the user sees what they're about to do.
// Defaults: 10 messages, publish-and-remove, strip exception headers, keep
// retry-count (we don't reset by default — it's debugging info).

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Copy,
  Loader2,
  PlayCircle,
  X,
  XCircle,
} from "lucide-react";
import { brokerApi } from "@/lib/api/broker";
import { fmtNum } from "@/lib/format";
import type { ReplayExecuteResult, ReplayPlan } from "@/lib/types";

interface Props {
  vhost: string;
  queueName: string;
  /** Maximum the user can request. Default 50; from the queue's `total`. */
  maxAvailable: number;
  allowMutations: boolean;
  /** Pre-set count and a "scope label" — e.g. "Replay 8231 messages in
   *  this group". When provided, the count input shows but is capped at
   *  the suggested value. */
  initialCount?: number;
  scopeLabel?: string;
  onClose: () => void;
}

type Phase = "loading-plan" | "plan-ready" | "confirming" | "executing" | "done" | "error";

export const ReplayModal = ({
  vhost,
  queueName,
  maxAvailable,
  allowMutations,
  initialCount = 10,
  scopeLabel,
  onClose,
}: Props) => {
  const [count, setCount] = useState(Math.min(initialCount, 50));
  const [mode, setMode] = useState<"publish-only" | "publish-and-remove">("publish-and-remove");
  const [resetRetryCount, setResetRetryCount] = useState(false);
  const [phase, setPhase] = useState<Phase>("loading-plan");
  const [plan, setPlan] = useState<ReplayPlan | null>(null);
  const [result, setResult] = useState<ReplayExecuteResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Confirm-by-typing-name guard for execute.
  const [confirmText, setConfirmText] = useState("");

  // Load plan when count changes (debounced minimal — small N).
  useEffect(() => {
    setPhase("loading-plan");
    setPlan(null);
    setError(null);
    let cancelled = false;
    brokerApi
      .replayPlan(vhost, queueName, count)
      .then((p) => {
        if (cancelled) return;
        setPlan(p);
        setPhase("plan-ready");
      })
      .catch((err) => {
        if (cancelled) return;
        setError((err as Error).message);
        setPhase("error");
      });
    return () => {
      cancelled = true;
    };
  }, [vhost, queueName, count]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && phase !== "executing") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, phase]);

  const execute = async () => {
    setPhase("executing");
    setError(null);
    try {
      const res = await brokerApi.replayExecute(vhost, queueName, {
        count,
        mode,
        stripExceptionHeaders: true,
        resetRetryCount,
      });
      setResult(res);
      setPhase("done");
    } catch (err) {
      setError((err as Error).message);
      setPhase("error");
    }
  };

  const copyCurl = () => {
    if (plan?.sampleCurl) navigator.clipboard?.writeText(plan.sampleCurl);
  };

  const ctaLabel = !allowMutations
    ? "Read-only cluster — execution disabled"
    : `Replay ${count} message${count === 1 ? "" : "s"}`;

  return (
    <div className="modal-backdrop" onClick={() => phase !== "executing" && onClose()}>
      <div
        className="modal modal-wide"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={`Replay messages from ${queueName}`}
      >
        <div className="modal-head">
          <div className="modal-title">
            Replay messages — <span className="mono" style={{ color: "var(--fg-1)" }}>{queueName}</span>
            {scopeLabel && (
              <span style={{ color: "var(--fg-3)", fontSize: 12, marginLeft: 8 }}>
                · {scopeLabel}
              </span>
            )}
          </div>
          <button
            className="icon-btn"
            onClick={onClose}
            disabled={phase === "executing"}
            aria-label="Close"
          >
            <X size={14} />
          </button>
        </div>

        <div className="modal-body">
          {/* Controls */}
          <div className="form-grid-2">
            <div className="form-row">
              <label className="form-label">Count</label>
              <input
                type="number"
                className="form-input mono"
                min={1}
                max={Math.min(50, maxAvailable)}
                value={count}
                onChange={(e) =>
                  setCount(Math.max(1, Math.min(50, Math.min(maxAvailable, Number(e.target.value)))))
                }
                disabled={phase === "executing"}
              />
              <div className="form-hint">
                up to {Math.min(50, maxAvailable)} per request · {fmtNum(maxAvailable)} available
              </div>
            </div>
            <div className="form-row">
              <label className="form-label">Mode</label>
              <div className="tweaks-seg" style={{ alignSelf: "flex-start" }}>
                <button
                  type="button"
                  className={mode === "publish-and-remove" ? "active" : ""}
                  onClick={() => setMode("publish-and-remove")}
                  disabled={phase === "executing" || !allowMutations}
                >
                  publish-and-remove
                </button>
                <button
                  type="button"
                  className={mode === "publish-only" ? "active" : ""}
                  onClick={() => setMode("publish-only")}
                  disabled={phase === "executing" || !allowMutations}
                >
                  publish-only
                </button>
              </div>
              <div className="form-hint">
                {mode === "publish-and-remove"
                  ? "Republish to original exchange and remove from this DLQ on success."
                  : "Republish to original exchange; messages stay on the DLQ. Useful for partial recovery testing."}
              </div>
            </div>
          </div>

          {allowMutations && (
            <label className="form-check">
              <input
                type="checkbox"
                checked={resetRetryCount}
                onChange={(e) => setResetRetryCount(e.target.checked)}
                disabled={phase === "executing"}
              />
              <span>
                Reset <code className="mono">retry-count</code> header to 0 (recommended after a fix
                deploy so consumers don't immediately re-fail).
              </span>
            </label>
          )}

          {/* Plan / progress / result */}
          {phase === "loading-plan" && (
            <div className="banner">
              <div className="banner-text">
                <Loader2 size={13} className="spin" /> peeking {count} message(s) and computing plan…
              </div>
            </div>
          )}

          {phase === "error" && (
            <div className="banner">
              <div className="banner-text">Error: {error}</div>
            </div>
          )}

          {plan && phase !== "loading-plan" && phase !== "error" && (
            <div className="replay-plan">
              <div className="replay-plan-summary">
                <div className="section-title">Plan</div>
                <div style={{ fontSize: 12, color: "var(--fg-1)", lineHeight: 1.6 }}>
                  {Object.entries(plan.destinationCounts).length === 1
                    ? `All ${plan.total} messages would re-publish to:`
                    : `${plan.total} messages spread across ${Object.entries(plan.destinationCounts).length} destinations:`}
                </div>
                <ul className="replay-plan-dests">
                  {Object.entries(plan.destinationCounts).map(([dest, n]) => (
                    <li key={dest}>
                      <span className="mono" style={{ color: "var(--accent)" }}>{dest}</span>
                      {" — "}
                      <b>{n}</b> message{n === 1 ? "" : "s"}
                    </li>
                  ))}
                </ul>
                {plan.undeliverable > 0 && (
                  <div className="banner warn" style={{ marginTop: 8 }}>
                    <div className="banner-text">
                      ⚠ {plan.undeliverable} message(s) have no <code className="mono">x-original-exchange</code>{" "}
                      header and would be skipped.
                    </div>
                  </div>
                )}
              </div>

              {plan.items.length > 0 && (
                <div className="replay-plan-items">
                  {plan.items.slice(0, 5).map((it) => (
                    <div key={it.index} className="replay-plan-item">
                      <div className="replay-plan-item-line">
                        <span className="mono" style={{ color: "var(--fg-3)", fontSize: 10 }}>
                          #{it.index}
                        </span>
                        <ArrowRight size={11} style={{ color: "var(--fg-3)" }} />
                        <span className="mono" style={{ color: "var(--accent)", fontSize: 11 }}>
                          {it.destinationExchange} → {it.destinationRoutingKey}
                        </span>
                        {it.reasonHint && (
                          <span style={{ color: "var(--fg-3)", fontSize: 11, fontFamily: "var(--font-mono)" }}>
                            · was: {it.reasonHint}
                          </span>
                        )}
                      </div>
                      <div className="replay-plan-item-payload mono">{it.payloadPreview}</div>
                    </div>
                  ))}
                  {plan.items.length > 5 && (
                    <div style={{ color: "var(--fg-3)", fontSize: 11, padding: "4px 0" }}>
                      …and {plan.items.length - 5} more.
                    </div>
                  )}
                </div>
              )}

              {plan.items.length > 0 && (
                <div className="replay-plan-headers">
                  <div className="form-label" style={{ marginBottom: 4 }}>
                    Headers handling
                  </div>
                  <div style={{ fontSize: 11, color: "var(--fg-2)", lineHeight: 1.55 }}>
                    Stripped:{" "}
                    {plan.items[0]?.strippedHeaders.length ? (
                      plan.items[0].strippedHeaders.map((h) => (
                        <code key={h} className="mono" style={{ background: "var(--bg-2)", marginRight: 4 }}>{h}</code>
                      ))
                    ) : (
                      <span className="muted">—</span>
                    )}
                    <br />
                    Kept:{" "}
                    {plan.items[0]?.keptHeaders.length ? (
                      plan.items[0].keptHeaders.map((h) => (
                        <code key={h} className="mono" style={{ background: "var(--bg-2)", marginRight: 4 }}>{h}</code>
                      ))
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </div>
                </div>
              )}

              {/* Read-only path: copyable curl */}
              {!allowMutations && plan.sampleCurl && (
                <div>
                  <div className="form-label" style={{ marginBottom: 4 }}>
                    Or run it manually (head message)
                  </div>
                  <pre
                    className="code"
                    style={{ fontSize: 11, padding: 10, lineHeight: 1.5, maxHeight: 180 }}
                  >
                    {plan.sampleCurl}
                  </pre>
                  <button className="btn sm" onClick={copyCurl} style={{ marginTop: 6 }}>
                    <Copy size={12} /> Copy
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Confirm-typing guard */}
          {phase === "confirming" && plan && (
            <div className="banner warn">
              <div className="banner-text">
                Type <b className="mono">{queueName}</b> to confirm replaying {count} message
                {count === 1 ? "" : "s"} (
                {mode === "publish-and-remove" ? "and removing them from this DLQ" : "leaving them on the DLQ"}
                ):
                <input
                  type="text"
                  className="form-input mono"
                  style={{ marginTop: 8 }}
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  autoFocus
                />
              </div>
            </div>
          )}

          {phase === "done" && result && (
            <div className={`banner ${result.failures.length === 0 ? "" : "warn"}`}>
              <div className="banner-text">
                {result.failures.length === 0 ? (
                  <>
                    <CheckCircle2 size={13} style={{ color: "var(--ok)", verticalAlign: "middle" }} />{" "}
                    Replayed <b>{result.published}</b> · removed <b>{result.removed}</b> from DLQ.
                  </>
                ) : (
                  <>
                    <AlertTriangle size={13} style={{ color: "var(--warn)", verticalAlign: "middle" }} />{" "}
                    Replayed <b>{result.published}</b>, removed <b>{result.removed}</b>, failed at message #
                    {result.failures[0]?.index}: <code className="mono">{result.failures[0]?.error}</code>
                  </>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="modal-foot">
          <button className="btn" onClick={onClose} disabled={phase === "executing"}>
            {phase === "done" ? "Close" : "Cancel"}
          </button>
          {phase === "plan-ready" && (
            <button
              className="btn primary"
              onClick={() => setPhase("confirming")}
              disabled={!allowMutations || !plan || plan.total === 0}
              title={!allowMutations ? "This cluster is read-only" : undefined}
            >
              <PlayCircle size={13} /> {ctaLabel}
            </button>
          )}
          {phase === "confirming" && (
            <button
              className="btn primary"
              onClick={execute}
              disabled={confirmText.trim() !== queueName}
            >
              <PlayCircle size={13} /> Confirm replay
            </button>
          )}
          {phase === "executing" && (
            <button className="btn primary" disabled>
              <Loader2 size={13} className="spin" /> Replaying…
            </button>
          )}
          {phase === "error" && plan == null && (
            <button className="btn" onClick={() => setCount((c) => c)}>
              Retry plan
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
