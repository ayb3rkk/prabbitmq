export type Health = "ok" | "warn" | "critical";

export interface Queue {
  name: string;
  vhost: string;
  type: "classic" | "quorum" | "stream";
  state: "running" | "idle";
  ready: number;
  unacked: number;
  total: number;
  consumers: number;
  memory: string;
  messageRate: { in: number; out: number };
  sparkIn: number[];
  sparkOut: number[];
  durable: boolean;
  autoDelete: boolean;
  exclusive: boolean;
  dlx: string | null;
  ttl: number | null;
  policy: string | null;
  node?: string;
  health: Health;
  issues?: string[];
}

export interface Exchange {
  name: string;
  type: "direct" | "topic" | "fanout" | "headers";
  vhost: string;
  durable: boolean;
  internal: boolean;
  bindings: number;
  msgRate: number;
}

export interface Connection {
  name: string;
  user: string;
  vhost: string;
  state: "running" | "flow" | "blocked" | "closing";
  channels: number;
  protocol: string;
  tls: boolean;
  recv: string;
  sent: string;
}

export interface NodeInfo {
  name: string;
  type: "disc" | "ram";
  uptime: string;
  mem: { used: number; total: number };
  disk: { free: number; total: number };
  fdUsed: number;
  sockets: number;
  erlang: string;
}

export interface Overview {
  totalReady: number;
  totalUnacked: number;
  publishRate: number;
  deliverRate: number;
  connections: number;
  channels: number;
  queues: number;
  consumers: number;
  sparkPublish: number[];
  sparkDeliver: number[];
  sparkUnacked: number[];
  clusterName: string;
  rabbitVersion: string;
  alarms?: string[];
  refreshedAt: number;
}

export interface Vhost {
  name: string;
  description?: string;
  tags?: string[];
}

export interface MessagePeek {
  queue: string;
  exchange: string;
  routingKey: string;
  redelivered: boolean;
  properties: {
    contentType?: string;
    contentEncoding?: string;
    deliveryMode?: number;
    priority?: number;
    correlationId?: string;
    messageId: string;
    timestamp?: number;
    type?: string;
    appId?: string;
    expiration?: string;
  };
  headers: Record<string, unknown>;
  payloadBytes: number;
  payload: unknown;
}

export interface Binding {
  source: string;
  destination: string;
  destination_type: string;
  routing_key: string;
  arguments: Record<string, unknown>;
  vhost: string;
}

export interface Insight {
  level: "info" | "warn" | "crit";
  title: string;
  body: string;
  code?: string;
}

export type CortexContext =
  | { kind: "cluster"; payload: unknown }
  | { kind: "queue"; payload: unknown }
  | { kind: "message"; payload: unknown };

export interface Cluster {
  id: string;
  name: string;
  url: string;
  user: string;
  defaultVhost?: string;
  isActive: boolean;
  isMock: boolean;
  hasPassword: boolean;
  /** When false, all mutation buttons are hidden and the server hard-blocks
   *  any mutation request. Default for any new cluster is false. */
  allowMutations: boolean;
  /** Optional URL template for opening trace IDs found in message headers.
   *  `{trace}` is substituted; empty/undefined disables deeplinks. */
  traceUrlTemplate?: string;
  status: "ok" | "error" | "unknown";
  rabbitVersion?: string;
  lastTestedAt?: number;
  lastError?: string;
}

export interface ClusterTestResult {
  ok: boolean;
  rabbitVersion?: string;
  clusterName?: string;
  error?: string;
  status?: number;
}

export interface ClusterFormValues {
  name: string;
  url: string;
  user: string;
  pass: string;
  defaultVhost?: string;
  activate?: boolean;
  allowMutations?: boolean;
  traceUrlTemplate?: string;
}

export interface AppMeta {
  activeClusterId: string;
  activeClusterName: string;
  isMock: boolean;
  cortex: "live" | "stub";
  hasSecret: boolean;
}

// ─── DLQ error fingerprinting ───────────────────────────────────────────
export interface ErrorGroupSample {
  messageId: string;
  routingKey: string;
  timestamp?: number;
  reasonDetail: string;
  payloadPreview: string;
}

export interface ErrorGroup {
  fingerprint: string;
  title: string;
  exceptionClass: string | null;
  exceptionClassShort: string | null;
  reason: string;
  topFrames: string[];
  count: number;
  samples: ErrorGroupSample[];
  firstSeenTs?: number;
  lastSeenTs?: number;
  retryCountMax: number | null;
  originalExchange: string | null;
  originalRoutingKey: string | null;
}

export interface ErrorGroupsResult {
  groups: ErrorGroup[];
  totalSampled: number;
  fingerprinted: number;
  unmatched: number;
  sampledTimestamps: number[];
}

// ─── DLQ replay ─────────────────────────────────────────────────────────
export interface ReplayPlanItem {
  index: number;
  messageId: string;
  destinationExchange: string;
  destinationRoutingKey: string;
  strippedHeaders: string[];
  keptHeaders: string[];
  payloadBytes: number;
  payloadPreview: string;
  reasonHint: string | null;
}

export interface ReplayPlan {
  queue: string;
  vhost: string;
  total: number;
  items: ReplayPlanItem[];
  destinationCounts: Record<string, number>;
  undeliverable: number;
  sampleCurl: string;
}

export interface ReplayExecuteRequest {
  count: number;
  mode: "publish-only" | "publish-and-remove";
  stripExceptionHeaders?: boolean;
  resetRetryCount?: boolean;
}

export interface ReplayExecuteResult {
  requested: number;
  published: number;
  removed: number;
  failures: Array<{ index: number; messageId: string; error: string }>;
  destinationCounts: Record<string, number>;
}
