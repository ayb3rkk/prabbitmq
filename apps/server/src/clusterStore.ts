// File-backed cluster registry with AES-GCM encrypted passwords. One server
// instance = one active broker at a time, but you can have many configured
// and switch between them. The "mock" cluster is synthetic — never persisted
// — and is always present so the app is usable with no broker at all.

import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  scryptSync,
} from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { env } from "./env.js";

const FILE_VERSION = 1 as const;
const ENC_PREFIX = "enc:v1:";

export interface StoredCluster {
  id: string;
  name: string;
  url: string;
  user: string;
  /** Encrypted at rest. Never returned to the client. */
  passEnc: string | null;
  defaultVhost?: string;
  /** When false (or undefined), the server blocks all broker-mutating operations
   *  for this cluster (purge, delete, etc.). Default: false. Must be
   *  explicitly opted in via the cluster form to enable mutations. */
  allowMutations?: boolean;
  /** URL template for opening trace IDs found in message headers. The string
   *  `{trace}` is substituted with the extracted trace ID. Examples:
   *    https://app.datadoghq.com/apm/trace/{trace}
   *    https://your-org.sentry.io/performance/trace/{trace}/
   *  Empty/undefined disables the deeplink. */
  traceUrlTemplate?: string;
  createdAt: number;
  updatedAt: number;
}

interface FileShape {
  version: typeof FILE_VERSION;
  activeId: string;
  clusters: StoredCluster[];
}

export interface PublicCluster {
  id: string;
  name: string;
  url: string;
  user: string;
  defaultVhost?: string;
  isActive: boolean;
  isMock: boolean;
  hasPassword: boolean;
  /** Read-only is the default; clients use this to gate mutation buttons. */
  allowMutations: boolean;
  traceUrlTemplate?: string;
  status: "ok" | "error" | "unknown";
  rabbitVersion?: string;
  lastTestedAt?: number;
  lastError?: string;
}

export const MOCK_CLUSTER_ID = "mock";

// ─── Crypto ─────────────────────────────────────────────────────────────────

let warnedMissingSecret = false;
const ephemeralFallbackKey = randomBytes(32);

const getKey = (): Buffer => {
  if (env.secret) {
    // Salt string is intentionally stable across renames — changing it
    // would invalidate every existing encrypted password on disk. (Original
    // value kept from an earlier project name.)
    return scryptSync(env.secret, "hare-cluster-store-v1", 32);
  }
  if (!warnedMissingSecret) {
    warnedMissingSecret = true;
    // eslint-disable-next-line no-console
    console.warn(
      "⚠ PRABBITMQ_SECRET is not set — passwords are encrypted with an ephemeral key " +
        "and will be unreadable after restart. Set PRABBITMQ_SECRET in .env for persistence."
    );
  }
  return ephemeralFallbackKey;
};

const encrypt = (plain: string): string => {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getKey(), iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ENC_PREFIX + Buffer.concat([iv, tag, ct]).toString("base64");
};

const decrypt = (blob: string): string | null => {
  if (!blob.startsWith(ENC_PREFIX)) return null;
  try {
    const buf = Buffer.from(blob.slice(ENC_PREFIX.length), "base64");
    const iv = buf.subarray(0, 12);
    const tag = buf.subarray(12, 28);
    const ct = buf.subarray(28);
    const decipher = createDecipheriv("aes-256-gcm", getKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
};

// ─── File I/O ───────────────────────────────────────────────────────────────

const filePath = `${env.dataDir.replace(/\/+$/, "")}/clusters.json`;

const emptyFile = (): FileShape => ({
  version: FILE_VERSION,
  activeId: MOCK_CLUSTER_ID,
  clusters: [],
});

let cache: FileShape | null = null;

const load = (): FileShape => {
  if (cache) return cache;
  if (!existsSync(filePath)) {
    cache = emptyFile();
    return cache;
  }
  try {
    const raw = JSON.parse(readFileSync(filePath, "utf8")) as FileShape;
    if (raw.version !== FILE_VERSION) {
      // No migrations yet; future versions live here.
      cache = emptyFile();
      return cache;
    }
    cache = raw;
    return cache;
  } catch {
    cache = emptyFile();
    return cache;
  }
};

const save = (data: FileShape): void => {
  const dir = dirname(filePath);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  writeFileSync(filePath, JSON.stringify(data, null, 2), "utf8");
  cache = data;
};

// ─── Status cache (in-memory) ───────────────────────────────────────────────

interface StatusEntry {
  status: "ok" | "error" | "unknown";
  rabbitVersion?: string;
  lastTestedAt: number;
  lastError?: string;
}

const statusCache = new Map<string, StatusEntry>();

export const setStatus = (id: string, entry: Omit<StatusEntry, "lastTestedAt">): void => {
  statusCache.set(id, { ...entry, lastTestedAt: Date.now() });
};

const getStatus = (id: string): Partial<StatusEntry> => statusCache.get(id) ?? {};

// ─── Public ─────────────────────────────────────────────────────────────────

const mockCluster = (active: boolean): PublicCluster => ({
  id: MOCK_CLUSTER_ID,
  name: "mock",
  url: "mock://fixtures",
  user: "—",
  isActive: active,
  isMock: true,
  hasPassword: false,
  // Mock cluster is also read-only by default — symmetric with real clusters,
  // and there's no real upside to letting it differ.
  allowMutations: false,
  // Demo trace template so the deeplink pill renders in the screenshot.
  traceUrlTemplate: "https://example.com/trace/{trace}",
  status: "ok",
  rabbitVersion: "3.13.4-mock",
});

const toPublic = (c: StoredCluster, activeId: string): PublicCluster => {
  const s = getStatus(c.id);
  return {
    id: c.id,
    name: c.name,
    url: c.url,
    user: c.user,
    defaultVhost: c.defaultVhost,
    isActive: c.id === activeId,
    isMock: false,
    hasPassword: !!c.passEnc,
    // Default is false — undefined/missing in older records reads as false too.
    allowMutations: c.allowMutations === true,
    traceUrlTemplate: c.traceUrlTemplate || undefined,
    status: s.status ?? "unknown",
    rabbitVersion: s.rabbitVersion,
    lastTestedAt: s.lastTestedAt,
    lastError: s.lastError,
  };
};

const newId = (): string =>
  "c_" + Date.now().toString(36) + "_" + randomBytes(3).toString("hex");

export const clusterStore = {
  list(): PublicCluster[] {
    const data = load();
    return [
      mockCluster(data.activeId === MOCK_CLUSTER_ID),
      ...data.clusters.map((c) => toPublic(c, data.activeId)),
    ];
  },

  getActive(): { kind: "mock" } | { kind: "real"; cluster: StoredCluster; password: string | null } {
    const data = load();
    if (data.activeId === MOCK_CLUSTER_ID) return { kind: "mock" };
    const c = data.clusters.find((x) => x.id === data.activeId);
    if (!c) return { kind: "mock" };
    const password = c.passEnc ? decrypt(c.passEnc) : null;
    return { kind: "real", cluster: c, password };
  },

  isActiveReadOnly(): boolean {
    const a = this.getActive();
    if (a.kind === "mock") return true;
    return a.cluster.allowMutations !== true;
  },

  getById(id: string): StoredCluster | null {
    if (id === MOCK_CLUSTER_ID) return null;
    const data = load();
    return data.clusters.find((c) => c.id === id) ?? null;
  },

  getDecryptedPassword(id: string): string | null {
    const c = this.getById(id);
    if (!c?.passEnc) return null;
    return decrypt(c.passEnc);
  },

  create(input: {
    name: string;
    url: string;
    user: string;
    pass: string;
    defaultVhost?: string;
    activate?: boolean;
    allowMutations?: boolean;
    traceUrlTemplate?: string;
  }): PublicCluster {
    const data = load();
    const now = Date.now();
    const cluster: StoredCluster = {
      id: newId(),
      name: input.name.trim(),
      url: input.url.trim().replace(/\/+$/, ""),
      user: input.user,
      passEnc: input.pass ? encrypt(input.pass) : null,
      defaultVhost: input.defaultVhost?.trim() || undefined,
      // Read-only is the safe default. Mutations are an explicit opt-in.
      allowMutations: input.allowMutations === true,
      traceUrlTemplate: input.traceUrlTemplate?.trim() || undefined,
      createdAt: now,
      updatedAt: now,
    };
    data.clusters.push(cluster);
    if (input.activate || data.clusters.length === 1) {
      data.activeId = cluster.id;
    }
    save(data);
    return toPublic(cluster, data.activeId);
  },

  update(
    id: string,
    patch: {
      name?: string;
      url?: string;
      user?: string;
      pass?: string; // only re-encrypt if provided & non-empty
      defaultVhost?: string | null;
      allowMutations?: boolean;
      traceUrlTemplate?: string | null;
    }
  ): PublicCluster | null {
    const data = load();
    const c = data.clusters.find((x) => x.id === id);
    if (!c) return null;
    if (patch.name != null) c.name = patch.name.trim();
    if (patch.url != null) c.url = patch.url.trim().replace(/\/+$/, "");
    if (patch.user != null) c.user = patch.user;
    if (patch.pass != null && patch.pass !== "") c.passEnc = encrypt(patch.pass);
    if (patch.defaultVhost === null) c.defaultVhost = undefined;
    else if (patch.defaultVhost !== undefined) c.defaultVhost = patch.defaultVhost.trim() || undefined;
    if (patch.allowMutations !== undefined) c.allowMutations = patch.allowMutations === true;
    if (patch.traceUrlTemplate === null) c.traceUrlTemplate = undefined;
    else if (patch.traceUrlTemplate !== undefined)
      c.traceUrlTemplate = patch.traceUrlTemplate.trim() || undefined;
    c.updatedAt = Date.now();
    statusCache.delete(id); // url/creds may have changed; force re-test
    save(data);
    return toPublic(c, data.activeId);
  },

  remove(id: string): boolean {
    const data = load();
    const idx = data.clusters.findIndex((c) => c.id === id);
    if (idx < 0) return false;
    data.clusters.splice(idx, 1);
    if (data.activeId === id) {
      data.activeId = data.clusters[0]?.id ?? MOCK_CLUSTER_ID;
    }
    statusCache.delete(id);
    save(data);
    return true;
  },

  setActive(id: string): PublicCluster | null {
    const data = load();
    if (id === MOCK_CLUSTER_ID) {
      data.activeId = id;
      save(data);
      return mockCluster(true);
    }
    const c = data.clusters.find((x) => x.id === id);
    if (!c) return null;
    data.activeId = id;
    save(data);
    return toPublic(c, data.activeId);
  },

  // Idempotent first-run import from RABBITMQ_* env vars. Runs at server boot.
  // If anything is already configured, this is a no-op.
  seedFromEnvIfEmpty(): void {
    const data = load();
    if (data.clusters.length > 0) return;
    if (!env.envSeedUrl) return;
    const cluster: StoredCluster = {
      id: newId(),
      name: env.envSeedName,
      url: env.envSeedUrl.replace(/\/+$/, ""),
      user: env.envSeedUser,
      passEnc: env.envSeedPass ? encrypt(env.envSeedPass) : null,
      defaultVhost: undefined,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    data.clusters.push(cluster);
    data.activeId = cluster.id;
    save(data);
  },
};

export type { FileShape };
