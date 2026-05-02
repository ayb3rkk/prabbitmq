# Single-container layout: Fastify serves the built Vite SPA at the same
# origin as /api/*. Multi-stage build keeps the final image minimal.

FROM node:20-alpine AS base
RUN corepack enable && corepack prepare pnpm@10.33.2 --activate
WORKDIR /app

# ── deps ─────────────────────────────────────────────────────────────────
FROM base AS deps
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml* tsconfig.base.json ./
COPY apps/web/package.json apps/web/
COPY apps/server/package.json apps/server/
RUN pnpm install --frozen-lockfile=false

# ── build ────────────────────────────────────────────────────────────────
FROM deps AS build
COPY apps ./apps
RUN pnpm --filter @prabbitmq/web run build && pnpm --filter @prabbitmq/server run build

# ── runtime ──────────────────────────────────────────────────────────────
FROM node:20-alpine AS runtime
RUN corepack enable && corepack prepare pnpm@10.33.2 --activate
WORKDIR /app
ENV NODE_ENV=production

COPY --from=build /app/package.json /app/pnpm-workspace.yaml /app/tsconfig.base.json ./
COPY --from=build /app/apps/web/package.json apps/web/
COPY --from=build /app/apps/web/dist apps/web/dist
COPY --from=build /app/apps/server/package.json apps/server/
COPY --from=build /app/apps/server/dist apps/server/dist
RUN pnpm install --prod --filter @prabbitmq/server --frozen-lockfile=false

EXPOSE 8787
CMD ["node", "apps/server/dist/index.js"]
