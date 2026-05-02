import type { FastifyInstance, FastifyReply } from "fastify";
import { clusterStore, type StoredCluster } from "./clusterStore.js";
import { fixtures } from "./mock.js";
import { groupMessages, type PeekedMessage } from "./dlqGrouping.js";
import { buildPlan, executeReplay, type ReplayExecuteRequest } from "./replay.js";

const enc = (s: string) => encodeURIComponent(s);

// RabbitMQ's Management plugin only emits historical sample arrays when these
// query params are present. Without them, message_stats has rates but no
// `samples` arrays — so sparklines and the throughput chart stay empty.
//
//   msg_rates_*  : per-second rate buckets for publish/deliver lines
//   lengths_*    : per-second queue-length buckets (queue's "ready" sparkline)
//
// Tuning:
//   - Overview / queue detail: 1h history at 60s buckets → 60 samples (smooth).
//   - Queue LIST does NOT request samples. With 1k+ queues per vhost the
//     response goes from ~500KB to ~10MB+ and times out over a VPN tunnel.
//     The list shows current rates only; per-queue sparklines render on the
//     detail page from the per-queue endpoint.
const QS_DETAIL = "msg_rates_age=3600&msg_rates_incr=60&lengths_age=3600&lengths_incr=60";

const withQs = (path: string, qs: string): string =>
  path + (path.includes("?") ? "&" : "?") + qs;

const authHeader = (user: string, pass: string | null): string =>
  "Basic " + Buffer.from(`${user}:${pass ?? ""}`).toString("base64");

export interface RabbitFetchTarget {
  url: string;
  user: string;
  password: string | null;
}

export const rabbitFetch = async (
  target: RabbitFetchTarget,
  path: string,
  init: RequestInit = {}
): Promise<Response> => {
  const url = `${target.url}/api${path}`;
  const headers = new Headers(init.headers);
  headers.set("authorization", authHeader(target.user, target.password));
  headers.set("accept", "application/json");
  if (init.body && !headers.has("content-type")) headers.set("content-type", "application/json");
  return fetch(url, { ...init, headers });
};

const targetFromCluster = (cluster: StoredCluster, password: string | null): RabbitFetchTarget => ({
  url: cluster.url,
  user: cluster.user,
  password,
});

// Resolves the active cluster for a request. If the active cluster is the
// mock pseudo-cluster, hands back null and the route serves fixtures instead.
const getTarget = (): RabbitFetchTarget | null => {
  const a = clusterStore.getActive();
  if (a.kind === "mock") return null;
  return targetFromCluster(a.cluster, a.password);
};

const upstreamFail = async (reply: FastifyReply, res: Response) => {
  const text = await res.text().catch(() => "");
  return reply.code(res.status >= 400 ? res.status : 502).send({
    error: text || res.statusText || "upstream error",
  });
};

const networkFail = (reply: FastifyReply, err: unknown) =>
  reply.code(502).send({
    error: `cannot reach broker: ${(err as Error).message ?? "unknown"}`,
  });

// Hard guard for any route that would mutate broker state. Returns true and
// short-circuits with 403 when the active cluster is read-only. Defense in
// depth: even if the UI mistakenly renders a mutation button, the broker
// never sees the call.
const denyIfReadOnly = (reply: FastifyReply, action: string): boolean => {
  if (clusterStore.isActiveReadOnly()) {
    reply.code(403).send({
      error: `read-only cluster: ${action} is not permitted`,
      code: "READ_ONLY_CLUSTER",
    });
    return true;
  }
  return false;
};

export const registerBrokerRoutes = (app: FastifyInstance) => {
  // ── Overview ────────────────────────────────────────────────────────────
  app.get("/api/broker/overview", async (_req, reply) => {
    const t = getTarget();
    if (!t) return fixtures.overview("mock");
    try {
      const res = await rabbitFetch(t, withQs("/overview", QS_DETAIL));
      if (!res.ok) return upstreamFail(reply, res);
      const o = (await res.json()) as RabbitOverview;
      return normalizeOverview(o);
    } catch (err) {
      return networkFail(reply, err);
    }
  });

  // ── Vhosts ──────────────────────────────────────────────────────────────
  app.get("/api/broker/vhosts", async (_req, reply) => {
    const t = getTarget();
    if (!t) return fixtures.vhosts();
    try {
      const res = await rabbitFetch(t, "/vhosts");
      if (!res.ok) return upstreamFail(reply, res);
      const arr = (await res.json()) as Array<{
        name: string;
        description?: string;
        tags?: string[];
      }>;
      return arr.map((v) => ({ name: v.name, description: v.description, tags: v.tags }));
    } catch (err) {
      return networkFail(reply, err);
    }
  });

  // ── Queues ──────────────────────────────────────────────────────────────
  app.get("/api/broker/queues", async (req, reply) => {
    const { vhost } = (req.query ?? {}) as { vhost?: string };
    const t = getTarget();
    if (!t) {
      const qs = fixtures.queues();
      return vhost && vhost !== "*" ? qs.filter((q) => q.vhost === vhost) : qs;
    }
    const path = vhost && vhost !== "*" ? `/queues/${enc(vhost)}` : "/queues";
    try {
      const res = await rabbitFetch(t, path);
      if (!res.ok) return upstreamFail(reply, res);
      const arr = (await res.json()) as RabbitQueue[];
      return arr.map(normalizeQueue);
    } catch (err) {
      return networkFail(reply, err);
    }
  });

  app.get<{ Params: { vhost: string; name: string } }>(
    "/api/broker/queues/:vhost/:name",
    async (req, reply) => {
      const { vhost, name } = req.params;
      const t = getTarget();
      if (!t) {
        const q = fixtures.queue(vhost, name);
        if (!q) return reply.code(404).send({ error: "queue not found" });
        return q;
      }
      try {
        const res = await rabbitFetch(t, withQs(`/queues/${enc(vhost)}/${enc(name)}`, QS_DETAIL));
        if (!res.ok) return upstreamFail(reply, res);
        return normalizeQueue((await res.json()) as RabbitQueue);
      } catch (err) {
        return networkFail(reply, err);
      }
    }
  );

  app.get<{ Params: { vhost: string; name: string } }>(
    "/api/broker/queues/:vhost/:name/bindings",
    async (req, reply) => {
      const { vhost, name } = req.params;
      const t = getTarget();
      if (!t) return fixtures.bindings(vhost, name);
      try {
        const res = await rabbitFetch(t, `/queues/${enc(vhost)}/${enc(name)}/bindings`);
        if (!res.ok) return upstreamFail(reply, res);
        return res.json();
      } catch (err) {
        return networkFail(reply, err);
      }
    }
  );

  // Peek (non-consuming get). ack_requeue_true keeps messages in the queue;
  // the only side effect is that the broker increments the redelivered
  // counter. This is the standard "view a message" pattern in RabbitMQ.
  // Replay uses ack_requeue_false to actually consume the head; that path
  // is gated by allowMutations.
  const rawPeek = async (
    target: RabbitFetchTarget,
    vhost: string,
    name: string,
    count: number,
    ackmode: "ack_requeue_true" | "ack_requeue_false"
  ): Promise<PeekedMessage[] | null> => {
    const res = await rabbitFetch(target, `/queues/${enc(vhost)}/${enc(name)}/get`, {
      method: "POST",
      body: JSON.stringify({ count, ackmode, encoding: "auto", truncate: 50000 }),
    });
    if (!res.ok) return null;
    const arr = (await res.json()) as RabbitMessage[];
    return arr.map((m) => normalizeMessage(m, name));
  };

  const peekFromBroker = async (
    vhost: string,
    name: string,
    count: number
  ): Promise<PeekedMessage[] | null> => {
    const t = getTarget();
    if (!t) return fixtures.peek(name, count) as PeekedMessage[];
    return rawPeek(t, vhost, name, count, "ack_requeue_true");
  };

  app.post<{ Params: { vhost: string; name: string }; Body: { count?: number } }>(
    "/api/broker/queues/:vhost/:name/peek",
    async (req, reply) => {
      const { vhost, name } = req.params;
      const count = Math.min(20, Math.max(1, req.body?.count ?? 5));
      try {
        const msgs = await peekFromBroker(vhost, name, count);
        if (msgs == null) return reply.code(502).send({ error: "peek failed upstream" });
        return msgs;
      } catch (err) {
        return networkFail(reply, err);
      }
    }
  );

  // DLQ error fingerprinting. Peeks a larger sample (default 50, max 200)
  // and groups by exception class + normalized stack frames. Read-safe
  // (uses the same ack_requeue_true peek under the hood).
  app.post<{
    Params: { vhost: string; name: string };
    Body: { count?: number };
  }>(
    "/api/broker/queues/:vhost/:name/error-groups",
    async (req, reply) => {
      const { vhost, name } = req.params;
      const count = Math.min(200, Math.max(5, req.body?.count ?? 50));
      try {
        const msgs = await peekFromBroker(vhost, name, count);
        if (msgs == null) return reply.code(502).send({ error: "peek failed upstream" });
        return groupMessages(msgs);
      } catch (err) {
        return networkFail(reply, err);
      }
    }
  );

  // Replay plan — read-safe; uses peek (ack_requeue_true) only. Always
  // available regardless of allowMutations, so users can see what *would*
  // happen on a read-only cluster (and copy a curl command to do it manually).
  app.post<{
    Params: { vhost: string; name: string };
    Body: { count?: number; stripExceptionHeaders?: boolean };
  }>(
    "/api/broker/queues/:vhost/:name/replay-plan",
    async (req, reply) => {
      const { vhost, name } = req.params;
      const count = Math.min(50, Math.max(1, req.body?.count ?? 10));
      try {
        const msgs = await peekFromBroker(vhost, name, count);
        if (msgs == null) return reply.code(502).send({ error: "peek failed upstream" });
        return buildPlan(vhost, name, msgs, req.body?.stripExceptionHeaders ?? true);
      } catch (err) {
        return networkFail(reply, err);
      }
    }
  );

  // Replay execute — gated by allowMutations. Per-message: publish to
  // x-original-exchange / x-original-routingKey, then (if mode=publish-and-
  // remove) consume the head with ack_requeue_false. Stops at first failure.
  app.post<{
    Params: { vhost: string; name: string };
    Body: ReplayExecuteRequest;
  }>("/api/broker/queues/:vhost/:name/replay", async (req, reply) => {
    if (denyIfReadOnly(reply, "replay messages")) return reply;
    const { vhost, name } = req.params;
    const t = getTarget();
    if (!t) {
      // Mock cluster: pretend the replay worked (it'd be all fixtures anyway).
      return {
        requested: req.body?.count ?? 0,
        published: req.body?.count ?? 0,
        removed: req.body?.mode === "publish-and-remove" ? req.body?.count ?? 0 : 0,
        failures: [],
        destinationCounts: {},
      };
    }
    try {
      const result = await executeReplay(
        t,
        vhost,
        name,
        {
          count: Math.min(100, Math.max(1, req.body?.count ?? 10)),
          mode: req.body?.mode ?? "publish-and-remove",
          stripExceptionHeaders: req.body?.stripExceptionHeaders ?? true,
          resetRetryCount: req.body?.resetRetryCount ?? false,
        },
        { peek: rawPeek }
      );
      return result;
    } catch (err) {
      return networkFail(reply, err);
    }
  });

  app.delete<{ Params: { vhost: string; name: string } }>(
    "/api/broker/queues/:vhost/:name/contents",
    async (req, reply) => {
      if (denyIfReadOnly(reply, "purge queue")) return reply;
      const { vhost, name } = req.params;
      const t = getTarget();
      if (!t) return { ok: true, mocked: true };
      try {
        const res = await rabbitFetch(t, `/queues/${enc(vhost)}/${enc(name)}/contents`, {
          method: "DELETE",
        });
        if (!res.ok) return upstreamFail(reply, res);
        return { ok: true };
      } catch (err) {
        return networkFail(reply, err);
      }
    }
  );

  app.delete<{ Params: { vhost: string; name: string } }>(
    "/api/broker/queues/:vhost/:name",
    async (req, reply) => {
      if (denyIfReadOnly(reply, "delete queue")) return reply;
      const { vhost, name } = req.params;
      const t = getTarget();
      if (!t) return { ok: true, mocked: true };
      try {
        const res = await rabbitFetch(t, `/queues/${enc(vhost)}/${enc(name)}`, {
          method: "DELETE",
        });
        if (!res.ok) return upstreamFail(reply, res);
        return { ok: true };
      } catch (err) {
        return networkFail(reply, err);
      }
    }
  );

  // ── Exchanges ───────────────────────────────────────────────────────────
  app.get("/api/broker/exchanges", async (_req, reply) => {
    const t = getTarget();
    if (!t) return fixtures.exchanges();
    try {
      const res = await rabbitFetch(t, "/exchanges");
      if (!res.ok) return upstreamFail(reply, res);
      const arr = (await res.json()) as RabbitExchange[];
      return arr.map(normalizeExchange);
    } catch (err) {
      return networkFail(reply, err);
    }
  });

  // ── Connections ─────────────────────────────────────────────────────────
  app.get("/api/broker/connections", async (_req, reply) => {
    const t = getTarget();
    if (!t) return fixtures.connections();
    try {
      const res = await rabbitFetch(t, "/connections");
      if (!res.ok) return upstreamFail(reply, res);
      const arr = (await res.json()) as RabbitConnection[];
      return arr.map(normalizeConnection);
    } catch (err) {
      return networkFail(reply, err);
    }
  });

  // ── Nodes ───────────────────────────────────────────────────────────────
  app.get("/api/broker/nodes", async (_req, reply) => {
    const t = getTarget();
    if (!t) return fixtures.nodes();
    try {
      const res = await rabbitFetch(t, "/nodes");
      if (!res.ok) return upstreamFail(reply, res);
      const arr = (await res.json()) as RabbitNode[];
      return arr.map(normalizeNode);
    } catch (err) {
      return networkFail(reply, err);
    }
  });

  // ── Health ──────────────────────────────────────────────────────────────
  app.get("/api/broker/_health", async () => {
    const a = clusterStore.getActive();
    if (a.kind === "mock") {
      return { ok: true, mock: true, target: null };
    }
    return {
      ok: true,
      mock: false,
      cluster: { id: a.cluster.id, name: a.cluster.name, url: a.cluster.url },
    };
  });
};

// ─── RabbitMQ → frontend shape normalizers ──────────────────────────────────

interface RabbitSample {
  sample: number;
  timestamp: number;
}

interface RabbitOverview {
  cluster_name?: string;
  rabbitmq_version?: string;
  queue_totals?: { messages?: number; messages_ready?: number; messages_unacknowledged?: number };
  message_stats?: {
    publish_details?: { rate?: number; samples?: RabbitSample[] };
    deliver_get_details?: { rate?: number; samples?: RabbitSample[] };
  };
  object_totals?: { connections?: number; channels?: number; queues?: number; consumers?: number };
  // Per-node alarm info appears here when present. Surface to UI so users
  // see "broker is in flow_control" or "memory_alarm" without having to
  // scrape /api/nodes themselves.
  alarms?: Record<string, unknown>;
  listeners?: Array<{ node?: string }>;
}

// RabbitMQ sample arrays are CUMULATIVE counters, ordered newest-first. To
// plot a rate chart we need per-bucket rates: delta in sample value divided
// by delta in seconds, between consecutive points. Returns oldest-first so
// the chart reads left-to-right normally.
const samplesToRates = (samples: RabbitSample[] | undefined): number[] => {
  if (!samples || samples.length < 2) return [];
  // Iterate newest→oldest, comparing each pair; the result naturally comes
  // out newest-first, so reverse at the end.
  const rates: number[] = [];
  for (let i = 0; i < samples.length - 1; i++) {
    const newer = samples[i]!;
    const older = samples[i + 1]!;
    const dCount = newer.sample - older.sample;
    const dSec = Math.max(1, (newer.timestamp - older.timestamp) / 1000);
    rates.push(Math.max(0, Math.round((dCount / dSec) * 10) / 10));
  }
  return rates.reverse();
};

const normalizeOverview = (o: RabbitOverview) => ({
  totalReady: o.queue_totals?.messages_ready ?? 0,
  totalUnacked: o.queue_totals?.messages_unacknowledged ?? 0,
  publishRate: Math.round(o.message_stats?.publish_details?.rate ?? 0),
  deliverRate: Math.round(o.message_stats?.deliver_get_details?.rate ?? 0),
  connections: o.object_totals?.connections ?? 0,
  channels: o.object_totals?.channels ?? 0,
  queues: o.object_totals?.queues ?? 0,
  consumers: o.object_totals?.consumers ?? 0,
  sparkPublish: samplesToRates(o.message_stats?.publish_details?.samples),
  sparkDeliver: samplesToRates(o.message_stats?.deliver_get_details?.samples),
  sparkUnacked: [] as number[],
  clusterName: o.cluster_name ?? "",
  rabbitVersion: o.rabbitmq_version ?? "unknown",
  // Forward a flat list of broker alarms so the UI can render a banner.
  // Shape varies a bit between RabbitMQ versions; we just stringify whatever
  // showed up under `alarms` and let the UI render it.
  alarms: extractAlarms(o.alarms),
  refreshedAt: Date.now(),
});

const extractAlarms = (raw: Record<string, unknown> | undefined): string[] => {
  if (!raw) return [];
  const alarms: string[] = [];
  for (const [k, v] of Object.entries(raw)) {
    if (Array.isArray(v) && v.length > 0) alarms.push(`${k}: ${v.join(", ")}`);
    else if (v && typeof v === "object" && Object.keys(v).length > 0) alarms.push(k);
    else if (v === true) alarms.push(k);
  }
  return alarms;
};

interface RabbitQueue {
  name: string;
  vhost: string;
  type?: string;
  state?: string;
  messages?: number;
  messages_ready?: number;
  messages_unacknowledged?: number;
  consumers?: number;
  memory?: number;
  durable?: boolean;
  auto_delete?: boolean;
  exclusive?: boolean;
  policy?: string | null;
  node?: string;
  arguments?: Record<string, unknown>;
  message_stats?: {
    publish_details?: { rate?: number; samples?: RabbitSample[] };
    deliver_get_details?: { rate?: number; samples?: RabbitSample[] };
  };
  messages_details?: { samples?: RabbitSample[] };
}

const fmtBytes = (n?: number) => {
  if (n == null) return "0 B";
  if (n >= 1e9) return (n / 1e9).toFixed(1) + " GB";
  if (n >= 1e6) return (n / 1e6).toFixed(1) + " MB";
  if (n >= 1e3) return (n / 1e3).toFixed(1) + " kB";
  return n + " B";
};

// Heuristic for "this queue looks like a dead-letter queue". Same patterns
// as the client's lib/dlq.ts — kept duplicated rather than shared since the
// client/server boundary is the proxy.
const DLQ_NAME_RE = /\.dlq$|\.dlx$|\.deadletter$|\.dead-letter$|\.errors$|^dlq\.|^dead-letter\./i;
const isDlqName = (name: string): boolean => DLQ_NAME_RE.test(name);

const normalizeQueue = (q: RabbitQueue) => {
  const ready = q.messages_ready ?? 0;
  const unacked = q.messages_unacknowledged ?? 0;
  const consumers = q.consumers ?? 0;
  const inRate = q.message_stats?.publish_details?.rate ?? 0;
  const outRate = q.message_stats?.deliver_get_details?.rate ?? 0;
  const dlx = (q.arguments?.["x-dead-letter-exchange"] as string | undefined) ?? null;
  const ttl = (q.arguments?.["x-message-ttl"] as number | undefined) ?? null;

  // Health is computed differently for DLQs: 0 consumers is the *expected*
  // state for them, not a critical signal. The real question is whether the
  // queue is growing without an aging-out mechanism.
  let health: "ok" | "warn" | "critical" = "ok";
  if (isDlqName(q.name)) {
    if (inRate > 0 && ttl == null) health = "critical"; // unbounded growth
    else if (inRate > 0) health = "warn"; // active but ages out via TTL
    // ready>0 with zero inflow is fine — historical pile-up, not actively bad.
  } else {
    if (consumers === 0 && ready > 100) health = "critical";
    else if (unacked > ready * 0.5 && unacked > 50) health = "warn";
  }
  return {
    name: q.name,
    vhost: q.vhost,
    type: (q.type ?? "classic") as "classic" | "quorum" | "stream",
    state: (q.state === "idle" ? "idle" : "running") as "running" | "idle",
    ready,
    unacked,
    total: q.messages ?? ready + unacked,
    consumers,
    memory: fmtBytes(q.memory),
    messageRate: { in: Math.round(inRate * 10) / 10, out: Math.round(outRate * 10) / 10 },
    sparkIn: samplesToRates(q.message_stats?.publish_details?.samples),
    sparkOut: samplesToRates(q.message_stats?.deliver_get_details?.samples),
    durable: q.durable ?? false,
    autoDelete: q.auto_delete ?? false,
    exclusive: q.exclusive ?? false,
    dlx,
    ttl,
    policy: q.policy ?? null,
    node: q.node,
    health,
  };
};

interface RabbitExchange {
  name: string;
  type: string;
  vhost: string;
  durable: boolean;
  internal: boolean;
  message_stats?: { publish_in_details?: { rate?: number } };
}
const normalizeExchange = (x: RabbitExchange) => ({
  name: x.name,
  type: x.type as "direct" | "topic" | "fanout" | "headers",
  vhost: x.vhost,
  durable: x.durable,
  internal: x.internal,
  bindings: 0,
  msgRate: Math.round(x.message_stats?.publish_in_details?.rate ?? 0),
});

interface RabbitConnection {
  name: string;
  user: string;
  vhost: string;
  state: string;
  channels?: number;
  protocol: string;
  ssl?: boolean;
  recv_oct_details?: { rate?: number };
  send_oct_details?: { rate?: number };
}
const fmtBps = (n?: number) => {
  if (n == null) return "0 B/s";
  if (n >= 1e6) return (n / 1e6).toFixed(1) + " MB/s";
  if (n >= 1e3) return (n / 1e3).toFixed(1) + " kB/s";
  return Math.round(n) + " B/s";
};
const normalizeConnection = (c: RabbitConnection) => ({
  name: c.name,
  user: c.user,
  vhost: c.vhost,
  state: c.state as "running" | "flow" | "blocked" | "closing",
  channels: c.channels ?? 0,
  protocol: c.protocol,
  tls: !!c.ssl,
  recv: fmtBps(c.recv_oct_details?.rate),
  sent: fmtBps(c.send_oct_details?.rate),
});

interface RabbitNode {
  name: string;
  type?: string;
  uptime?: number;
  mem_used?: number;
  mem_limit?: number;
  disk_free?: number;
  disk_free_limit?: number;
  fd_used?: number;
  fd_total?: number;
  sockets_used?: number;
  sockets_total?: number;
  erlang_version?: string;
}
const fmtUptime = (ms?: number) => {
  if (!ms) return "—";
  const days = Math.floor(ms / 86400000);
  const hours = Math.floor((ms % 86400000) / 3600000);
  return `${days}d ${hours}h`;
};
const normalizeNode = (n: RabbitNode) => ({
  name: n.name,
  type: (n.type === "ram" ? "ram" : "disc") as "disc" | "ram",
  uptime: fmtUptime(n.uptime),
  mem: { used: +(((n.mem_used ?? 0) / 1e9).toFixed(1)), total: +(((n.mem_limit ?? 1e9) / 1e9).toFixed(1)) },
  disk: { free: +(((n.disk_free ?? 0) / 1e9).toFixed(1)), total: +(((n.disk_free_limit ?? 1e9) / 1e9).toFixed(1)) },
  fdUsed: n.fd_used ?? 0,
  sockets: n.sockets_used ?? 0,
  erlang: n.erlang_version ?? "unknown",
});

interface RabbitMessage {
  payload: string;
  payload_bytes: number;
  redelivered: boolean;
  exchange: string;
  routing_key: string;
  message_count: number;
  properties: Record<string, unknown>;
}

const normalizeMessage = (m: RabbitMessage, queueName: string) => {
  let parsed: unknown = m.payload;
  try {
    parsed = JSON.parse(m.payload);
  } catch {
    /* keep string */
  }
  const props = m.properties as Record<string, unknown>;
  return {
    queue: queueName,
    exchange: m.exchange,
    routingKey: m.routing_key,
    redelivered: m.redelivered,
    properties: {
      contentType: props.content_type as string | undefined,
      contentEncoding: props.content_encoding as string | undefined,
      deliveryMode: props.delivery_mode as number | undefined,
      priority: props.priority as number | undefined,
      correlationId: props.correlation_id as string | undefined,
      messageId: (props.message_id as string | undefined) ?? `msg_${Math.random().toString(36).slice(2, 14)}`,
      timestamp: props.timestamp as number | undefined,
      type: props.type as string | undefined,
      appId: props.app_id as string | undefined,
      expiration: props.expiration as string | undefined,
    },
    headers: (props.headers ?? {}) as Record<string, unknown>,
    payloadBytes: m.payload_bytes,
    payload: parsed,
  };
};
