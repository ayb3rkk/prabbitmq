import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, ArrowRight, X, Zap } from "lucide-react";
import type { Anomaly } from "@/lib/hooks/useAnomalyDetector";

export interface ToastItem extends Anomaly {}

interface Props {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
  /** Called with queueName when "View" is clicked. */
}

const TOAST_TTL_MS = 8_000;
const MAX_VISIBLE = 4;

export const ToastStack = ({ toasts, onDismiss }: Props) => {
  const navigate = useNavigate();

  // Per-toast auto-dismiss timers.
  useEffect(() => {
    const timers = toasts.slice(0, MAX_VISIBLE).map((t) =>
      setTimeout(() => onDismiss(t.id), TOAST_TTL_MS)
    );
    return () => timers.forEach(clearTimeout);
  }, [toasts, onDismiss]);

  if (toasts.length === 0) return null;
  const visible = toasts.slice(0, MAX_VISIBLE);

  return (
    <div className="toast-stack" aria-live="polite">
      {visible.map((t) => (
        <div key={t.id} className={`toast anomaly anomaly-${t.level}`}>
          <span
            className={`toast-icon ${t.level === "crit" ? "crit" : "warn"}`}
            aria-hidden
          >
            {t.kind === "rate_spike" ? <Zap size={13} /> : <AlertTriangle size={13} />}
          </span>
          <div className="toast-body">
            <div className="toast-title mono">{t.title}</div>
            <div className="toast-detail">{t.detail}</div>
          </div>
          <button
            className="btn sm"
            onClick={() => {
              navigate(
                `/queues/${encodeURIComponent(t.vhost)}/${encodeURIComponent(t.queueName)}`
              );
              onDismiss(t.id);
            }}
          >
            View <ArrowRight size={11} />
          </button>
          <button
            className="icon-btn toast-dismiss"
            aria-label="Dismiss"
            onClick={() => onDismiss(t.id)}
          >
            <X size={12} />
          </button>
        </div>
      ))}
    </div>
  );
};
