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
  await page.fill("#billTo","2026-01-01");
  assert.match(await page.textContent("#invoiceHelp"),/earlier date/);
  await page.fill("#billFrom","2026-01-01");
  await page.locator("#billShifts input").uncheck();
  assert.match(await page.textContent("#invoiceHelp"),/Select at least/);
  assert(await page.isDisabled("#createInvoice"));
  await page.locator("#billShifts input").check();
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
    await verifyExports(page,["£80.00","Sample Studio"]);
    assert.deepEqual(await read(page),after);
  }
});

test("clock entry, explicit overnight, batch weekdays and a saved company rate", async t => {
  const page = await workPage(t, []);
  await page.click("[data-work-view=week]");
  await page.locator("[data-week-day]").first().click();
  await page.fill("#workDescription", "Evening cover");
  await page.selectOption("#chargeType","clock");
  await page.fill("#shiftStart","22:00");
  await page.fill("#shiftEnd","06:00");
  assert(await page.isDisabled("#saveEntry"));
  await page.check("#overnight");
  await page.fill("#breakMinutes","480");
  assert(await page.isDisabled("#saveEntry"));
  await page.fill("#breakMinutes","30");
  await page.fill("#shiftRate","24");
  await page.check("#rememberRate");
  await page.click("#multiShift summary");
  await page.locator("#weekDays input").first().check();
  assert.match(await page.textContent("#shiftPreview"), /7h 30m · £360.00/);
  await fits(page);
  await page.click("#saveEntry");
  await page.reload();
  const work = (await read(page)).entries;
  assert.equal(work.length,2);
  assert.notEqual(work[0].date,work[1].date);
  assert(work.every(e=>e.hourlyRate===24 && e.hours===7.5 && e.timing.unpaid===30));
  await page.click("#newShift");
  assert.equal(await page.inputValue("#shiftRate"),"24");
  assert.equal(await page.inputValue("#workDescription"),"Evening cover");
  await page.selectOption("#entryCompany","South");
  assert.equal(await page.inputValue("#shiftRate"),"20");
  await page.click("#repeatShift");
  assert.equal(await page.inputValue("#shiftStart"),"22:00");
  assert(await page.isChecked("#overnight"));
  await page.click("#cancelEdit");
  await page.click("#editRate");
  await page.fill("#defaultRate","50");
  await page.click("#settingsDone");
  await page.reload();
  assert.equal(await page.textContent("#summaryTotal"),"£360.00");
  assert.deepEqual((await read(page)).entries,work);
});

async function verifyExports(page,expected) {
  for (const type of ["pdf","word"]) {
    const download = page.waitForEvent("download",{timeout:20000});
    await page.click("[data-action=download-" + type + "]");
    const bytes = fs.readFileSync(await (await download).path());
    const text = type === "pdf" ? bytes.toString("latin1") : await page.evaluate(async base64 => {
      const zip = await window.JSZip.loadAsync(base64,{base64:true});
      return zip.file("word/document.xml").async("text");
    },bytes.toString("base64"));
    assert(expected.every(value => text.includes(value)),type);
  }
}

test("cumulative received amount is bounded, survives refresh and preserves the final invoice", async t => {
  const page = await workPage(t,shifts.slice(0,2));
  await page.click("#newInvoice");
  await page.click("#cancelInvoice");
  assert.equal((await read(page)).invoices.length,0);
  await page.click("#newInvoice");
  await page.click("#createInvoice");
  const original = (await read(page)).invoices[0];
  const open = async () => {
    await page.click(".invoice-row summary");
    await page.click("[data-action=receipt]");
  };
  await open();
  await page.fill("#receivedTotal","60.01");
  await page.click("#saveReceipt");
  assert(await page.isVisible("#receiptDialog"));
  await page.fill("#receivedTotal","20.25");
  assert.match(await page.textContent("#remainingTotal"),/£39.75/);
  await page.locator("#receiptForm").evaluate(form=>{form.requestSubmit();form.requestSubmit();});
  await page.reload();
  await page.click("[data-work-view=history]");
  await page.selectOption("#invoiceFilter","part-paid");
  assert.match(await page.textContent(".invoice-row summary"),/Part-paid/);
  await page.click(".invoice-row summary");
  if (process.env.TEST_EXPORTS) await verifyExports(page,["£60.00","£20.25","£39.75"]);
  const stored=(await read(page)).invoices[0];
  assert.equal(stored.receivedMinor,2025);
  assert.equal(stored.receiptChanges.length,1);
  await page.click("[data-action=receipt]");
  await page.fill("#receivedTotal","15");
  await page.click("#saveReceipt");
  await page.click(".invoice-row summary");
  await page.click("[data-action=mark-paid]");
  await page.selectOption("#invoiceFilter","paid");
  await page.click(".invoice-row summary");
  await page.click("[data-action=mark-unpaid]");
  const final=await read(page);
  assert.equal(final.invoices.length,1);
  assert.equal(final.invoices[0].id,original.id);
  assert.equal(final.invoices[0].number,original.number);
  assert.deepEqual(final.invoices[0].entries,original.entries);
  assert.equal(final.invoices[0].total,60);
  assert.equal(final.invoices[0].receivedMinor,1500);
  assert.equal(final.invoices[0].status,"part-paid");
});
