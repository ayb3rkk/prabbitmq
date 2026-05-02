// Screenshot capture for the README, run via:
//
//   pnpm screenshots
//
// Spins up an isolated server on PORT=8788 with a fresh DATA_DIR (so the
// mock cluster is automatically active and no prod data is reachable),
// hits a handful of URLs with a headless Chromium, and writes PNGs to
// docs/screenshots/.

import { spawn } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { chromium } from "playwright";

const ROOT = resolve(import.meta.dirname, "..");
const OUT_DIR = resolve(ROOT, "docs/screenshots");
const DATA_DIR = "/tmp/prabbitmq-screenshots";
const PORT = 8788;
const ORIGIN = `http://localhost:${PORT}`;
const VIEWPORT = { width: 1440, height: 900 };

// ─── Server lifecycle ───────────────────────────────────────────────────────

const startServer = async () => {
  rmSync(DATA_DIR, { recursive: true, force: true });
  mkdirSync(DATA_DIR, { recursive: true });

  console.log(`[ss] starting server on :${PORT}, DATA_DIR=${DATA_DIR}`);
  const proc = spawn("node", ["apps/server/dist/index.js"], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT), DATA_DIR, RABBITMQ_URL: "" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  proc.stdout.on("data", (d) => process.stdout.write(`[server] ${d}`));
  proc.stderr.on("data", (d) => process.stderr.write(`[server!] ${d}`));

  // Wait until /api/_meta responds.
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(`${ORIGIN}/api/_meta`);
      if (r.ok) {
        const meta = await r.json();
        console.log(`[ss] server ready: cluster=${meta.activeClusterName}, mock=${meta.isMock}`);
        return proc;
      }
    } catch {
      /* keep retrying */
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  proc.kill("SIGKILL");
  throw new Error("server did not become ready in time");
};

// ─── Helpers ────────────────────────────────────────────────────────────────

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const dismissTweaksFAB = async (page) => {
  // The floating Tweaks settings button bottom-right; its panel can be open
  // accidentally on first paint. Make sure it isn't.
  const open = await page.locator(".tweaks").count();
  if (open > 0) await page.locator(".tweaks .icon-btn").first().click();
};

const screenshot = async (page, name, fullPage = false) => {
  await wait(400); // a beat for animations / chart smoothing
  await dismissTweaksFAB(page);
  const path = `${OUT_DIR}/${name}.png`;
  await page.screenshot({ path, fullPage });
  console.log(`[ss] wrote ${path}`);
};

// ─── Capture ────────────────────────────────────────────────────────────────

const main = async () => {
  mkdirSync(OUT_DIR, { recursive: true });
  const server = await startServer();

  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const ctx = await browser.newContext({
      viewport: VIEWPORT,
      deviceScaleFactor: 2,
      colorScheme: "dark",
    });
    const page = await ctx.newPage();

    // 0. Capture FirstRunGate first (it's a screenshot-worthy state)
    await page.goto(`${ORIGIN}/`);
    await page.waitForSelector(".firstrun-card", { timeout: 8_000 });
    await screenshot(page, "00-first-run");

    // Dismiss FirstRunGate so the rest of the screenshots show real content.
    const tryMockBtn = page.locator("text=Try mock cluster");
    await tryMockBtn.click();
    await page.waitForSelector(".kpi-value", { timeout: 8_000 });

    // From here on we navigate via the in-app sidebar to avoid retriggering
    // FirstRunGate (its dismissal is component-local state, lost on reload).

    // 1. Cluster overview
    await wait(1500); // let polling fill sparklines
    await screenshot(page, "01-overview");

    // 2. Queues list
    await page.locator(".nav-item:has-text('Queues')").first().click();
    await page.waitForSelector(".tbl tbody tr", { timeout: 8_000 });
    await screenshot(page, "02-queues");

    // 3. DLQs page
    await page.locator(".nav-item:has-text('DLQs')").first().click();
    await page.waitForSelector(".tbl tbody tr", { timeout: 8_000 });
    await screenshot(page, "03-dlqs");

    // 4. Queue detail with error analysis (DLQ) — click first row
    await page.locator(".tbl tbody tr").first().click();
    await page.waitForSelector(".queue-detail-grid", { timeout: 8_000 });
    await wait(400);
    const analyzeBtn = page.locator("button:has-text('Analyze')").first();
    if ((await analyzeBtn.count()) > 0) {
      await analyzeBtn.click();
      await page.waitForSelector(".error-group", { timeout: 8_000 }).catch(() => {});
      await wait(1200);
    }
    await screenshot(page, "04-queue-detail-error-groups", true);

    // 5. Services page
    await page.locator(".nav-item:has-text('Services')").first().click();
    await page.waitForSelector(".tbl tbody tr", { timeout: 8_000 });
    await screenshot(page, "05-services");

    // 6. Cluster dropdown opened
    await page.locator(".nav-item:has-text('Overview')").first().click();
    await page.waitForSelector(".kpi-value", { timeout: 8_000 });
    await page.locator(".brand-cluster-btn").click();
    await wait(300);
    await screenshot(page, "06-cluster-dropdown");

    // 7. Add cluster modal
    await page.locator("button:has-text('Add cluster')").first().click();
    await page.waitForSelector(".modal", { timeout: 4_000 });
    await screenshot(page, "07-add-cluster-modal");

    // 8. Replay modal (preview, since mock cluster is read-only)
    await page.locator(".modal .icon-btn").first().click();
    await wait(300);
    await page.locator(".nav-item:has-text('DLQs')").first().click();
    await page.waitForSelector(".tbl tbody tr", { timeout: 8_000 });
    await page.locator(".tbl tbody tr").first().click();
    await page.waitForSelector(".queue-detail-grid", { timeout: 8_000 });
    await page.locator("button:has-text('Replay')").first().click();
    await page.waitForSelector(".replay-plan", { timeout: 8_000 });
    await wait(500);
    await screenshot(page, "08-replay-plan-readonly");
    await page.locator(".modal .icon-btn").first().click();
    await wait(300);

    // 9. Message inspector — Headers tab with trace deeplink + Spring TypeId pretty
    await page.waitForSelector("table.tbl tbody tr", { timeout: 8_000 });
    const peekRow = page.locator(".content-body table.tbl tbody tr").nth(1);
    if ((await peekRow.count()) > 0) {
      await peekRow.first().click();
      await page.waitForSelector(".drawer", { timeout: 8_000 });
      await page.locator(".drawer-tab:has-text('headers')").click();
      await wait(400);
      await screenshot(page, "09-message-headers-trace");
      // Close drawer via Esc key.
      await page.keyboard.press("Escape");
      await wait(300);
    }

    // 10. Smart payload columns on a regular (non-DLQ) queue with rich JSON
    await page.locator(".nav-item:has-text('Queues')").first().click();
    await page.waitForSelector(".tbl tbody tr", { timeout: 8_000 });
    // Find row "orders.created" — has structured payloads
    const ordersRow = page.locator(".tbl tbody tr").filter({ hasText: "orders.created" }).first();
    if ((await ordersRow.count()) > 0) {
      await ordersRow.click();
      await page.waitForSelector(".queue-detail-grid", { timeout: 8_000 });
      // Scroll the recent messages section into view by scrolling content area
      await page.evaluate(() => {
        const el = document.querySelector(".content");
        if (el) el.scrollTop = 400;
      });
      await wait(500);
      await screenshot(page, "10-smart-payload-columns");
    }
  } finally {
    await browser?.close();
    server.kill("SIGTERM");
  }
};

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
