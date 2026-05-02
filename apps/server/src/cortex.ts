import type { FastifyInstance } from "fastify";
import { env } from "./env.js";
import { promptFor } from "./prompts.js";

type Kind = "cluster" | "queue" | "message";
type Intent = "diagnose" | "schema-check" | "explain" | "summarize";

interface AnalyzeBody {
  context: { kind: Kind; payload: unknown };
  intent?: Intent;
}

interface Insight {
  level: "info" | "warn" | "crit";
  title: string;
  body: string;
  code?: string;
}

const SSE_HEADERS = {
  "content-type": "text/event-stream",
  "cache-control": "no-cache, no-transform",
  connection: "keep-alive",
  "x-accel-buffering": "no",
};

const sse = (event: string, data: unknown): string =>
  `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;

// ─── Stub insights when ANTHROPIC_API_KEY is empty ──────────────────────────
// Mirrors the prototype's `cortex.jsx` heuristics so the panel still feels
// alive in MOCK_MODE / offline dev.

const stubInsights = (kind: Kind, payload: any): Insight[] => {
  if (kind === "queue" && payload) {
    const q = payload;
    if (q.health === "critical") {
      return [
        {
          level: "crit",
          title: "Queue is in critical state",
          body: `<p><b>${q.name}</b> has <code>${q.ready}</code> messages backed up with <b>${q.consumers} consumers</b> attached. Inflow is <code>${q.messageRate?.in}/s</code>.</p><p>Most likely cause: <b>consumer service is down</b>. Backlog is growing ~${(q.messageRate?.in ?? 0) * 60}/min.</p>`,
        },
        ...(q.dlx
          ? []
          : [
              {
                level: "warn" as const,
                title: "No DLX configured",
                body: `<p>This queue has no dead-letter exchange. Rejected messages will be lost. Recommend setting <code>x-dead-letter-exchange</code> to a DLX queue.</p>`,
              },
            ]),
      ];
    }
    if (q.health === "warn") {
      const ratio = q.total ? Math.round((q.unacked / q.total) * 100) : 0;
      return [
        {
          level: "warn",
          title: "Consumer slowdown detected",
          body: `<p>Unack ratio is <code>${ratio}%</code> — consumers are processing slower than expected. Out rate dropped relative to in rate.</p>`,
        },
      ];
    }
    return [
      {
        level: "info",
        title: "Queue is healthy",
        body: `<p>Throughput is steady at <code>${q.messageRate?.in}/s</code> in / <code>${q.messageRate?.out}/s</code> out, balanced across ${q.consumers} consumers.</p>`,
      },
    ];
  }

  if (kind === "message" && payload) {
    const m = payload;
    return [
      {
        level: "info",
        title: "Payload analysis",
        body: `<p>This is a <b>${m.properties?.type ?? "untyped"}</b> message (${m.payloadBytes} bytes, ${m.properties?.contentType}). Routing key <code>${m.routingKey}</code>.</p>${m.redelivered ? `<p style="color:var(--warn)">⚠ Redelivered — see <code>x-death</code> header.</p>` : ""}`,
      },
    ];
  }

  // Cluster
  return [
    {
      level: "info",
      title: "Cluster snapshot",
      body: `<p>Aggregate throughput in/out and a quick scan of queue health. Add <code>ANTHROPIC_API_KEY</code> to the server env to enable live diagnosis.</p>`,
    },
  ];
};

export const registerCortexRoutes = (app: FastifyInstance) => {
  app.post<{ Body: AnalyzeBody }>("/api/cortex/analyze", async (req, reply) => {
    const { context, intent = "diagnose" } = req.body ?? ({} as AnalyzeBody);
    if (!context?.kind) return reply.code(400).send({ error: "context.kind is required" });

    reply.raw.writeHead(200, SSE_HEADERS);
    const write = (chunk: string) => reply.raw.write(chunk);

    // Stub mode: emit pre-baked insights as if streaming, with a small delay.
    // Used when ANTHROPIC_API_KEY is unset OR when the active cluster is mock.
    if (!env.anthropicKey) {
      const insights = stubInsights(context.kind, context.payload);
      write(sse("start", { stub: true }));
      for (const ins of insights) {
        await new Promise((r) => setTimeout(r, 250));
        write(sse("insight", ins));
      }
      write(sse("done", { ok: true }));
      reply.raw.end();
      return reply;
    }

    // Live mode: stream from Anthropic, parse <insights>[...]</insights> blocks.
    try {
      const sys = promptFor(context.kind, context.payload);
      const userMsg = `Intent: ${intent}. Produce insights now.`;
      const upstream = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "anthropic-version": "2023-06-01",
          "x-api-key": env.anthropicKey,
        },
        body: JSON.stringify({
          model: env.anthropicModel,
          max_tokens: env.anthropicMaxTokens,
          temperature: 0.2,
          stream: true,
          system: sys,
          messages: [{ role: "user", content: userMsg }],
        }),
      });

      if (!upstream.ok || !upstream.body) {
        write(sse("error", { error: `upstream ${upstream.status}` }));
        write(sse("done", { ok: false }));
        reply.raw.end();
        return reply;
      }

      write(sse("start", { stub: false, model: env.anthropicModel }));

      const reader = upstream.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let textSoFar = "";

      // Parse Anthropic SSE delta events; accumulate text; whenever a complete
      // <insights>[ ... ]</insights> JSON array arrives, parse it and emit
      // each insight as a separate SSE event.
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() ?? "";
        for (const ev of events) {
          const dataLine = ev.split("\n").find((l) => l.startsWith("data:"));
          if (!dataLine) continue;
          const json = dataLine.slice(5).trim();
          if (!json || json === "[DONE]") continue;
          try {
            const payload = JSON.parse(json) as { type: string; delta?: { text?: string } };
            if (payload.type === "content_block_delta" && payload.delta?.text) {
              textSoFar += payload.delta.text;
              const m = textSoFar.match(/<insights>\s*(\[[\s\S]*?\])\s*<\/insights>/);
              if (m && m[1]) {
                try {
                  const arr = JSON.parse(m[1]) as Insight[];
                  for (const ins of arr) write(sse("insight", ins));
                  textSoFar = textSoFar.slice(m.index! + m[0].length);
                } catch {
                  /* wait for more text */
                }
              }
            }
          } catch {
            /* ignore malformed event */
          }
        }
      }
      write(sse("done", { ok: true }));
    } catch (err) {
      write(sse("error", { error: (err as Error).message }));
      write(sse("done", { ok: false }));
    }
    reply.raw.end();
    return reply;
  });
};
