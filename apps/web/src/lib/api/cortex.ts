import type { CortexContext, Insight } from "@/lib/types";

export type Intent = "diagnose" | "schema-check" | "explain" | "summarize";

interface AnalyzeOpts {
  context: CortexContext;
  intent?: Intent;
  signal?: AbortSignal;
  onInsight: (i: Insight) => void;
  onStart?: (meta: { stub?: boolean; model?: string }) => void;
  onError?: (err: string) => void;
  onDone?: () => void;
}

// Streams Server-Sent Events from /api/cortex/analyze. Calls onInsight per
// insight as they arrive so the panel types in.
export const analyzeStream = async ({
  context,
  intent = "diagnose",
  signal,
  onInsight,
  onStart,
  onError,
  onDone,
}: AnalyzeOpts): Promise<void> => {
  const res = await fetch("/api/cortex/analyze", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "text/event-stream" },
    body: JSON.stringify({ context, intent }),
    signal,
  });

  if (!res.ok || !res.body) {
    onError?.(`upstream ${res.status}`);
    onDone?.();
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const events = buffer.split("\n\n");
    buffer = events.pop() ?? "";
    for (const ev of events) {
      const lines = ev.split("\n");
      const evLine = lines.find((l) => l.startsWith("event:"));
      const dataLine = lines.find((l) => l.startsWith("data:"));
      if (!evLine || !dataLine) continue;
      const name = evLine.slice(6).trim();
      const data = (() => {
        try {
          return JSON.parse(dataLine.slice(5).trim());
        } catch {
          return null;
        }
      })();
      if (!data) continue;
      switch (name) {
        case "start":
          onStart?.(data as { stub?: boolean; model?: string });
          break;
        case "insight":
          onInsight(data as Insight);
          break;
        case "error":
          onError?.((data as { error: string }).error);
          break;
        case "done":
          onDone?.();
          return;
      }
    }
  }
  onDone?.();
};
