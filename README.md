# prabbitmq

> **Pretty RabbitMQ.** A modern, AI-augmented admin UI built around debugging
> Spring/Kotlin DLQs at scale.

The default RabbitMQ Management UI treats every queue as just-another-queue.
That's fine until you have **1,000+ queues** and most of your time is spent
staring at dead-letter queues trying to figure out *which exception* caused
*which 12,000 failed messages*. **prabbitmq** is built for exactly that
problem.

```
        ┌──────────────────────────────────────────────────────────┐
        │  P  prabbitmq   cluster · pos-prod-rabbitmq  🔒 read-only │
        ├──────────┬───────────────────────────────────────────────┤
        │ Overview │  emailSent.notification.dlq                    │
        │ Services │  ─────────────────────────────────────────     │
        │ Queues   │  Error analysis (50 sampled, 1 group)          │
        │ DLQs ●   │                                                 │
        │ ...      │  [50] FileNotFoundException: file.not_found     │
        │          │       at EmailService.kt:*                      │
        │          │       at EmailSentEventConsumer.kt:*            │
        └──────────┴───────────────────────────────────────────────┘
```

---

## Why

The default RabbitMQ UI gives you:
- A list of queues with no concept of "service"
- Message peeking that dumps a giant JSON blob
- Zero awareness of which queues are DLQs
- No way to ask "what's actually broken right now?"

prabbitmq adds:
- **Service auto-grouping** — collapse 1k queues into ~30 logical buckets
  by name prefix
- **DLQ inbox** — first-class view of every dead-letter queue, ranked by
  "actually receiving rejections", not "has 0 consumers" (that's expected
  on a DLQ)
- **Error fingerprinting** — peek 50 messages from a DLQ, parse Spring
  AMQP exception headers, group by `rootClass + normalized stack frames`.
  12,419 stuck messages collapse into 1 row with the actual cause.
- **Cortex** — AI insights panel that explains what's wrong in prose,
  context-aware on cluster / queue / message
- **Read-only by default** — talks to prod safely. Mutations require an
  explicit per-cluster opt-in.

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
# 1. Install
pnpm install

# 2. Generate a secret so broker passwords persist across restarts
echo "PRABBITMQ_SECRET=$(openssl rand -hex 32)" >> .env

# 3. Run
pnpm dev          # web on :5173, server on :8787
```

Open <http://localhost:5173>. You'll see the **first-run gate** asking you to
connect a broker. Two options:

- **Add broker** → enter URL, user, password. Test connection. Save. Done.
- **Try mock cluster** → explore with realistic fixtures, no broker required.

### Behind a VPN / SSM tunnel

If your broker isn't publicly reachable (e.g. Amazon MQ for RabbitMQ in a
private VPC), use Twingate / OpenVPN / WireGuard / SSM port-forward —
prabbitmq doesn't care, it just makes outbound HTTPS requests.

For Amazon MQ specifically, the management URL is `https://b-{id}.mq.{region}.amazonaws.com`
on **port 443** (not 15672). Username/password are the broker users you set
when provisioning, usually stored in AWS Secrets Manager.

### Docker

```bash
docker compose up --build
# brings up RabbitMQ + prabbitmq, both on localhost
```

---

## Features

### Cluster overview
- 4 KPI tiles: Publish/s, Deliver/s, Ready, Unacked, with sparklines
- Throughput chart (publish vs deliver, last 60m, real rate samples)
- Cluster nodes card (memory bars, FD/socket counts)
- "Needs attention" auto-populated grid for unhealthy queues

### Queues
- Sortable table, all columns persist sort state in URL
- Filter chips: all / unhealthy / no consumers / idle
- Search across name, vhost, type
- Live polling every 5s (TanStack Query, cancels on route change)
- Filter by service prefix via `?service=foo`

### Queue detail
- 3 KPI tiles + topology diagram (publishers → exchange → queue → consumers / DLX)
- Recent messages peek (non-consuming `ack_requeue_true`)
- Bindings + full configuration kv-grid

### Message inspector (drawer)
- 4 tabs: Payload (syntax-highlighted JSON) / Headers / Properties / AI
- Esc to close, slide-in animation
- AI tab streams Cortex insights (or stub when `ANTHROPIC_API_KEY` is unset)

### **DLQ Inbox** (the headliner)
- Dedicated page filtering to all `*.dlq` queues
- Sorted by inflow / backlog / state
- DLQ-aware health: idle DLQs aren't "critical", growing-without-TTL is
- Pills: `growing, no TTL` (crit) / `active` (warn)

### **Error fingerprint grouping** (the headliner's headliner)
- Click a DLQ → "Error analysis" section
- Click "Analyze 50 messages"
- Server peeks 50 messages, parses Spring AMQP headers (`x-exception-message`,
  `x-exception-stacktrace`, `x-original-exchange`, `x-original-routingKey`),
  walks the `Caused by:` chain to the deepest cause, normalizes stack frames
  (strips line numbers and identity hashes), fingerprints by `rootClass + topFrames`
- Result: 12,419 stuck messages collapse into 1–5 root-cause buckets
- Each group: count, %, exception class, stack frames, sample messages
  clickable to open the inspector drawer

### Services
- Auto-grouped from queue names by first-segment prefix
- Per-service rollup: queue count, DLQ count, ready, in/s, out/s, issues
- Click → filtered Queues view

### Exchanges / Connections / Nodes
- Standard tables with the same density / typography conventions

### ⌘K command palette
- Fuzzy search across queues + exchanges + nav items
- Bold accent highlight on matched substring
- ↑↓ navigate, ↵ open, Esc close

### Tweaks panel
- Theme: dark / light
- Accent: amber / cyan / violet / lime
- Density: compact / comfortable / spacious (changes row + card padding)
- Cortex panel toggle
- All persisted to localStorage under `prabbitmq.tweaks.v1`

### Multi-cluster management
- Topbar dropdown lists all configured clusters with health dots
- Add / Edit / Delete / Activate / Test (all from UI)
- Mock cluster always present as a synthetic, read-only escape hatch
- Per-cluster `allowMutations` flag (default false → read-only)
- Passwords AES-256-GCM encrypted at rest

### Read-only mode (the prod-safety hammer)
- Default for every cluster: `allowMutations = false`
- Server returns `403 READ_ONLY_CLUSTER` for any mutation request
- UI hides every mutation button (purge, delete, "+ new queue", republish, nack, etc.)
- Cortex system prompt reinforces "never suggest auto-mutating"
- Toggle on per-cluster only when you intend writes

---

## Roadmap

Ordered by intended build order. ✅ shipped, 🚧 in progress, 📋 backlog.

| | Feature |
|---|---|
| ✅ | Multi-cluster management with encrypted password storage |
| ✅ | DLQ Inbox + auto-grouping by exception fingerprint |
| ✅ | DLQ-aware health (idle DLQ ≠ critical) |
| ✅ | Service auto-grouping by name prefix |
| ✅ | Read-only by default with per-cluster opt-in |
| 📋 | **DLQ replay/retry** — preview-only when read-only (shows target + curl); single + group replay when allowMutations on |
| 📋 | **Service naming overrides** — config-file prefix→name mapping per cluster, OR Cortex-inferred taxonomy (the prefix heuristic doesn't match Spring Cloud Stream conventions on every codebase) |
| 📋 | Smart payload columns + Spring `__TypeId__` pretty-print + clickable type filter |
| 📋 | Spike detector + no-consumer watcher (proactive toasts on rate jumps) |
| 📋 | Cortex DLQ grouping for messages without clean stacks (LLM-clustered) |
| 📋 | Schema diff over time on DLQ payloads (catch breaking event-contract changes) |
| 📋 | Trace-tool deeplinks from `traceparent` / `x-trace-id` headers (configurable URL templates per cluster) |
| 📋 | Cross-queue full-text search (peek + index a sample of recent messages) |
| 📋 | Time-travel snapshots (overview + queue stats every 5min for last 24h, locally stored) |
| 📋 | Natural-language palette (`⌘K → "show me stuck queues with DLX"`) |
| 📋 | Generate `@RabbitListener` consumer code from peeked messages |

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
  The server hard-blocks writes at the proxy layer; the UI hides the buttons.
- **Encryption at rest.** Broker passwords stored as `enc:v1:<iv|tag|ct>` in
  `clusters.json`, AES-256-GCM, key from `scrypt(PRABBITMQ_SECRET, salt)`.
- **No telemetry.** No analytics, no error reporting, no phone-home.

---

## Contributing

- `pnpm typecheck` and `pnpm build` should pass before any commit
- Stick to the existing CSS (token-driven plain CSS, no Tailwind)
- New features that touch the broker should respect `allowMutations`
- Cortex prompts go in `apps/server/src/prompts.ts` — keep them insights-only

---

## License

MIT — see [LICENSE](./LICENSE).
