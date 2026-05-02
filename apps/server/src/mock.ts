// Mock fixtures, ported from design/data.js. Shapes match what the frontend
// expects (the broker.ts module normalizes real RabbitMQ responses to this
// same shape, so views never see two flavors).

const spark = (
  n: number,
  base: number,
  vol: number,
  trend = 0,
  spike?: { start: number; end: number; amp: number }
): number[] => {
  const arr: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / n;
    let v = base + Math.sin(i * 0.6) * vol + (Math.random() - 0.5) * vol * 0.8 + trend * t * base;
    if (spike && i >= spike.start && i <= spike.end) {
      v += spike.amp * (1 - Math.abs((i - (spike.start + spike.end) / 2) / ((spike.end - spike.start) / 2)));
    }
    arr.push(Math.max(0, Math.round(v)));
  }
  return arr;
};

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

export interface Node {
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
  refreshedAt: number;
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

export interface Vhost {
  name: string;
  description?: string;
  tags?: string[];
}

const queues: Queue[] = [
  {
    name: "orders.created",
    vhost: "/",
    type: "classic",
    state: "running",
    ready: 1284,
    unacked: 47,
    total: 1331,
    consumers: 8,
    memory: "24.1 MB",
    messageRate: { in: 142, out: 138 },
    sparkIn: spark(48, 140, 30),
    sparkOut: spark(48, 138, 28),
    durable: true,
    autoDelete: false,
    exclusive: false,
    dlx: "orders.dlx",
    ttl: 3600000,
    policy: "ha-all",
    node: "rabbit@node-1",
    health: "ok",
  },
  {
    name: "payments.process",
    vhost: "/",
    type: "quorum",
    state: "running",
    ready: 23,
    unacked: 2,
    total: 25,
    consumers: 4,
    memory: "8.7 MB",
    messageRate: { in: 89, out: 91 },
    sparkIn: spark(48, 88, 18),
    sparkOut: spark(48, 90, 18),
    durable: true,
    autoDelete: false,
    exclusive: false,
    dlx: "payments.dlx",
    ttl: null,
    policy: "ha-all",
    node: "rabbit@node-1",
    health: "ok",
  },
  {
    name: "notifications.email",
    vhost: "/",
    type: "classic",
    state: "running",
    ready: 18472,
    unacked: 0,
    total: 18472,
    consumers: 0,
    memory: "412.3 MB",
    messageRate: { in: 240, out: 0 },
    sparkIn: spark(48, 200, 60, 0.4, { start: 30, end: 47, amp: 180 }),
    sparkOut: spark(48, 0, 1),
    durable: true,
    autoDelete: false,
    exclusive: false,
    dlx: null,
    ttl: null,
    policy: null,
    node: "rabbit@node-2",
    health: "critical",
    issues: ["No consumers attached", "Backlog growing 240 msg/s", "No DLX configured"],
  },
  {
    name: "analytics.events",
    vhost: "/",
    type: "stream",
    state: "running",
    ready: 8421039,
    unacked: 1840,
    total: 8422879,
    consumers: 12,
    memory: "1.2 GB",
    messageRate: { in: 4820, out: 4818 },
    sparkIn: spark(48, 4800, 400),
    sparkOut: spark(48, 4800, 400),
    durable: true,
    autoDelete: false,
    exclusive: false,
    dlx: null,
    ttl: null,
    policy: "stream-retention",
    node: "rabbit@node-3",
    health: "ok",
  },
  {
    name: "search.reindex",
    vhost: "/",
    type: "classic",
    state: "idle",
    ready: 0,
    unacked: 0,
    total: 0,
    consumers: 2,
    memory: "1.1 MB",
    messageRate: { in: 0, out: 0 },
    sparkIn: spark(48, 2, 1),
    sparkOut: spark(48, 2, 1),
    durable: true,
    autoDelete: false,
    exclusive: false,
    dlx: null,
    ttl: null,
    policy: null,
    node: "rabbit@node-1",
    health: "ok",
  },
  {
    name: "webhooks.delivery",
    vhost: "/",
    type: "classic",
    state: "running",
    ready: 89,
    unacked: 412,
    total: 501,
    consumers: 6,
    memory: "12.4 MB",
    messageRate: { in: 64, out: 22 },
    sparkIn: spark(48, 60, 15),
    sparkOut: spark(48, 24, 8, -0.4),
    durable: true,
    autoDelete: false,
    exclusive: false,
    dlx: "webhooks.dlx",
    ttl: 600000,
    policy: "ha-all",
    node: "rabbit@node-2",
    health: "warn",
    issues: ["Unack ratio 82% — consumers slow", "Out rate dropping"],
  },
  {
    name: "orders.dlx",
    vhost: "/",
    type: "classic",
    state: "running",
    ready: 47,
    unacked: 0,
    total: 47,
    consumers: 1,
    memory: "2.1 MB",
    messageRate: { in: 4, out: 0 },
    sparkIn: spark(48, 4, 2, 0.6),
    sparkOut: spark(48, 0, 1),
    durable: true,
    autoDelete: false,
    exclusive: false,
    dlx: null,
    ttl: null,
    policy: null,
    node: "rabbit@node-1",
    health: "warn",
    issues: ["Steady inflow into DLX — 4 msg/s rejected"],
  },
  {
    name: "imports.csv",
    vhost: "tenant-acme",
    type: "classic",
    state: "running",
    ready: 312,
    unacked: 8,
    total: 320,
    consumers: 3,
    memory: "18.9 MB",
    messageRate: { in: 12, out: 11 },
    sparkIn: spark(48, 12, 4),
    sparkOut: spark(48, 11, 4),
    durable: true,
    autoDelete: false,
    exclusive: false,
    dlx: "imports.dlx",
    ttl: null,
    policy: "ha-all",
    node: "rabbit@node-2",
    health: "ok",
  },
  {
    name: "billing.invoices",
    vhost: "/",
    type: "quorum",
    state: "running",
    ready: 4,
    unacked: 1,
    total: 5,
    consumers: 2,
    memory: "0.8 MB",
    messageRate: { in: 0.4, out: 0.4 },
    sparkIn: spark(48, 1, 1),
    sparkOut: spark(48, 1, 1),
    durable: true,
    autoDelete: false,
    exclusive: false,
    dlx: "billing.dlx",
    ttl: null,
    policy: "ha-all",
    node: "rabbit@node-3",
    health: "ok",
  },
  {
    name: "audit.log",
    vhost: "/",
    type: "stream",
    state: "running",
    ready: 142309,
    unacked: 0,
    total: 142309,
    consumers: 1,
    memory: "84.2 MB",
    messageRate: { in: 28, out: 28 },
    sparkIn: spark(48, 28, 6),
    sparkOut: spark(48, 28, 6),
    durable: true,
    autoDelete: false,
    exclusive: false,
    dlx: null,
    ttl: null,
    policy: "stream-retention",
    node: "rabbit@node-3",
    health: "ok",
  },
  // Extra DLQ-named queues so the DLQ Inbox screenshot has substance.
  {
    name: "notifications.email.dlq",
    vhost: "/",
    type: "classic",
    state: "running",
    ready: 12419,
    unacked: 0,
    total: 12419,
    consumers: 0,
    memory: "412.0 MB",
    messageRate: { in: 15.2, out: 0 },
    sparkIn: spark(48, 14, 4, 0.3),
    sparkOut: spark(48, 0, 1),
    durable: true,
    autoDelete: false,
    exclusive: false,
    dlx: null,
    ttl: null,
    policy: null,
    node: "rabbit@node-2",
    health: "critical",
    issues: ["Active inflow with no TTL — unbounded growth"],
  },
  {
    name: "payments.process.dlq",
    vhost: "/",
    type: "classic",
    state: "running",
    ready: 6863,
    unacked: 0,
    total: 6863,
    consumers: 0,
    memory: "189.1 MB",
    messageRate: { in: 0, out: 0 },
    sparkIn: spark(48, 0, 1),
    sparkOut: spark(48, 0, 1),
    durable: true,
    autoDelete: false,
    exclusive: false,
    dlx: null,
    ttl: 86_400_000,
    policy: null,
    node: "rabbit@node-1",
    health: "ok",
  },
  {
    name: "webhooks.delivery.dlq",
    vhost: "/",
    type: "classic",
    state: "running",
    ready: 1961,
    unacked: 0,
    total: 1961,
    consumers: 1,
    memory: "62.3 MB",
    messageRate: { in: 4, out: 4 },
    sparkIn: spark(48, 3, 2),
    sparkOut: spark(48, 3, 2),
    durable: true,
    autoDelete: false,
    exclusive: false,
    dlx: null,
    ttl: 600_000,
    policy: null,
    node: "rabbit@node-1",
    health: "warn",
  },
];

const exchanges: Exchange[] = [
  { name: "amq.direct", type: "direct", vhost: "/", durable: true, internal: false, bindings: 4, msgRate: 142 },
  { name: "amq.topic", type: "topic", vhost: "/", durable: true, internal: false, bindings: 12, msgRate: 4820 },
  { name: "amq.fanout", type: "fanout", vhost: "/", durable: true, internal: false, bindings: 0, msgRate: 0 },
  { name: "amq.headers", type: "headers", vhost: "/", durable: true, internal: false, bindings: 0, msgRate: 0 },
  { name: "orders.events", type: "topic", vhost: "/", durable: true, internal: false, bindings: 6, msgRate: 142 },
  { name: "payments.events", type: "topic", vhost: "/", durable: true, internal: false, bindings: 4, msgRate: 89 },
  { name: "notifications.fanout", type: "fanout", vhost: "/", durable: true, internal: false, bindings: 3, msgRate: 240 },
  { name: "analytics.stream", type: "topic", vhost: "/", durable: true, internal: false, bindings: 8, msgRate: 4820 },
  { name: "webhooks.direct", type: "direct", vhost: "/", durable: true, internal: false, bindings: 2, msgRate: 64 },
];

const connections: Connection[] = [
  { name: "10.4.12.7:54234 -> rabbit@node-1", user: "orders-svc", vhost: "/", state: "running", channels: 12, protocol: "AMQP 0-9-1", tls: true, recv: "1.2 MB/s", sent: "0.8 MB/s" },
  { name: "10.4.12.7:54421 -> rabbit@node-1", user: "payments-svc", vhost: "/", state: "running", channels: 4, protocol: "AMQP 0-9-1", tls: true, recv: "0.4 MB/s", sent: "0.3 MB/s" },
  { name: "10.4.12.8:33012 -> rabbit@node-2", user: "notifier", vhost: "/", state: "running", channels: 0, protocol: "AMQP 0-9-1", tls: true, recv: "0 B/s", sent: "0 B/s" },
  { name: "10.4.12.9:44021 -> rabbit@node-2", user: "analytics-ingest", vhost: "/", state: "running", channels: 24, protocol: "AMQP 0-9-1", tls: true, recv: "8.4 MB/s", sent: "0.1 MB/s" },
  { name: "10.4.12.9:44120 -> rabbit@node-3", user: "analytics-consumer", vhost: "/", state: "running", channels: 18, protocol: "AMQP 0-9-1", tls: true, recv: "0.2 MB/s", sent: "8.1 MB/s" },
  { name: "10.4.12.11:51122 -> rabbit@node-1", user: "webhooks-worker", vhost: "/", state: "flow", channels: 6, protocol: "AMQP 0-9-1", tls: true, recv: "0.1 MB/s", sent: "0.4 MB/s" },
  { name: "10.4.12.14:60002 -> rabbit@node-3", user: "audit-log", vhost: "/", state: "running", channels: 1, protocol: "AMQP 0-9-1", tls: true, recv: "0.3 MB/s", sent: "0.3 MB/s" },
];

const nodes: Node[] = [
  { name: "rabbit@node-1", type: "disc", uptime: "12d 4h", mem: { used: 4.2, total: 16 }, disk: { free: 142, total: 500 }, fdUsed: 412, sockets: 89, erlang: "26.2.1" },
  { name: "rabbit@node-2", type: "disc", uptime: "12d 4h", mem: { used: 3.8, total: 16 }, disk: { free: 158, total: 500 }, fdUsed: 387, sockets: 76, erlang: "26.2.1" },
  { name: "rabbit@node-3", type: "ram", uptime: "8d 12h", mem: { used: 5.1, total: 16 }, disk: { free: 188, total: 500 }, fdUsed: 521, sockets: 124, erlang: "26.2.1" },
];

const vhosts: Vhost[] = [
  { name: "/", description: "Default vhost" },
  { name: "tenant-acme", description: "ACME Corp tenant" },
];

const messagesByQueue = (queueName: string, now: number): MessagePeek[] => [
  {
    queue: queueName,
    exchange: "orders.events",
    routingKey: "order.created.us-east",
    redelivered: false,
    properties: {
      contentType: "application/json",
      contentEncoding: "utf-8",
      deliveryMode: 2,
      priority: 0,
      correlationId: "ord_8f7a2c1e",
      messageId: "msg_01HFXY9KZQ8R7P3M",
      timestamp: now - 12000,
      type: "OrderCreated",
      appId: "orders-svc",
    },
    headers: {
      "x-trace-id": "4bf92f3577b34da6a3ce929d0e0e4736",
      "x-tenant": "acme-corp",
      "x-version": "v3",
    },
    payloadBytes: 412,
    payload: {
      orderId: "ord_8f7a2c1e",
      customerId: "cus_9d2e1f3a",
      items: [
        { sku: "WIDGET-001", qty: 2, priceUsd: 24.99 },
        { sku: "GADGET-042", qty: 1, priceUsd: 89.0 },
      ],
      totals: { subtotalUsd: 138.98, taxUsd: 11.12, totalUsd: 150.1 },
      shipTo: { country: "US", region: "CA", postalCode: "94103" },
      createdAt: new Date(now - 12000).toISOString(),
    },
  },
  {
    queue: queueName,
    exchange: "orders.events",
    routingKey: "order.created.eu-west",
    redelivered: false,
    properties: {
      contentType: "application/json",
      deliveryMode: 2,
      correlationId: "ord_2c1f9a8d",
      messageId: "msg_01HFXY9L2A4B8C9D",
      timestamp: now - 8400,
      type: "OrderCreated",
      appId: "orders-svc",
    },
    headers: { "x-trace-id": "8c1d2e3f4a5b6c7d", "x-tenant": "globex", "x-version": "v3" },
    payloadBytes: 388,
    payload: {
      orderId: "ord_2c1f9a8d",
      customerId: "cus_4e5f6a7b",
      items: [{ sku: "WIDGET-007", qty: 5, priceUsd: 19.99 }],
      totals: { subtotalUsd: 99.95, taxUsd: 19.99, totalUsd: 119.94 },
      shipTo: { country: "DE", region: "BE", postalCode: "10115" },
      createdAt: new Date(now - 8400).toISOString(),
    },
  },
  {
    queue: queueName,
    exchange: "orders.events",
    routingKey: "order.created.us-west",
    redelivered: true,
    properties: {
      contentType: "application/json",
      deliveryMode: 2,
      correlationId: "ord_7b3a9e2f",
      messageId: "msg_01HFXY9L8E1F2G3H",
      timestamp: now - 4200,
      type: "OrderCreated",
      appId: "orders-svc",
    },
    headers: {
      "x-trace-id": "ff112233445566778899aabbccddeeff",
      "x-tenant": "acme-corp",
      "x-death": [{ count: 2, reason: "rejected", queue: queueName, time: now - 6000 }],
    },
    payloadBytes: 1247,
    payload: {
      orderId: "ord_7b3a9e2f",
      customerId: "cus_3c4d5e6f",
      items: [
        { sku: "BUNDLE-XL", qty: 1, priceUsd: 449.0 },
        { sku: "WARRANTY-3Y", qty: 1, priceUsd: 79.0 },
      ],
      totals: { subtotalUsd: 528.0, taxUsd: 47.52, totalUsd: 575.52 },
      shipTo: { country: "US", region: "WA", postalCode: "98101" },
      couponCode: "VIP25",
      notes: "Gift wrap requested. Signature required on delivery.",
      createdAt: new Date(now - 4200).toISOString(),
    },
  },
  {
    queue: queueName,
    exchange: "orders.events",
    routingKey: "order.created.us-east",
    redelivered: false,
    properties: {
      contentType: "application/json",
      deliveryMode: 2,
      correlationId: "ord_1a2b3c4d",
      messageId: "msg_01HFXY9LA5B6C7D8",
      timestamp: now - 1100,
      type: "OrderCreated",
      appId: "orders-svc",
    },
    headers: { "x-trace-id": "9988776655443322", "x-tenant": "initech", "x-version": "v3" },
    payloadBytes: 502,
    payload: {
      orderId: "ord_1a2b3c4d",
      customerId: "cus_8a9b0c1d",
      items: [
        { sku: "WIDGET-001", qty: 1, priceUsd: 24.99 },
        { sku: "WIDGET-002", qty: 3, priceUsd: 12.5 },
      ],
      totals: { subtotalUsd: 62.49, taxUsd: 5.0, totalUsd: 67.49 },
      shipTo: { country: "US", region: "NY", postalCode: "10001" },
      createdAt: new Date(now - 1100).toISOString(),
    },
  },
];

// Spring AMQP-style failed messages used for DLQ-shaped queues. Lets the
// error-fingerprinting demo work in mock mode (real prod data has these
// headers, the orders.created mock messages don't).
const dlqMessage = (
  queueName: string,
  i: number,
  now: number,
  exceptionClass: string,
  exceptionMessage: string,
  topFrame: string,
  payloadOverride: Record<string, unknown> = {}
): MessagePeek => ({
  queue: queueName,
  exchange: "orders.events",
  routingKey: queueName.replace(/\.(dlx|dlq|dead-letter|errors)$/, ""),
  redelivered: true,
  properties: {
    contentType: "application/json",
    deliveryMode: 2,
    correlationId: `ord_${i.toString(36)}_${(now % 1e6).toString(36)}`,
    messageId: `msg_dlq_${i}_${(now % 1e6).toString(36)}`,
    timestamp: now - (i * 47_000 + Math.random() * 60_000),
    type: "OrderCreated",
    appId: "orders-svc",
  },
  headers: {
    "x-exception-message": exceptionMessage,
    "x-exception-stacktrace": `${exceptionClass}: ${exceptionMessage}\n\tat ${topFrame}\n\tat com.cherry.events.MessageHandler.handle(MessageHandler.kt:${42 + (i % 30)})\n\tat com.cherry.events.RabbitMQAdapter.dispatch(RabbitMQAdapter.kt:${88 + (i % 30)})\n\tat org.springframework.amqp.rabbit.listener.SimpleRabbitListenerContainerFactory$1.run(SimpleRabbitListenerContainerFactory.java:${108 + (i % 30)})`,
    "x-original-exchange": "orders.events",
    "x-original-routingKey": queueName.replace(/\.(dlx|dlq|dead-letter|errors)$/, ""),
    "x-death": [{ count: 2 + (i % 3), reason: "rejected", queue: queueName, time: now - 6000 }],
    "retry-count": 1 + (i % 3),
    traceparent: `00-${"abcdef0123456789".repeat(2).slice(0, 32)}-${i.toString(16).padStart(16, "0")}-01`,
    __TypeId__: "com.cherry.notifications.events.EmailRequestedEvent",
    __ContentTypeId__: "java.lang.String",
  },
  payloadBytes: 380 + (i % 20) * 17,
  payload: {
    orderId: `ord_dlq_${i.toString(36)}`,
    customerId: `cus_${(i * 7).toString(36)}`,
    items: [{ sku: "WIDGET-001", qty: 1, priceUsd: 24.99 }],
    totals: { subtotalUsd: 24.99, taxUsd: 2.0, totalUsd: 26.99 },
    ...payloadOverride,
  },
});

const dlqFixtures = (queueName: string, count: number, now: number): MessagePeek[] => {
  // Mix of two root causes so the grouping demo shows >1 bucket.
  const out: MessagePeek[] = [];
  for (let i = 0; i < count; i++) {
    if (i % 4 === 0) {
      out.push(
        dlqMessage(
          queueName,
          i,
          now,
          "org.springframework.amqp.support.converter.MessageConversionException",
          "Failed to convert Message content",
          "org.springframework.amqp.support.converter.SimpleMessageConverter.fromMessage(SimpleMessageConverter.java:113)",
          { __schemaVersion: "v2" }
        )
      );
    } else {
      out.push(
        dlqMessage(
          queueName,
          i,
          now,
          "com.cherry.notifications.NotFoundException",
          "file.not_found",
          "com.cherry.notifications.EmailService.handle(EmailService.kt:142)"
        )
      );
    }
  }
  return out;
};

const isDlqLike = (name: string): boolean =>
  /\.(dlx|dlq|dead-letter|errors)$|^dlq\.|^dead-letter\./i.test(name);

export const fixtures = {
  vhosts: () => vhosts,
  queues: () => queues,
  queue: (vhost: string, name: string) => queues.find((q) => q.vhost === vhost && q.name === name) ?? null,
  exchanges: () => exchanges,
  connections: () => connections,
  nodes: () => nodes,
  overview: (clusterName: string): Overview => ({
    totalReady: queues.reduce((a, q) => a + q.ready, 0),
    totalUnacked: queues.reduce((a, q) => a + q.unacked, 0),
    publishRate: queues.reduce((a, q) => a + q.messageRate.in, 0),
    deliverRate: queues.reduce((a, q) => a + q.messageRate.out, 0),
    connections: connections.length,
    channels: connections.reduce((a, c) => a + c.channels, 0),
    queues: queues.length,
    consumers: queues.reduce((a, q) => a + q.consumers, 0),
    sparkPublish: spark(60, 5400, 600),
    sparkDeliver: spark(60, 5380, 600),
    sparkUnacked: spark(60, 2400, 400, 0.3),
    clusterName,
    rabbitVersion: "3.13.4",
    refreshedAt: Date.now(),
  }),
  peek: (queueName: string, count = 4) => {
    if (isDlqLike(queueName)) return dlqFixtures(queueName, count, Date.now());
    return messagesByQueue(queueName, Date.now()).slice(0, count);
  },
  bindings: (vhost: string, name: string) => [
    {
      source: name.startsWith("orders") ? "orders.events" : "amq.direct",
      destination: name,
      destination_type: "queue",
      routing_key: name.split(".").pop() ?? "",
      arguments: {},
      vhost,
    },
  ],
};
