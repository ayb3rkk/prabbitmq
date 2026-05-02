import path from "node:path";
import url from "node:url";
import fs from "node:fs";
import Fastify from "fastify";
import cors from "@fastify/cors";
import staticPlugin from "@fastify/static";
import { env } from "./env.js";
import { registerBrokerRoutes } from "./broker.js";
import { registerCortexRoutes } from "./cortex.js";
import { registerClusterRoutes } from "./clusters.js";
import { clusterStore, MOCK_CLUSTER_ID } from "./clusterStore.js";

const app = Fastify({ logger: { level: env.logLevel } });

await app.register(cors, { origin: true });

// First-run import from RABBITMQ_* env vars (no-op if anything already exists).
clusterStore.seedFromEnvIfEmpty();

registerClusterRoutes(app);
registerBrokerRoutes(app);
registerCortexRoutes(app);

app.get("/api/_meta", async () => {
  const active = clusterStore.list().find((c) => c.isActive);
  return {
    activeClusterId: active?.id ?? MOCK_CLUSTER_ID,
    activeClusterName: active?.name ?? "mock",
    isMock: active?.isMock ?? true,
    cortex: env.anthropicKey ? "live" : "stub",
    hasSecret: !!env.secret,
  };
});

// Serve the built web app (production single-container layout).
const __dirname = path.dirname(url.fileURLToPath(import.meta.url));
const webDist = path.resolve(__dirname, "../../web/dist");
if (fs.existsSync(webDist)) {
  await app.register(staticPlugin, { root: webDist, prefix: "/", wildcard: false });
  app.setNotFoundHandler((_req, reply) => {
    return reply.type("text/html").sendFile("index.html");
  });
}

await app.listen({ port: env.port, host: "0.0.0.0" });
const active = clusterStore.list().find((c) => c.isActive);
app.log.info(
  `prabbitmq server ready · active=${active?.name ?? "mock"} (${active?.id ?? MOCK_CLUSTER_ID}) · cortex=${env.anthropicKey ? "live" : "stub"}`
);
if (!env.secret) {
  app.log.warn(
    "PRABBITMQ_SECRET is unset — broker passwords will be encrypted with an ephemeral key and lost on restart."
  );
}
