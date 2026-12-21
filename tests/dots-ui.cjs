const { test } = require("node:test");
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { existsSync } = require("node:fs");
const path = require("node:path");

test("Dots approval requires a click and the signed-in user can disconnect on a phone", async t => {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const origin = "https://simply-pay.plexpoint.uk";
  const page = await browser.newPage({ viewport: { width: 375, height: 800 }, isMobile: true, hasTouch: true,
    reducedMotion: "reduce", serviceWorkers: "block" });
  const errors = [], actions = [];
  page.on("pageerror", e => errors.push(e.message));
  page.setDefaultTimeout(4500);
  const account = { name: "Sample", sub: "test-account", email: "example@example.test" };
  await page.addInitScript(account => localStorage.setItem("hoursLogApp.v1", JSON.stringify({ account, moneyOwed: [] })), account);
  await page.route("**/*", route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin !== origin) return route.fulfill({ body: "", contentType: "text/javascript" });
    if (url.pathname === "/api/sync") return route.fulfill({ json: { state: req.postDataJSON()?.state || null } });
    if (url.pathname === "/api/agent") {
      if (req.method() === "GET") return route.fulfill({ json: { connected: true } });
      const input = req.postDataJSON();
      actions.push(input);
      return route.fulfill({ json: input.action === "allow" ?
        { redirect: "https://chatgpt.com/connector_platform_oauth_redirect" } : { connected: false } });
    }
    const file = path.join(__dirname, "..", url.pathname === "/" ? "index.html" : url.pathname);
    return existsSync(file) ? route.fulfill({ path: file }) : route.fulfill({ status: 404 });
  });
  await page.goto(origin + "/#connect-dots?state=demo");
  await page.waitForSelector("#dotsAllow");
  assert.equal(new URL(page.url()).hash, "");
  assert.deepEqual(actions, []);
  assert.match(await page.textContent("#dotsStatus"), /example@example.test/);
  assert.ok(await page.locator("#dotsSettings").evaluate(el => el.scrollWidth <= el.clientWidth));
  await page.tap("#dotsAllow");
  await page.waitForURL("https://chatgpt.com/connector_platform_oauth_redirect");
  assert.deepEqual(actions[0], { action: "allow", sub: "test-account", request: { state: "demo" } });
  await page.goto(origin);
  await page.tap("#openSettings");
  await page.tap("#dotsDisconnect");
  await page.tap('#actionDialog [value="cancel"]');
  assert.equal(actions.length, 1);
  await page.tap("#dotsDisconnect");
  await page.tap("#actionAccept");
  await page.locator("#dotsStatus").filter({ hasText: "no longer" }).waitFor();
  assert.equal(actions[1].action, "disconnect");
  assert.deepEqual(errors, []);
});
