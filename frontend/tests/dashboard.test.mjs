import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createRequire } from "node:module";
import { test } from "node:test";
import { performance } from "node:perf_hooks";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.ST_PLAYWRIGHT_MODULE || "playwright");
const dist = resolve(process.env.ST_TEST_DIST || "dist");
const fixtures = Object.fromEntries(await Promise.all(["INFY", "HUL"].map(async ticker =>
  [ticker, JSON.parse(await readFile(`../backend/precomputed/${ticker}.json`, "utf8"))]
)));

async function run(width, exercise) {
  const browser = await chromium.launch({ executablePath: process.env.ST_BROWSER });
  try {
    const page = await browser.newPage({viewport: {width, height: 900}, reducedMotion: "reduce"});
    const requests = [];
    const errors = [];
    page.setDefaultTimeout(10000);
    let failed = false;
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/*", async route => {
      const url = new URL(route.request().url());
      const pathname = url.pathname;
      const ticker = pathname.split("/").at(-1);
      if (pathname.startsWith("/api/")) {
        requests.push(pathname);
        const headers = {"access-control-allow-origin": "*"};
        if (pathname.endsWith("/tickers")) return route.fulfill({headers, json: {tickers: ["INFY", "HUL"]}});
        if (pathname.includes("/results/") && !failed) return route.fulfill({headers, json: fixtures[ticker]});
        return route.fulfill({headers, status: 503, json: {detail: "Provider temporarily unavailable"}});
      }
      if (url.hostname !== "stock.test") return route.abort();
      return route.fulfill({path: resolve(dist, pathname === "/" ? "index.html" : pathname.slice(1))});
    });

    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Performance.enable");
    const start = performance.now();
    await page.goto("http://stock.test/");
    await page.getByText("Latest sampled close", {exact: false}).waitFor();
    const overviewMs = performance.now() - start;
    const nav = page.getByRole("navigation", {name: "Primary navigation"});
    const open = name => nav.getByRole("button", {name, exact: true}).click();
    await exercise({page, open, requests, overviewMs, cdp, fail: value => {failed = value;}});
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}

test("desktop and narrow-screen research, company errors and calendar", async () => {
  for (const width of [1440, 390, 320]) {
    await run(width, async ({page, open}) => {
      await page.keyboard.press("Tab");
      assert.equal(await page.evaluate(() => document.activeElement.textContent), "Skip to content");
      for (const name of ["Evaluation", "Model lab", "Project work", "Infosys", "Hindustan Unilever", "Overview"]) {
        await open(name);
        if (name === "Evaluation") await page.getByRole("heading", {name: "Actual vs predicted close"}).waitFor();
        if (name === "Model lab") {
          await page.getByRole("heading", {name: "Research artifacts"}).waitFor();
          await page.getByLabel("Direction window").selectOption("20");
          await page.getByText("Share of correct signs over the last 20 sessions.", {exact: false}).waitFor();
        }
        if (["Infosys", "Hindustan Unilever"].includes(name)) {
          await page.getByText("Provider temporarily unavailable").waitFor();
          await page.getByRole("button", {name: /View test data for/}).first().click();
          await page.getByRole("button", {name: /View date analysis/}).click();
          await page.getByRole("heading", {name: "Actual vs predicted closing price"}).waitFor();
        }
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} overflows at ${width}px`);
      }
    });
  }
});

test("results retry recovers and prediction failure is visible", async () => {
  await run(900, async ({page, open, fail}) => {
    await open("Evaluation");
    fail(true);
    await page.getByLabel("Ticker").selectOption("HUL");
    await page.getByRole("alert").getByText("Provider temporarily unavailable").waitFor();
    fail(false);
    await page.getByRole("button", {name: "Retry", exact: true}).click();
    await page.getByRole("heading", {name: "Actual vs predicted close"}).waitFor();
    await page.getByRole("button", {name: "Run next-session estimate"}).click();
    await page.getByText("Provider temporarily unavailable").waitFor();
  });
});

test("fixture performance and request count", async () => {
  await run(1440, async ({page, open, requests, overviewMs, cdp}) => {
    const start = performance.now();
    await open("Project work");
    await page.locator(".project-result-card .project-result-numbers").first().waitFor();
    const {metrics} = await cdp.send("Performance.getMetrics");
    const totals = Object.fromEntries(metrics.filter(m => ["JSHeapUsedSize", "Nodes", "LayoutDuration", "ScriptDuration"].includes(m.name))
      .map(m => [m.name, m.value]));
    const count = requests.filter(url => url.includes("/results/")).length;
    console.log(JSON.stringify({overviewMs, projectMs: performance.now()-start, resultRequests: count, ...totals}));
    if (process.env.ST_ENFORCE_REQUEST_BUDGET === "1") assert.equal(count, 2);
  });
});


