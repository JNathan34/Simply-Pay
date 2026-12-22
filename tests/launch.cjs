const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { chromium } = require("playwright");

let browser;
const root = path.resolve(__dirname, "..");
const fixture = {
  settings: { darkMode: true, defaultRate: "18.50", moneyOwedCurrency: "EUR" },
  moneyOwed: [{ id: "sample", person: "Sam", amount: 30 }]
};

before(async () => {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ["--host-resolver-rules=MAP accounts.google.com ~NOTFOUND, MAP cdn.jsdelivr.net ~NOTFOUND"]
  });
});
after(async () => { await browser?.close(); });

async function newPage(t, product = "money-owed", installed = false) {
  const page = await browser.newPage({
    viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, reducedMotion: "reduce",
    serviceWorkers: installed ? "allow" : "block"
  });
  const errors = [];
  page.on("pageerror", err => errors.push(err.message));
  page.setDefaultTimeout(5500);
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });
  await page.addInitScript(({ product, fixture }) => {
    if (!localStorage.getItem("hoursLogApp.v1")) {
      localStorage.setItem("simplyPay.activeProduct", product);
      localStorage.setItem("hoursLogApp.v1", JSON.stringify(fixture));
    }
  }, { product, fixture });
  if (!installed) {
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.hostname !== "localhost") return route.abort();
      return route.fulfill({ path: path.join(root, url.pathname === "/" ? "index.html" : url.pathname) });
    });
  }
  return page;
}

for (const file of ["styles.css", "app.js"]) {
  test("saved view stays private until " + file + " is ready", async t => {
    const page = await newPage(t);
    const { promise, resolve } = Promise.withResolvers();
    await page.route("**/" + file + "?*", async route => {
      await promise;
      await route.fallback();
    });
    await page.goto("http://localhost/", { waitUntil: "commit" });
    try {
      await page.waitForSelector("#launch .launch-mark");
      await page.locator("#launch .launch-mark").evaluate(image => image.decode());
      assert.match(await page.getAttribute(".launch-mark", "src"), /simply-pay-logo\.svg/);
      assert.equal(await page.locator(".launch-brand").evaluate(el => el.getAnimations().length), 0);
      await page.waitForSelector(".app-shell", { state: "attached" });
      assert(await page.isHidden(".app-shell"));
      assert(await page.isHidden("#launchRetry"));
      assert.equal(await page.locator(".launch-line").evaluate(el => getComputedStyle(el, "::after").animationName), "none");
      for (const viewport of [{ width: 360, height: 740 }, { width: 667, height: 320 }]) {
        await page.setViewportSize(viewport);
        const brand = await page.locator(".launch-brand").boundingBox();
        assert(Math.abs(brand.x + brand.width / 2 - viewport.width / 2) <= 1, "Launch brand is horizontally centred");
        assert(Math.abs(brand.y + brand.height / 2 - viewport.height / 2) <= viewport.height * 0.05);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), viewport.width);
      }
    } finally {
      resolve();
    }
    await page.waitForSelector("#launch", { state: "detached" });
    assert.equal(await page.textContent("#productTitle"), "Debt Tracker");
    assert.equal(await page.getAttribute("html", "data-theme"), "dark");
    assert(await page.isVisible("#moneyOwedContent"));
    assert(await page.isHidden("#billingContent"));
  });
}

test("PlexPoint can recover from an unavailable member list without leaving the app", async t => {
  const page = await newPage(t, "plexpoint");
  const { promise, resolve } = Promise.withResolvers();
  let requests = 0;
  await page.route("https://plexpoint.uk/**/users", async route => {
    if (++requests === 1) {
      await promise;
      return route.fulfill({ status: 503, json: {} });
    }
    return route.fulfill({ json: { users: [] } });
  });
  await page.goto("http://localhost/");
  await page.waitForSelector("#plexOpening");
  assert(await page.isHidden("#launch"));
  assert(await page.isHidden("#plexSigninPanel"));
  assert(await page.isEnabled("#productSwitcher"));
  resolve();
  await page.click("#plexRetry");
  await page.waitForSelector("#plexLiveContent");
  assert(await page.isHidden("#plexOpening"));
  assert(await page.isHidden("#plexRetry"));
  assert.equal(requests, 2);
});

test("invoice tools are fetched on demand and a failed request can be retried", async t => {
  const page = await newPage(t, "simply-pay");
  const requests = [];
  await page.route("https://cdn.jsdelivr.net/**", route => {
    requests.push(route.request().url());
    return route.abort();
  });
  await page.goto("http://localhost/");
  await page.click("#newShift");
  await page.fill("#hoursWorked", "2");
  await page.click("#saveEntry");
  await page.click("#newInvoice");
  await page.click("#createInvoice");
  await page.click(".invoice-row summary");
  assert.deepEqual(requests, []);
  for (const format of ["pdf", "pdf", "word"]) {
    const button = page.locator('[data-action="download-' + format + '"]');
    await button.click();
    await page.waitForFunction(selector => !document.querySelector(selector).disabled, '[data-action="download-' + format + '"]');
    assert.match(await page.textContent("#toast"), /try again/i);
    assert.match(requests.at(-1), format === "pdf" ? /jspdf@/ : /jszip@/);
  }
  assert.equal(requests.length, 3);
});

for (const file of ["styles.css", "app.js", "lib/allocate-payment.js"]) {
  test("failed " + file + " download offers an immediate retry and keeps saved data intact", async t => {
    const page = await newPage(t);
    const url = "**/" + file + "?*";
    await page.route(url, route => route.abort());
    await page.goto("http://localhost/");
    await page.waitForSelector("#launchRetry");
    assert.match(await page.textContent("#launchRetry"), /Check your connection/);
    assert(await page.isHidden(".app-shell"));
    await page.unroute(url);
    await page.click("#launchRetry button");
    await page.waitForSelector("#moneyOwedContent");
    assert.equal(await page.textContent("#productTitle"), "Debt Tracker");
    assert.match(await page.textContent("#moneyOwedContent"), /Sam/);
  });
}

test("an installed launch uses a complete local copy if the site stalls or goes offline", async t => {
  // A real loopback server exercises the browser's worker and Cache Storage together.
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
    ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json" };
  let stalled = false;
  const server = http.createServer((request, response) => {
    const url = new URL(request.url, "http://localhost");
    if (stalled && url.pathname === "/") return;
    const name = url.pathname === "/" ? "/index.html" : url.pathname;
    if (!/^\/(index\.html|app\.js|sw\.js|styles\.css|manifest\.webmanifest|icons\/[\w.-]+|lib\/allocate-payment\.js)$/.test(name)) {
      return response.writeHead(404).end();
    }
    const file = path.join(root, name);
    if (!fs.existsSync(file)) return response.writeHead(404).end();
    response.writeHead(200, { "Content-Type": types[path.extname(file)], "Cache-Control": "no-store" });
    fs.createReadStream(file).pipe(response);
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const page = await newPage(t, "money-owed", true);
  await page.goto("http://127.0.0.1:" + server.address().port);
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === "activated");
  const read = () => page.evaluate(() => JSON.parse(localStorage.getItem("hoursLogApp.v1")));
  const before = await read();
  stalled = true;
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector("#moneyOwedContent");
  await page.context().setOffline(true);
  await page.reload();
  await page.click("#openSettings");
  await page.waitForFunction(() => document.querySelector("#openSettings svg").getBBox().width > 0);
  assert.equal(await page.inputValue("#moneyOwedCurrency"), "EUR");
  assert.equal(await page.getAttribute("html", "data-theme"), "dark");
  const after = await read();
  assert.deepEqual(after.moneyOwed, before.moneyOwed);
  assert.deepEqual(after.settings, before.settings);
  await page.click("#settingsDone");
  await page.click("#openOwedForm");
  await page.click("#openSplit");
  await page.fill("#splitLabel","Offline sample");
  await page.fill("#splitNames","Alex");
  await page.fill("#splitTotal","12");
  await page.click("#splitSave");
  await page.reload();
  assert.equal((await read()).moneyOwed.at(-1).amount,6);
  // Even a fully cached start should paint the animation before revealing saved data.
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    window.launchEvents = [];
    document.addEventListener("animationstart", event => {
      if (event.target.closest("#launch")) window.launchEvents.push(event.animationName);
    });
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector("#launch", { state: "detached", timeout: 3000 });
  const animations = await page.evaluate(() => window.launchEvents);
  for (const name of ["launch-enter", "loading-line", "launch-out"]) {
    assert(animations.includes(name), "Missing launch animation " + name);
  }
  assert(await page.isVisible("#moneyOwedContent"));
  await page.click("#productSwitcher");
  const logos = await page.locator("#productMenu img").evaluateAll(images => Promise.all(images.map(async img => {
    await img.decode();
    return [img.naturalWidth, img.naturalHeight];
  })));
  assert.deepEqual(logos, [[256,256],[256,256],[256,256]]);
  const icons = await page.evaluate(async () => {
    const manifest = await (await fetch(document.querySelector("link[rel=manifest]").href)).json();
    const apple = document.querySelector('link[rel="apple-touch-icon"]');
    const favicon = document.querySelector('link[rel="icon"]');
    const entries = [...manifest.icons,
      { src: apple.href, sizes: apple.sizes.value, purpose: "apple" },
      { src: favicon.href, sizes: favicon.sizes.value, purpose: "shortcut" }];
    return Promise.all(entries.map(async icon => {
      if (!icon.src.endsWith(".png")) throw Error("Expected a direct launcher PNG URL " + icon.src);
      const image = new Image();
      image.src = icon.src;
      await image.decode();
      const { naturalWidth: width, naturalHeight: height } = image;
      if (icon.sizes !== width + "x" + height || width !== height) throw Error("Incorrect icon size " + icon.src);
      if (icon.purpose === "maskable") {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = width;
        const context = canvas.getContext("2d");
        context.drawImage(image, 0, 0);
        const { data } = context.getImageData(0, 0, width, height);
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] !== 255) throw Error("Maskable icon has transparent pixels");
          // The mint mark is brighter than the teal background in the green channel.
          if (data[i + 1] <= 145) continue;
          const x = (i / 4) % width + .5 - width / 2;
          const y = Math.floor(i / 4 / width) + .5 - width / 2;
          if (x * x + y * y > (width * .4) ** 2) throw Error("Launcher mask clips the logo");
        }
      }
      return icon.purpose + "-" + width;
    }));
  });
  for (const expected of ["any-192", "any-384", "any-512", "any-1024", "maskable-192", "maskable-384",
    "maskable-512", "maskable-1024", "apple-1024", "shortcut-512"]) {
    assert(icons.includes(expected), "Missing offline icon " + expected);
  }
  stalled = false;
  await page.context().setOffline(false);
  await page.reload();
  assert.equal((await read()).moneyOwed.length,2);
  assert.equal((await read()).moneyOwed.at(-1).amount,6);
});
