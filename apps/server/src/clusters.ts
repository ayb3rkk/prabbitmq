import type { FastifyInstance } from "fastify";
import { rabbitFetch, type RabbitFetchTarget } from "./broker.js";
import {
  clusterStore,
  MOCK_CLUSTER_ID,
  setStatus,
  type PublicCluster,
} from "./clusterStore.js";

interface CreateBody {
  name?: string;
  url?: string;
  user?: string;
  pass?: string;
  defaultVhost?: string;
  activate?: boolean;
  allowMutations?: boolean;
  traceUrlTemplate?: string;
}

interface UpdateBody {
  name?: string;
  url?: string;
  user?: string;
  pass?: string;
  defaultVhost?: string | null;
  allowMutations?: boolean;
  traceUrlTemplate?: string | null;
}

interface TestBody {
  url?: string;
  user?: string;
  pass?: string;
}

interface TestResult {
  ok: boolean;
  rabbitVersion?: string;
  clusterName?: string;
  error?: string;
  status?: number;
}

const validateCreate = (b: CreateBody): string | null => {
  if (!b.name?.trim()) return "name is required";
  if (!b.url?.trim()) return "url is required";
  try {
    new URL(b.url);
  } catch {
    return "url must be a valid http(s) URL";
  }
  if (!b.user?.trim()) return "user is required";
  return null;
};

const probeBroker = async (target: RabbitFetchTarget): Promise<TestResult> => {
  try {
    const res = await rabbitFetch(target, "/overview");
    if (!res.ok) {
      const text = await res.text().catch(() => res.statusText);
      return {
        ok: false,
        status: res.status,
        error:
          res.status === 401
            ? "authentication failed (check user / password)"
            : res.status === 404
            ? "management API not found at this URL — does the broker have rabbitmq_management enabled?"
            : `HTTP ${res.status}: ${text || res.statusText}`,
      };
    }
    const o = (await res.json()) as { rabbitmq_version?: string; cluster_name?: string };
    return {
      ok: true,
      rabbitVersion: o.rabbitmq_version,
      clusterName: o.cluster_name,
    };
  } catch (err) {
    return {
      ok: false,
      error: `cannot reach broker: ${(err as Error).message ?? "unknown"}`,
    };
  }
};

export const registerClusterRoutes = (app: FastifyInstance) => {
  // List
  app.get("/api/clusters", async () => {
    return { clusters: clusterStore.list() };
  });

  // Active (convenience)
  app.get("/api/clusters/active", async () => {
    const list = clusterStore.list();
    return list.find((c) => c.isActive) ?? list[0];
  });

  // Test arbitrary creds (used by Add form before saving)
  app.post<{ Body: TestBody }>("/api/clusters/test", async (req, reply) => {
    const { url, user, pass } = req.body ?? {};
    if (!url || !user) {
      return reply.code(400).send({ ok: false, error: "url and user are required" });
    }
    const result = await probeBroker({ url: url.replace(/\/+$/, ""), user, password: pass ?? null });
    return result;
  });

  // Test stored cluster (used by Manage list "Test" button)
  app.post<{ Params: { id: string } }>("/api/clusters/:id/test", async (req, reply) => {
    const { id } = req.params;
    if (id === MOCK_CLUSTER_ID) return { ok: true, mock: true };
    const c = clusterStore.getById(id);
    if (!c) return reply.code(404).send({ ok: false, error: "cluster not found" });
    const password = clusterStore.getDecryptedPassword(id);
    const result = await probeBroker({ url: c.url, user: c.user, password });
    setStatus(id, {
      status: result.ok ? "ok" : "error",
      rabbitVersion: result.rabbitVersion,
      lastError: result.error,
    });
    return result;
  });

  // Create
  app.post<{ Body: CreateBody }>("/api/clusters", async (req, reply) => {
    const body = req.body ?? {};
    const err = validateCreate(body);
    if (err) return reply.code(400).send({ error: err });
    const created = clusterStore.create({
      name: body.name!,
      url: body.url!,
      user: body.user!,
      pass: body.pass ?? "",
      defaultVhost: body.defaultVhost,
      activate: body.activate,
      allowMutations: body.allowMutations,
      traceUrlTemplate: body.traceUrlTemplate,
    });
    // Best-effort initial probe so the badge isn't "unknown" forever.
    void probeStored(created.id);
    return created;
  });

  // Update
  app.patch<{ Params: { id: string }; Body: UpdateBody }>(
    "/api/clusters/:id",
    async (req, reply) => {
      const { id } = req.params;
      if (id === MOCK_CLUSTER_ID) {
        return reply.code(400).send({ error: "the mock cluster is read-only" });
      }
      const updated = clusterStore.update(id, req.body ?? {});
      if (!updated) return reply.code(404).send({ error: "cluster not found" });
      void probeStored(id);
      return updated;
    }
  );

  // Activate
  app.post<{ Params: { id: string } }>("/api/clusters/:id/activate", async (req, reply) => {
    const { id } = req.params;
    const result = clusterStore.setActive(id);
    if (!result) return reply.code(404).send({ error: "cluster not found" });
    return result;
  });

  // Delete
  app.delete<{ Params: { id: string } }>("/api/clusters/:id", async (req, reply) => {
    const { id } = req.params;
    if (id === MOCK_CLUSTER_ID) {
      return reply.code(400).send({ error: "cannot delete the mock cluster" });
    }
    const ok = clusterStore.remove(id);
    if (!ok) return reply.code(404).send({ error: "cluster not found" });
    return { ok: true };
  });
};

// Background probe used after create/update so the dropdown badge updates
// without making the user click "Test" manually.
const probeStored = async (id: string): Promise<void> => {
  const c = clusterStore.getById(id);
  if (!c) return;
  const password = clusterStore.getDecryptedPassword(id);
  const result = await probeBroker({ url: c.url, user: c.user, password });
  setStatus(id, {
    status: result.ok ? "ok" : "error",
    rabbitVersion: result.rabbitVersion,
    lastError: result.error,
  });
};

export type { PublicCluster };
