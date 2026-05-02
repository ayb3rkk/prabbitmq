export const env = {
  port: Number(process.env.PORT ?? 8787),
  logLevel: process.env.LOG_LEVEL ?? "info",

  /** Where cluster config and any future state lives. */
  dataDir: process.env.DATA_DIR ?? "./data",

  /** Used to derive an AES-GCM key for password encryption at rest. */
  secret: process.env.PRABBITMQ_SECRET ?? process.env.HARE_SECRET ?? "",

  /** First-run seeding only — these populate the very first cluster if no
   *  clusters.json exists yet. After that they are ignored entirely. Add or
   *  edit clusters from the UI thereafter. */
  envSeedUrl: process.env.RABBITMQ_URL ?? "",
  envSeedUser: process.env.RABBITMQ_USER ?? "guest",
  envSeedPass: process.env.RABBITMQ_PASS ?? "",
  envSeedName: process.env.CLUSTER_NAME ?? "default",

  anthropicKey: process.env.ANTHROPIC_API_KEY ?? "",
  anthropicModel: process.env.ANTHROPIC_MODEL ?? "claude-sonnet-4-5",
  anthropicMaxTokens: Number(process.env.ANTHROPIC_MAX_TOKENS ?? 1024),
};

export type Env = typeof env;
