import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, X, XCircle } from "lucide-react";
import { clusterApi } from "@/lib/api/clusters";
import { useCreateCluster, useUpdateCluster } from "@/lib/hooks/useClusters";
import type { Cluster, ClusterTestResult } from "@/lib/types";

interface Props {
  mode: "create" | "edit";
  cluster?: Cluster;
  onClose: () => void;
  onSaved?: (c: Cluster) => void;
}

interface FormState {
  name: string;
  url: string;
  user: string;
  pass: string;
  defaultVhost: string;
  activate: boolean;
  allowMutations: boolean;
  traceUrlTemplate: string;
}

// Common tracing-tool URL templates. Picking one prefills the field; the
// user can edit before saving. `{trace}` is substituted by the trace id
// extracted from message headers.
const TRACE_PRESETS: Array<{ name: string; template: string }> = [
  { name: "Datadog", template: "https://app.datadoghq.com/apm/trace/{trace}" },
  { name: "Sentry", template: "https://YOUR_ORG.sentry.io/performance/trace/{trace}/" },
  { name: "Honeycomb", template: "https://ui.honeycomb.io/YOUR_TEAM/datasets/YOUR_DATASET/trace?trace_id={trace}" },
  { name: "Jaeger", template: "https://YOUR_JAEGER/trace/{trace}" },
  { name: "Grafana Tempo", template: "https://YOUR_GRAFANA/explore?...{trace}" },
];

const initial = (cluster?: Cluster): FormState => ({
  name: cluster?.name ?? "",
  url: cluster?.url ?? "http://localhost:15672",
  user: cluster?.user ?? "guest",
  pass: "",
  defaultVhost: cluster?.defaultVhost ?? "",
  activate: cluster ? cluster.isActive : true,
  // Read-only is the safe default — must be explicitly opted in.
  allowMutations: cluster?.allowMutations === true,
  traceUrlTemplate: cluster?.traceUrlTemplate ?? "",
});

export const ClusterFormModal = ({ mode, cluster, onClose, onSaved }: Props) => {
  const [form, setForm] = useState<FormState>(initial(cluster));
  const [test, setTest] = useState<{ state: "idle" | "testing" | "done"; result?: ClusterTestResult }>({
    state: "idle",
  });
  const [submitError, setSubmitError] = useState<string | null>(null);
  const create = useCreateCluster();
  const update = useUpdateCluster();
  const saving = create.isPending || update.isPending;

  // Esc closes.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) =>
    setForm((s) => ({ ...s, [k]: v }));

  const canTest = !!form.url && !!form.user;
  const canSave = !!form.name.trim() && canTest;

  const runTest = async () => {
    setTest({ state: "testing" });
    try {
      const result = await clusterApi.testNew({
        url: form.url,
        user: form.user,
        pass: form.pass,
      });
      setTest({ state: "done", result });
    } catch (err) {
      setTest({ state: "done", result: { ok: false, error: (err as Error).message } });
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    try {
      if (mode === "create") {
        const created = await create.mutateAsync({
          name: form.name,
          url: form.url,
          user: form.user,
          pass: form.pass,
          defaultVhost: form.defaultVhost || undefined,
          activate: form.activate,
          allowMutations: form.allowMutations,
          traceUrlTemplate: form.traceUrlTemplate || undefined,
        });
        onSaved?.(created);
        onClose();
      } else if (cluster) {
        const patch: Partial<FormState> = {
          name: form.name,
          url: form.url,
          user: form.user,
          defaultVhost: form.defaultVhost,
          allowMutations: form.allowMutations,
          traceUrlTemplate: form.traceUrlTemplate,
        };
        // Only send password if it was changed.
        if (form.pass) (patch as FormState).pass = form.pass;
        const updated = await update.mutateAsync({ id: cluster.id, patch });
        onSaved?.(updated);
        onClose();
      }
    } catch (err) {
      setSubmitError((err as Error).message);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={mode === "create" ? "Add cluster" : `Edit cluster ${cluster?.name}`}
      >
        <form onSubmit={submit}>
          <div className="modal-head">
            <div className="modal-title">
              {mode === "create" ? "Add cluster" : `Edit ${cluster?.name}`}
            </div>
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
              <X size={14} />
            </button>
          </div>

          <div className="modal-body">
            <FormRow label="Name" hint="Shown in the topbar dropdown.">
              <input
                className="form-input"
                value={form.name}
                placeholder="prod-eu-1"
                onChange={(e) => set("name", e.target.value)}
                autoFocus
              />
            </FormRow>

            <FormRow label="Management URL" hint="The HTTP management endpoint, e.g. http://broker.internal:15672">
              <input
                className="form-input mono"
                value={form.url}
                placeholder="http://localhost:15672"
                onChange={(e) => set("url", e.target.value)}
              />
            </FormRow>

            <div className="form-grid-2">
              <FormRow label="User">
                <input
                  className="form-input mono"
                  value={form.user}
                  onChange={(e) => set("user", e.target.value)}
                />
              </FormRow>
              <FormRow
                label="Password"
                hint={
                  mode === "edit" && cluster?.hasPassword
                    ? "Leave blank to keep existing."
                    : undefined
                }
              >
                <input
                  className="form-input mono"
                  type="password"
                  value={form.pass}
                  placeholder={mode === "edit" && cluster?.hasPassword ? "•••••••" : ""}
                  onChange={(e) => set("pass", e.target.value)}
                />
              </FormRow>
            </div>

            <FormRow label="Default vhost" hint="Optional. Pre-selects this vhost when you switch to this cluster.">
              <input
                className="form-input mono"
                value={form.defaultVhost}
                placeholder="/"
                onChange={(e) => set("defaultVhost", e.target.value)}
              />
            </FormRow>

            {mode === "create" && (
              <label className="form-check">
                <input
                  type="checkbox"
                  checked={form.activate}
                  onChange={(e) => set("activate", e.target.checked)}
                />
                <span>Make this the active cluster</span>
              </label>
            )}

            <div className="form-row">
              <label className="form-check" style={{ alignItems: "flex-start" }}>
                <input
                  type="checkbox"
                  checked={form.allowMutations}
                  onChange={(e) => set("allowMutations", e.target.checked)}
                  style={{ marginTop: 3 }}
                />
                <span>
                  <b>Allow broker mutations</b> (purge, delete, replay)
                  <div className="form-hint" style={{ marginTop: 3 }}>
                    Off by default. When off, the server blocks all destructive operations at the
                    proxy layer and hides their UI. Leave off for production clusters; turn on
                    only on dev/staging where mutations are intentional. Peeking messages is
                    always allowed (it doesn't consume; it does increment the redelivered
                    counter as a side effect).
                  </div>
                </span>
              </label>
            </div>

            <FormRow
              label="Trace deeplink template"
              hint={
                "When a trace ID is found in a message header (traceparent / x-b3-traceid / x-datadog-trace-id / x-amzn-trace-id), the inspector renders a clickable pill. Use {trace} as the substitution placeholder."
              }
            >
              <input
                className="form-input mono"
                value={form.traceUrlTemplate}
                placeholder="https://app.datadoghq.com/apm/trace/{trace}"
                onChange={(e) => set("traceUrlTemplate", e.target.value)}
              />
              <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap" }}>
                {TRACE_PRESETS.map((p) => (
                  <button
                    type="button"
                    key={p.name}
                    className="filter-chip"
                    onClick={() => set("traceUrlTemplate", p.template)}
                  >
                    {p.name}
                  </button>
                ))}
                {form.traceUrlTemplate && (
                  <button
                    type="button"
                    className="filter-chip"
                    onClick={() => set("traceUrlTemplate", "")}
                  >
                    clear
                  </button>
                )}
              </div>
            </FormRow>

            <div className="form-test-row">
              <button
                type="button"
                className="btn"
                onClick={runTest}
                disabled={!canTest || test.state === "testing"}
              >
                {test.state === "testing" ? (
                  <>
                    <Loader2 size={13} className="spin" /> Testing…
                  </>
                ) : (
                  "Test connection"
                )}
              </button>
              {test.state === "done" && test.result && <TestResultPill result={test.result} />}
            </div>

            {submitError && (
              <div className="banner">
                <div className="banner-text">{submitError}</div>
              </div>
            )}
          </div>

          <div className="modal-foot">
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn primary" disabled={!canSave || saving}>
              {saving ? "Saving…" : mode === "create" ? "Add cluster" : "Save changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

const FormRow = ({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) => (
  <div className="form-row">
    <label className="form-label">{label}</label>
    {children}
    {hint && <div className="form-hint">{hint}</div>}
  </div>
);

const TestResultPill = ({ result }: { result: ClusterTestResult }) => {
  if (result.ok) {
    return (
      <div className="test-result ok">
        <CheckCircle2 size={13} />
        <span>
          Connected{result.rabbitVersion ? ` · RabbitMQ ${result.rabbitVersion}` : ""}
          {result.clusterName ? ` · ${result.clusterName}` : ""}
        </span>
      </div>
    );
  }
  return (
    <div className="test-result err">
      <XCircle size={13} />
      <span>{result.error ?? "Connection failed"}</span>
    </div>
  );
};
