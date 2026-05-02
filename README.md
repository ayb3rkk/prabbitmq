# prabbitmq

> **Pretty RabbitMQ.** A modern, AI-augmented admin UI built around debugging
> Spring/Kotlin DLQs at scale.

The default RabbitMQ Management UI was built for clusters with a few dozen
queues. At **1,000+ queues**, it stops working as a debugging tool. You can't
see *what's broken*, you can't tell *which DLQs matter*, and inspecting
messages means scrolling a JSON dump. **prabbitmq** is built for that
problem: a UI shaped around the debugging questions backend engineers
actually ask in production.

![Cluster overview](docs/screenshots/01-overview.png)

---

## Why this exists

The default UI doesn't scale because it lacks:
- A concept of "service" — every queue is alone in a flat list
- DLQ awareness — DLQs are just queues with weird names
- Anomaly detection — you have to be staring at a chart to notice a spike
- Root-cause grouping — 12k stuck messages look like 12k separate problems
- Cluster-wide alarm visibility — `flow_control` is buried in JSON
- Read-safe defaults — every "delete" button is one slip from a prod incident

prabbitmq adds all of those.

---

## Screenshots

### DLQ Inbox — find what's broken in 2 seconds
![DLQ inbox](docs/screenshots/03-dlqs.png)

Every dead-letter queue, ranked by what actually matters: *is it actively
receiving rejections, and does it have a TTL*. Idle DLQs aren't critical
(that's the whole point of a DLQ). Growing-without-TTL is.

### Error fingerprint grouping — 12k messages → 1 root cause
![Error groups](docs/screenshots/04-queue-detail-error-groups.png)

Click a DLQ → "Analyze N messages". The server peeks the sample, parses
Spring AMQP exception headers, walks the `Caused by:` chain, normalizes
stack frames (line numbers + identity hashes stripped), and groups by
fingerprint. The age histogram tells you whether these are from the last
minute or 24h ago.

### Replay messages — preview-first, even on prod
![Replay plan](docs/screenshots/08-replay-plan-readonly.png)

After fixing the root cause, click "Replay" to re-publish DLQ messages
back to their original exchange. **On a read-only cluster, you only see
the plan + a copyable curl** — destinations, headers stripped vs kept,
the actual command. On a writable cluster, the same modal lets you
execute (publish-and-remove or publish-only, with optional `retry-count`
reset and a type-the-queue-name confirmation).

### Smart payload columns — auto-extracted from peeked sample
![Smart columns](docs/screenshots/10-smart-payload-columns.png)

The Recent Messages table doesn't just show `routing key | type | size`.
It auto-detects the most-frequent top-level scalar fields in the peeked
payloads (here: `customerId`, `orderId`, `createdAt`) and renders them
as inline columns. Now when you're hunting a specific stuck order, you
scan a column instead of clicking each message into the JSON viewer.

Heuristic: keys appearing in ≥50% of the sample, scoring ID-shaped
names (`orderId`, `customerId`, `userId`, `status`, `type`, etc.) at
2× weight, top 3 displayed.

### Message inspector — trace deeplinks + Spring `__TypeId__` pretty-printed
![Headers tab](docs/screenshots/09-message-headers-trace.png)

The Headers tab understands real Spring AMQP / Spring Cloud Stream
conventions:
- **Trace IDs** (`traceparent`, `x-b3-traceid`, `x-datadog-trace-id`,
  `x-amzn-trace-id`) become a clickable **"open trace"** pill that opens
  your tracing tool (Datadog / Sentry / Honeycomb / Jaeger / Tempo —
  configurable per cluster).
- **`__TypeId__` / `__ContentTypeId__`** Java FQCNs render as the short
  class name with the full path beside them.
- All exception headers (`x-exception-stacktrace`, `x-original-exchange`,
  `x-death`) get first-class rendering instead of being lost in a JSON dump.

### Queues — sortable, filterable, URL-persisted
![Queues](docs/screenshots/02-queues.png)

### Services — auto-grouped from queue prefixes
![Services](docs/screenshots/05-services.png)

1k+ queues collapse into ~30 logical buckets. Click any service to filter
the queue list to that family.

### Multi-cluster — switch via topbar dropdown
![Cluster dropdown](docs/screenshots/06-cluster-dropdown.png)

### Add cluster — encrypted at rest, test-before-save
![Add cluster](docs/screenshots/07-add-cluster-modal.png)

### First run — connect a broker or try the mock
![First run](docs/screenshots/00-first-run.png)

---

## Stack

- **Frontend** — React 18 + Vite + TypeScript + plain CSS (OKLCH design tokens)
- **Backend** — Fastify proxy in TypeScript; talks to RabbitMQ Management API
  (`:15672/api/*`) with HTTP basic auth
- **Cluster registry** — file-backed JSON with AES-256-GCM encrypted broker
  passwords (key derived from `PRABBITMQ_SECRET` via scrypt)
- **AI** — Anthropic Claude (`claude-sonnet-4-5` default) via SSE streaming
- **No DB**, **no auth on prabbitmq itself** (assumes localhost / VPN)
- pnpm workspaces; one Dockerfile that serves SPA + API on the same origin

---

## Quick start

```bash
pnpm install
echo "PRABBITMQ_SECRET=$(openssl rand -hex 32)" >> .env
pnpm dev          # web on :5173, server on :8787
```

Open <http://localhost:5173>. Either **add a broker** or click **Try mock cluster**.

### Docker

```bash
docker compose up --build
# brings up RabbitMQ + prabbitmq, both on localhost
```

### Behind a VPN / SSM tunnel

If your broker isn't publicly reachable (e.g. **Amazon MQ for RabbitMQ** in a
private VPC), put your laptop on the right network — Twingate / OpenVPN /
WireGuard / SSM port-forward all work, prabbitmq just makes outbound HTTPS
requests. For Amazon MQ specifically, the management URL is
`https://b-{id}.mq.{region}.amazonaws.com` on **port 443** (not 15672); the
broker user lives in your AWS Secrets Manager.

---

## Features for medium-to-large clusters

What the default UI lacks at scale, prabbitmq has:

### Find what's broken

| Feature | The problem it solves |
|---|---|
| **DLQ Inbox** | "Which of my 50 DLQs actually need attention?" — ranked by inflow + TTL state, not arbitrary |
| **Error fingerprint grouping** | "Why are 12,419 messages stuck?" — collapsed into 1–5 root cause buckets with stack traces |
| **DLQ-aware health** | Idle DLQs aren't flagged critical; growing-without-TTL is |
| **Service auto-grouping** | 1,000+ queues collapse into ~30 logical buckets by name prefix |
| **Cluster alarm banner** | Surfaces broker `flow_control` / memory / disk alarms (currently buried in JSON) |
| **Anomaly toasts** | Diffs each 5s poll; toasts on rate spikes (>50%), backlog jumps (+1k), or consumer collapse (N→0) — proactive alerting from inside the UI |
| **DLQ age histogram** | Shows distribution of message ages: are these failures from the last 5 minutes (active incident) or a 3-day pile-up? |

### Inspect messages

| Feature | The problem it solves |
|---|---|
| **Drawer with 4 tabs** | Payload (JSON-highlighted) / Headers / Properties / AI |
| **Smart payload columns** | Auto-detect interesting top-level scalar fields (`orderId`, `customerId`, `status`, etc.) from the peeked sample and render as inline table columns. Find that one stuck order without opening every message. |
| **Trace deeplinks** | `traceparent` / `x-b3-traceid` / `x-datadog-trace-id` / `x-amzn-trace-id` → one-click open in your tracing tool. URL template configured per cluster (presets for Datadog, Sentry, Honeycomb, Jaeger, Tempo). |
| **Spring `__TypeId__` pretty-print** | Java FQCNs collapse to short class name with the full path next to them — readable at a glance instead of a 50-char wall. |
| **Cortex AI tab** | Streams Claude analysis of the message — schema check, anomalies, summary |
| **Spring AMQP header parsing** | `x-exception-message` / `x-exception-stacktrace` / `x-original-routingKey` understood natively |
| **Message clickable from error group** | Drill from "this exception" → "this specific message" instantly |

### Operate safely

| Feature | The problem it solves |
|---|---|
| **Read-only by default** | Every cluster starts with `allowMutations=false`. Server hard-blocks purge/delete/replay at the proxy layer; UI hides the buttons. Toggle on per-cluster only when you intend writes. |
| **Replay preview** | Even on a read-only cluster, you can see *exactly* what a replay would do — destinations, headers stripped, sample curl — without any mutation. The big "Execute" button is disabled, but the analysis is fully available. |
| **Encrypted-at-rest credentials** | Broker passwords stored AES-256-GCM, key from `PRABBITMQ_SECRET` |
| **Cortex insights-only** | System prompt forbids action language; no tool-calling enabled |
| **Mock cluster always present** | Synthetic, read-only escape hatch to test the UI without a broker |

### Live & navigate

- 5s polling with route-cancellation (TanStack Query)
- ⌘K command palette (fuzzy queues + exchanges + nav)
- Density modes (compact / comfortable / spacious) shift padding via CSS vars
- Theme: dark (default) / light, with amber / cyan / violet / lime accent
- All filter/sort state persists in URL params

---

## Roadmap

✅ shipped, 📋 next, 💡 backlog.

| | Feature |
|---|---|
| ✅ | Multi-cluster management with encrypted password storage |
| ✅ | DLQ Inbox + auto-grouping by exception fingerprint |
| ✅ | DLQ-aware health (idle DLQ ≠ critical) |
| ✅ | Service auto-grouping by name prefix |
| ✅ | Read-only by default with per-cluster opt-in |
| ✅ | Anomaly detector with toast notifications |
| ✅ | Cluster alarm banner |
| ✅ | DLQ age histogram |
| ✅ | DLQ replay with read-only preview mode (sample curl + destination plan) |
| ✅ | Trace-tool deeplinks (Datadog / Sentry / Honeycomb / Jaeger / Tempo presets) |
| ✅ | Spring `__TypeId__` / `__ContentTypeId__` pretty-print in inspector headers |
| ✅ | Smart payload columns auto-detected from peeked sample |
| 📋 | Per-error-group replay (currently limited by RabbitMQ HTTP API head-only consume semantics) |
| 📋 | Service naming overrides — config-file prefix→name mapping per cluster (the prefix heuristic doesn't always match Spring Cloud Stream conventions) |
| 📋 | Clickable Spring `__TypeId__` filter — one-click "find all messages of this type across queues" |
| 📋 | Cortex DLQ grouping for messages without clean stacks (LLM-clustered) |
| 💡 | Schema diff over time on DLQ payloads |
| 💡 | Cross-queue full-text search |
| 💡 | Time-travel snapshots (overview every 5 min for last 24h) |
| 💡 | Natural-language palette (`⌘K → "show me stuck queues with DLX"`) |
| 💡 | Generate `@RabbitListener` consumer code from peeked messages |

---

## Architecture

```
┌──────────┐     /api/broker/*      ┌─────────────┐   :15672/api/*    ┌──────────┐
│  React   │ ─────────────────────▶ │  Fastify    │ ────────────────▶ │ RabbitMQ │
│  SPA     │                        │  proxy      │  basic auth       │ broker   │
│  :5173   │ ─────/api/cortex/*──▶  │  :8787      │   ↓                └──────────┘
└──────────┘                        │             │   SSE
     ▲                              │             │   ↓                ┌──────────┐
     │                              │             │ ─────────────────▶ │ Anthropic│
     └─── localStorage tweaks       └─────────────┘                    └──────────┘
                                          │
                                          ▼
                                  apps/server/data/clusters.json
                                  (AES-256-GCM encrypted passwords)
```

**Key invariants:**
- Broker credentials live **only on the server**, encrypted at rest
- The browser **never sees a broker password**
- All broker mutations gated by `allowMutations` flag (default off)
- Cortex never has tool-calling enabled — text-only insights

---

## Configuration (`.env`)

| Var | Default | Notes |
|---|---|---|
| `PORT` | `8787` | Server port |
| `LOG_LEVEL` | `info` | pino log level |
| `DATA_DIR` | `./data` | Where `clusters.json` lives (relative to server CWD) |
| `PRABBITMQ_SECRET` | (empty) | Required for password persistence; otherwise an ephemeral key is used and logged with a warning |
| `RABBITMQ_URL` | (empty) | First-run env-seeding only. Once `clusters.json` exists, ignored |
| `RABBITMQ_USER` | `guest` | First-run env-seeding only |
| `RABBITMQ_PASS` | `guest` | First-run env-seeding only |
| `CLUSTER_NAME` | `default` | Display name for the env-seeded cluster |
| `ANTHROPIC_API_KEY` | (empty) | Without it, Cortex returns deterministic stub insights |
| `ANTHROPIC_MODEL` | `claude-sonnet-4-5` | |
| `ANTHROPIC_MAX_TOKENS` | `1024` | |

---

## Security notes

- **No auth on prabbitmq itself.** Assumes localhost or trusted-network deployment.
  Don't expose to the public internet without putting it behind your own auth.
- **Read-only by default.** Every cluster you add starts with `allowMutations = false`.
  Server hard-blocks writes at the proxy layer; UI hides the buttons.
- **Encryption at rest.** Broker passwords stored as `enc:v1:<iv|tag|ct>` in
  `clusters.json`, AES-256-GCM, key from `scrypt(PRABBITMQ_SECRET, salt)`.
- **No telemetry.** No analytics, no error reporting, no phone-home.

---

## Scripts

```bash
pnpm dev               # both apps in parallel (web :5173, server :8787)
pnpm build             # builds web/dist + server/dist
pnpm start             # runs the built server (also serves the built SPA)
pnpm typecheck         # tsc --noEmit across both apps
pnpm screenshots       # rebuild + capture README screenshots into docs/screenshots/
```

---

## Contributing

- `pnpm typecheck` and `pnpm build` should pass before any commit
- Stick to the existing CSS (token-driven plain CSS, no Tailwind)
- New features that touch the broker should respect `allowMutations`
- Cortex prompts go in `apps/server/src/prompts.ts` — keep them insights-only

---

## License

MIT — see [LICENSE](./LICENSE).
