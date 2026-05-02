import type {
  AppMeta,
  Binding,
  Connection,
  ErrorGroupsResult,
  Exchange,
  MessagePeek,
  NodeInfo,
  Overview,
  Queue,
  ReplayExecuteRequest,
  ReplayExecuteResult,
  ReplayPlan,
  Vhost,
} from "@/lib/types";

const json = async <T,>(res: Response): Promise<T> => {
  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText);
    throw new Error(`${res.status}: ${text || res.statusText}`);
  }
  return (await res.json()) as T;
};

export const brokerApi = {
  meta: (signal?: AbortSignal) => fetch("/api/_meta", { signal }).then(json<AppMeta>),

  overview: (signal?: AbortSignal) =>
    fetch("/api/broker/overview", { signal }).then(json<Overview>),

  vhosts: (signal?: AbortSignal) =>
    fetch("/api/broker/vhosts", { signal }).then(json<Vhost[]>),

  queues: (vhost?: string, signal?: AbortSignal) => {
    const qs = vhost && vhost !== "*" ? `?vhost=${encodeURIComponent(vhost)}` : "";
    return fetch(`/api/broker/queues${qs}`, { signal }).then(json<Queue[]>);
  },

  queue: (vhost: string, name: string, signal?: AbortSignal) =>
    fetch(
      `/api/broker/queues/${encodeURIComponent(vhost)}/${encodeURIComponent(name)}`,
      { signal }
    ).then(json<Queue>),

  bindings: (vhost: string, name: string, signal?: AbortSignal) =>
    fetch(
      `/api/broker/queues/${encodeURIComponent(vhost)}/${encodeURIComponent(name)}/bindings`,
      { signal }
    ).then(json<Binding[]>),

  peek: (vhost: string, name: string, count = 5, signal?: AbortSignal) =>
    fetch(
      `/api/broker/queues/${encodeURIComponent(vhost)}/${encodeURIComponent(name)}/peek`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ count }),
        signal,
      }
    ).then(json<MessagePeek[]>),

  errorGroups: (vhost: string, name: string, count = 50, signal?: AbortSignal) =>
    fetch(
      `/api/broker/queues/${encodeURIComponent(vhost)}/${encodeURIComponent(name)}/error-groups`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ count }),
        signal,
      }
    ).then(json<ErrorGroupsResult>),

  replayPlan: (vhost: string, name: string, count = 10, signal?: AbortSignal) =>
    fetch(
      `/api/broker/queues/${encodeURIComponent(vhost)}/${encodeURIComponent(name)}/replay-plan`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ count }),
        signal,
      }
    ).then(json<ReplayPlan>),

  replayExecute: (vhost: string, name: string, req: ReplayExecuteRequest) =>
    fetch(
      `/api/broker/queues/${encodeURIComponent(vhost)}/${encodeURIComponent(name)}/replay`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(req),
      }
    ).then(json<ReplayExecuteResult>),

  exchanges: (signal?: AbortSignal) =>
    fetch("/api/broker/exchanges", { signal }).then(json<Exchange[]>),

  connections: (signal?: AbortSignal) =>
    fetch("/api/broker/connections", { signal }).then(json<Connection[]>),

  nodes: (signal?: AbortSignal) =>
    fetch("/api/broker/nodes", { signal }).then(json<NodeInfo[]>),

  purge: (vhost: string, name: string) =>
    fetch(
      `/api/broker/queues/${encodeURIComponent(vhost)}/${encodeURIComponent(name)}/contents`,
      { method: "DELETE" }
    ).then(json<{ ok: boolean }>),

  deleteQueue: (vhost: string, name: string) =>
    fetch(
      `/api/broker/queues/${encodeURIComponent(vhost)}/${encodeURIComponent(name)}`,
      { method: "DELETE" }
    ).then(json<{ ok: boolean }>),
};
