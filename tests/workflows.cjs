const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const { chromium } = require("playwright");

const shifts = [1,2,3,4].map(i => ({
  id: "s" + i, company: i === 4 ? "South" : "North",
  work: "Sample shift " + i, hours: i, date: "2026-01-0" + i
}));

async function workPage(t, entries = shifts) {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 360, height: 740 }, isMobile: true,
    hasTouch: true, serviceWorkers: "block", locale: "en-GB", reducedMotion: "reduce" });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  t.after(() => assert.deepEqual(errors, []));
  page.setDefaultTimeout(6000);
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.hostname === "localhost")
      return route.fulfill({path:path.join(__dirname, "..", url.pathname === "/" ? "index.html" : url.pathname)});
    if (process.env.TEST_EXPORTS && url.hostname === "cdn.jsdelivr.net" && /^\/npm\/(jspdf|jszip)@/.test(url.pathname)) {
      const response = await fetch(url);
      assert(response.ok);
      return route.fulfill({ body:await response.text(), contentType:"text/javascript", headers:{"access-control-allow-origin":"*"} });
    }
    return route.fulfill({body:"",contentType:"text/javascript"});
  });
  await page.addInitScript(entries => {
    localStorage.setItem("simplyPay.activeProduct","simply-pay");
    if (!localStorage.getItem("hoursLogApp.v1")) localStorage.setItem("hoursLogApp.v1", JSON.stringify({
      entries, settings:{ companies:["North","South"], defaultCompany:"North", defaultRate:"20", businessName:"Sample Studio" }
    }));
  }, entries);
  await page.goto("http://localhost/");
  return page;
}
const read = page => page.evaluate(() => JSON.parse(localStorage.getItem("hoursLogApp.v1")));
async function fits(page) {
  for (const width of [360,390,430,768,1280]) {
    await page.setViewportSize({width,height:width < 500 ? 380 : 800});
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
      [...document.querySelectorAll("dialog[open]")].every(el => el.scrollWidth <= el.clientWidth + 1)), String(width));
  }
}

test("range, individual exclusions, finalisation and refresh preserve the other work", async t => {
  const page = await workPage(t);
  const before = await read(page);
  await page.click("#newInvoice");
  await page.selectOption("#invoiceCompany","North");
  await page.fill("#billFrom","2026-01-02");
  assert.equal(await page.textContent("#invoiceTotal"),"£100.00");
  await page.fill("#billFrom","2026-01-01");
  await page.fill("#billTo","2026-01-03");
  await page.locator("#billShifts input").nth(1).uncheck();
  assert.equal(await page.textContent("#invoiceTotal"),"£80.00");
  assert.match(await page.textContent("#invoiceHelp"),/4 hrs/);
  assert.match(await page.textContent("#businessPreview"),/Sample Studio/);
  await fits(page);
  await page.locator("#invoiceForm").evaluate(form => { form.requestSubmit(); form.requestSubmit(); });
  await page.reload();
  const after = await read(page);
  assert.equal(after.invoices.length,1);
  assert.equal(after.invoices[0].total,80);
  assert.equal(after.invoices[0].status,"unpaid");
  assert.deepEqual(after.invoices[0].entries.map(e=>e.id),["s1","s3"]);
  assert.deepEqual(after.entries,[before.entries[1],before.entries[3]]);
  if (process.env.TEST_EXPORTS) {
    await page.click("[data-work-view=history]");
    await page.click(".invoice-row summary");
    for (const type of ["pdf","word"]) {
      const download = page.waitForEvent("download",{timeout:20000});
      await page.click("[data-action=download-" + type + "]");
      const bytes = fs.readFileSync(await (await download).path());
      const text = type === "pdf" ? bytes.toString("latin1") : await page.evaluate(async base64 => {
        const zip = await window.JSZip.loadAsync(base64,{base64:true});
        return zip.file("word/document.xml").async("text");
      },bytes.toString("base64"));
      assert(text.includes("£80.00") && text.includes("Sample Studio"),type);
    }
    assert.deepEqual(await read(page),after);
  }
});
