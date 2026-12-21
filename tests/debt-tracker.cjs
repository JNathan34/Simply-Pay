const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const { chromium } = require("playwright");

const root = path.resolve(__dirname, "..");
const origin = "http://127.0.0.1:8799";
const records = [
  { id: "alex", person: "Alex Smith", amount: 60, reason: "Lunch", createdDate: "2026-08-01",
    payments: [{ id: "first", amount: 20, date: "2026-08-02" }] },
  { id: "alexa", person: "Alexa Brown", amount: 20, reason: "Parking", createdDate: "2026-09-01" },
  { id: "sam", person: "Sám Taylor", amount: 35, reason: "Tickets",
    payments: [{ id: "old", amount: 35, date: "2026-02-01" }] },
];

async function fixture(t, width = 1280, moneyOwed = records) {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const context = await browser.newContext({
    viewport: { width, height: 780 }, hasTouch: width <= 600, isMobile: width <= 600,
    locale: "en-GB", reducedMotion: "reduce", serviceWorkers: "block",
    storageState: { cookies: [], origins: [{ origin, localStorage: [
      { name: "simplyPay.activeProduct", value: "money-owed" },
      { name: "hoursLogApp.v1", value: JSON.stringify({ moneyOwed, settings: { darkMode: width === 320 } }) }
    ] }] }
  });
  await context.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.fulfill({ contentType: "text/javascript", body: "" });
    const file = path.join(root, url.pathname === "/" ? "index.html" : url.pathname);
    return fs.existsSync(file) ? route.fulfill({ path: file }) : route.fulfill({ status: 404, body: "" });
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  t.after(() => assert.deepEqual(errors, []));
  page.setDefaultTimeout(4000);
  await page.goto(origin);
  return page;
}

const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem("hoursLogApp.v1")).moneyOwed);
const people = page => page.locator(".owed-name strong").allTextContents();

test("only open balances are counted, searchable and sortable, with settled history available on demand", async t => {
  const page = await fixture(t);
  assert.deepEqual(await people(page), ["Alex Smith", "Alexa Brown"]);
  assert.equal(await page.textContent("#owedTotal"), "£60.00");
  await page.selectOption("#owedSort", "new");
  assert.deepEqual(await people(page), ["Alexa Brown", "Alex Smith"]);
  await page.fill("#owedSearch", "lUnCH");
  assert.deepEqual(await people(page), ["Alex Smith"]);
  await page.fill("#owedSearch", "Sam");
  assert.deepEqual(await people(page), []);
  await page.click("#owedSettled");
  assert.deepEqual(await people(page), ["Sám Taylor"]);
  assert.equal(await page.textContent(".owed-value"), "Settled");
  await page.reload();
  assert.deepEqual(await people(page), ["Alex Smith", "Alexa Brown"]);
});

test("name suggestions work by touch and keyboard, preserve history and never merge a near match automatically", async t => {
  const page = await fixture(t, 375);
  await page.tap("#openOwedForm");
  await page.fill("#owedPerson", "sam");
  await page.tap('[data-match-id="sam"]');
  assert.equal(await page.inputValue("#owedPerson"), "Sám Taylor");
  await page.fill("#owedAmount", "7.25");
  await page.fill("#owedReason", "Bus");
  await page.tap("#owedSubmit");
  assert.deepEqual(await people(page), ["Alex Smith", "Alexa Brown", "Sám Taylor"]);
  const sam = (await saved(page)).find(person => person.id === "sam");
  assert.equal(sam.payments[0].id, "old");
  assert.equal(sam.items.length, 2);
  await page.tap("#openOwedForm");
  await page.fill("#owedPerson", "Alxe");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  assert.equal(await page.inputValue("#owedPerson"), "Alex Smith");
  await page.fill("#owedAmount", "10");
  await page.tap("#owedSubmit");
  await page.tap("#openOwedForm");
  await page.fill("#owedPerson", "Alix");
  assert.ok(await page.isVisible('[data-match-id="alex"]'));
  await page.keyboard.press("Escape");
  assert.ok(await page.isVisible("#owedEditor"));
  await page.fill("#owedAmount", "2");
  await page.tap("#owedSubmit");
  await page.tap("#openOwedForm");
  await page.fill("#owedPerson", "  ALEX   smith ");
  assert.match(await page.textContent("#owedNameHint"), /existing record/);
  await page.fill("#owedAmount", "3");
  await page.tap("#owedSubmit");
  const debts = await saved(page);
  assert.equal(debts.length, 4);
  assert.equal(debts.find(d => d.id === "alex").amount, 73);
  assert.equal(debts.find(d => d.person === "Alix").amount, 2);
});

test("partial and final payments, date changes, reopening and item edits survive reload", async t => {
  const page = await fixture(t, 320);
  await page.click('[data-owed-id="alex"]');
  await page.click("#owedChangeDate");
  await page.fill("#owedCreatedDate", "2026-03-23");
  await page.click("#owedCreatedDateForm button");
  await page.click("#openOwedPayment");
  assert.equal(await page.inputValue("#owedPaymentItem"), "alex");
  await page.fill("#owedPaymentAmount", "41");
  await page.click("#owedPaymentSubmitText");
  assert.ok(await page.isVisible("#owedEditor"));
  await page.fill("#owedPaymentAmount", "15.25");
  await page.click("#owedPaymentSubmitText");
  assert.equal(await page.textContent("#owedBalance"), "£24.75");
  await page.click("#openOwedPayment");
  await page.click("#owedPayFull");
  assert.equal(await page.inputValue("#owedPaymentAmount"), "24.75");
  await page.click("#owedPaymentSubmitText");
  assert.deepEqual(await people(page), ["Alexa Brown"]);
  await page.reload();
  assert.equal((await saved(page))[0].createdDate, "2026-03-23");
  await page.click("#owedSettled");
  await page.click('[data-owed-id="alex"]');
  await page.click("#owedHistory summary");
  await page.locator('[data-owed-payment-action="edit"]').first().click();
  await page.fill("#owedPaymentAmount", "14.75");
  await page.click("#owedPaymentSubmitText");
  await page.click("#owedOpen");
  await page.click('[data-owed-id="alex"]');
  assert.equal(await page.textContent("#owedBalance"), "£10.00");
  await page.click('[data-owed-item-action="edit"]');
  await page.fill("#owedAmount", "49");
  await page.click("#owedSubmit");
  assert.ok(await page.isVisible("#owedEditor"));
  await page.fill("#owedAmount", "55");
  await page.click("#owedSubmit");
  await page.click("#openOwedItem");
  await page.fill("#owedAmount", "8.50");
  await page.fill("#owedReason", "Train");
  await page.click("#owedSubmit");
  await page.click("#openOwedPayment");
  assert.equal(await page.inputValue("#owedPaymentItem"), "");
  await page.selectOption("#owedPaymentItem", { index: 2 });
  await page.click("#owedPayFull");
  assert.equal(await page.inputValue("#owedPaymentAmount"), "8.50");
  await page.click("#owedPaymentSubmitText");
  assert.equal(await page.textContent("#owedBalance"), "£5.00");
  await page.reload();
  assert.equal(await page.textContent("#owedTotal"), "£25.00");
});

test("automatic payments match remaining amounts, split smallest first and settle the whole person", async t => {
  const page = await fixture(t, 320, [{
    id: "lee", person: "Lee", amount: 77.5,
    items: [
      { id: "big", amount: 30, reason: "Tickets" },
      { id: "match", amount: 25, reason: "Train" },
      { id: "bus", amount: 12.25, reason: "Bus" },
      { id: "tea", amount: 5.25, reason: "Tea" },
      { id: "paid", amount: 5, reason: "Coffee" }
    ],
    payments: [{ id: "one", itemId: "match", amount: 5 }, { id: "two", itemId: "paid", amount: 5 }]
  }]);
  await page.click(".money-owed-row");
  await page.click("#openOwedPayment");
  assert.ok(await page.locator("#owedPaymentAmount").evaluate(input => input === document.activeElement));
  assert.equal(await page.getAttribute("#owedPaymentAmount", "max"), "67.50");
  await page.fill("#owedPaymentAmount", "67.51");
  await page.click("#owedPaymentSubmitText");
  assert.equal((await saved(page))[0].payments.length, 2);
  await page.fill("#owedPaymentAmount", "20");
  assert.match(await page.textContent("#owedPaymentPreview"), /^£20.00 towards Train/);
  await page.click("#owedPaymentSubmitText");
  assert.equal((await saved(page))[0].payments.at(-1).itemId, "match");
  await page.click("#openOwedPayment");
  await page.fill("#owedPaymentAmount", "20.01");
  await page.fill("#owedPaymentDate", "2026-06-01");
  assert.match(await page.textContent("#owedPaymentPreview"), /Tea.*Bus.*Tickets/s);
  await page.click("#owedPaymentSubmitText");
  assert.equal(await page.textContent("#owedBalance"), "£27.49");
  await page.reload();
  const parts = (await saved(page))[0].payments.slice(3);
  assert.deepEqual(parts.map(p => [p.itemId, p.amount]), [["tea", 5.25], ["bus", 12.25], ["big", 2.51]]);
  assert.ok(parts.every(p => p.date === "2026-06-01"));
  assert.equal(new Set(parts.map(p => p.id)).size, 3);
  await page.click(".money-owed-row");
  await page.click("#owedHistory summary");
  await page.click(`[data-owed-payment-id="${parts[0].id}"][data-owed-payment-action="remove"]`);
  await page.click("#actionAccept");
  await page.locator("#owedBalance").filter({hasText:"£32.74"}).waitFor();
  await page.click("#openOwedPayment");
  await page.click("#owedPayFull");
  assert.equal(await page.inputValue("#owedPaymentAmount"), "32.74");
  await page.click("#owedPaymentSubmitText");
  assert.deepEqual(await people(page), []);
});

test("empty and long records fit narrow screens, landscape and large text", async t => {
  const page = await fixture(t, 375, []);
  assert.match(await page.textContent("#moneyOwedEmpty"), /No outstanding/);
  await page.click("#openOwedForm");
  await page.fill("#owedPerson", "A".repeat(80));
  await page.fill("#owedAmount", "1234567.89");
  await page.fill("#owedReason", "B".repeat(160));
  await page.click("#owedSubmit");
  for (const [width, height] of [[320, 600], [812, 375], [768, 1024], [1440, 940]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => { document.documentElement.style.fontSize = "125%"; });
    await page.click(".money-owed-row");
    await page.click("#openOwedPayment");
    const overflow = await page.locator(".owed-people, .owed-toolbar, .owed-summary, .money-owed-row, dialog[open]").evaluateAll(nodes =>
      nodes.filter(n => n.scrollWidth > n.clientWidth + 1).map(n => n.id || n.className));
    assert.deepEqual(overflow, [], "width " + width);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
  }
});

test("removal is confirmed and items with payments stay protected", async t => {
  const page = await fixture(t);
  await page.click('[data-owed-id="alex"]');
  await page.click('[data-owed-item-action="remove"]');
  assert.match(await page.textContent("#owedDetailStatus"), /payments/);
  await page.click("#owedHistory summary");
  await page.click('[data-owed-payment-action="remove"]');
  assert.match(await page.textContent("#actionMessage"), /£20.00/);
  await page.click('#actionDialog [value="cancel"]');
  assert.equal((await saved(page))[0].payments.length, 1);
  await page.click('[data-owed-payment-action="remove"]');
  await page.click("#actionAccept");
  await page.locator("#owedBalance").filter({hasText:"£60.00"}).waitFor();
  assert.equal(await page.textContent("#owedBalance"), "£60.00");
  await page.click("#deleteOwedDebt");
  await page.keyboard.press("Escape");
  assert.ok(await page.isVisible("#moneyOwedDetail"));
  assert.equal((await saved(page)).length, 3);
  await page.click('[data-owed-item-action="remove"]');
  await page.click("#actionAccept");
  await page.waitForSelector("#moneyOwedDetail",{state:"hidden"});
  assert.deepEqual(await people(page), ["Alexa Brown"]);
  assert.equal((await saved(page)).length, 2);
});

test("creation dates stay in the details, payment picker and paid history, outside the people list", async t => {
  const page = await fixture(t, 375, []);
  await page.click("#openOwedForm");
  const today = await page.evaluate(() => new Date().toLocaleDateString("sv-SE"));
  assert.equal(await page.inputValue("#owedItemDate"), today);
  await page.fill("#owedPerson", "Taylor");
  await page.fill("#owedAmount", "8");
  await page.fill("#owedReason", "Lunch");
  await page.fill("#owedItemDate", "2026-03-01");
  await page.click("#owedSubmit");
  await page.click(".money-owed-row");
  await page.click("#openOwedItem");
  assert.equal(await page.inputValue("#owedItemDate"), today);
  await page.fill("#owedItemDate", "2026-04-02");
  await page.fill("#owedReason", "Lunch");
  await page.fill("#owedAmount", "8");
  await page.click("#owedSubmit");
  await page.reload();
  assert.equal(await page.textContent(".owed-value"), "£16.00");
  assert.doesNotMatch(await page.textContent("#moneyOwedList"), /2026|Latest|Date unknown/);
  await page.click(".money-owed-row");
  assert.deepEqual(await page.locator(".owed-item-date").allTextContents(), ["01 Mar 2026", "02 Apr 2026"]);
  await page.click("#openOwedPayment");
  assert.match(await page.textContent("#owedPaymentItem"), /01 Mar 2026.*02 Apr 2026/);
  await page.selectOption("#owedPaymentItem", { index: 2 });
  await page.click("#owedPayFull");
  await page.click("#owedPaymentSubmitText");
  await page.click("#owedPaid summary");
  assert.equal(await page.textContent("#owedPaidItems .owed-item-date"), "02 Apr 2026");
  await page.click('#owedPaidItems [data-owed-item-action="edit"]');
  await page.fill("#owedItemDate", "2026-04-03");
  await page.click("#owedSubmit");
  await page.reload();
  const [debt] = await saved(page);
  assert.equal(debt.createdDate, "2026-03-01");
  assert.deepEqual(debt.items.map(item => item.createdDate), ["2026-03-01", "2026-04-03"]);
  assert.equal(debt.payments[0].date, today);
  assert.equal(await page.textContent(".owed-value"), "£8.00");
  await page.click(".money-owed-row");
  assert.equal(await page.textContent("#owedItemBreakdown .owed-item-date"), "01 Mar 2026");
});

test("older items use their own stored timestamps, never the date of a reload or unrelated record", async t => {
  const id = Date.UTC(2026, 10, 12, 12).toString(36) + "-abcde12";
  const page = await fixture(t, 375, [{
    id: "old-tab", person: "Sam", amount: 18, createdDate: "2026-10-10",
    items: [{ id, reason: "Bus", amount: 10 }, { reason: "Fare", amount: 8 }]
  }]);
  await page.reload();
  await page.click(".money-owed-row");
  assert.deepEqual(await page.locator(".owed-item-date").allTextContents(), ["Est. 12 Nov 2026", "Date unknown"]);
  await page.locator('[data-owed-item-action="edit"]').first().click();
  assert.equal(await page.inputValue("#owedItemDate"), "2026-11-12");
  await page.fill("#owedItemDate", "2026-11-09");
  await page.click("#owedSubmit");
  await page.reload();
  assert.equal(await page.textContent(".owed-value"), "£18.00");
  await page.click(".money-owed-row");
  assert.deepEqual(await page.locator(".owed-item-date").allTextContents(), ["09 Nov 2026", "Date unknown"]);
  assert.equal((await saved(page))[0].items[1].createdDate, "");
});

test("compact list defaults to the whole balance, quick payments are optional per device", async t => {
  const page = await fixture(t, 360);
  assert.equal(await page.locator("[data-log-for]").count(), 0);
  assert.equal(await page.locator("#moneyOwedList > .money-owed-row").count(), 2);
  assert.equal(await page.textContent('[data-owed-id="alex"] .owed-value'), "£40.00");
  assert.equal(await page.textContent("#openOwedForm"), "Add debt");
  await page.click("#openSettings");
  await page.click("#quickDebtPayments");
  await page.click("#settingsDone");
  await page.reload();
  await page.click('[data-log-for="alex"]');
  assert.ok(await page.isVisible("#owedPaymentItem"));
  assert.match(await page.inputValue("#owedPaymentDate"), /^\d{4}-\d\d-\d\d$/);
  await page.fill("#owedPaymentAmount", "41");
  assert.match(await page.textContent("#owedPaymentPreview"), /No credit/);
  await page.click("#owedPayFull");
  await page.click("#owedPaymentSubmitText");
  assert.equal(await page.textContent("#owedTotal"), "£20.00");
});

test("equal splits reuse contacts, survive failed writes and cannot submit twice", async t => {
  const page = await fixture(t, 360, [records[2]]);
  await page.click("#openOwedForm");
  await page.click("#openSplit");
  await page.fill("#splitLabel", "Bowling");
  await page.fill("#splitTotal", "120.03");
  await page.check("#splitPeople input");
  await page.fill("#splitNames", "Sám Taylor, A, B, C, D, E, F, f");
  assert.equal((await page.textContent("#splitPreview")).match(/\+1p/g).length, 3);
  await page.fill("#splitTotal", "120");
  assert.match(await page.textContent("#splitPreview"), /8 shares · £105.00/);
  for (const width of [360,390,430,768,1280]) {
    await page.setViewportSize({width,height:400});
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
      document.querySelector("#splitSheet").scrollWidth <= document.querySelector("#splitSheet").clientWidth + 1));
  }
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (key === "hoursLogApp.v1") {
        Storage.prototype.setItem = write;
        throw new DOMException("Full", "QuotaExceededError");
      }
      return write.call(this, key, value);
    };
  });
  await page.click("#splitSave");
  assert(await page.isVisible("#splitSheet .save-warning"));
  assert.equal((await saved(page)).length, 1);
  await page.locator("#splitForm").evaluate(form => { form.requestSubmit(); form.requestSubmit(); });
  await page.reload();
  const debts = await saved(page);
  assert.equal(debts.length, 7);
  assert.equal(debts[0].id, "sam");
  assert(debts.every(d => d.items.at(-1).amount === 15));
  assert.equal(await page.textContent("#owedTotal"), "£105.00");
  await page.click("#openOwedForm");
  await page.click("#openEvents");
  await page.locator("#eventPeople button").first().click();
  assert.match(await page.inputValue("#privateDraft"), /Sám Taylor.*Bowling.*£15.00/);
});

test("one receipt groups allocations after reload and preserves correction history", async t => {
  const page = await fixture(t, 390, [{id:"a", person:"A", amount:25, items:[
    {id:"b",amount:10,reason:"Trip"}, {id:"c",amount:15,reason:"Tickets"}]}]);
  await page.click(".money-owed-row");
  await page.click("#openOwedPayment");
  await page.fill("#owedPaymentAmount","20");
  await page.locator("#moneyPaymentForm").evaluate(form => { form.requestSubmit(); form.requestSubmit(); });
  await page.reload();
  await page.click(".money-owed-row");
  await page.click("#owedHistory summary");
  assert.match(await page.textContent(".receipt"), /£20.00 · 2 allocations/);
  await page.locator('[data-owed-payment-action="edit"]').last().click();
  await page.fill("#owedPaymentAmount","9");
  await page.click("#owedPaymentSubmitText");
  await page.reload();
  await page.click(".money-owed-row");
  await page.click("#owedHistory summary");
  assert.match(await page.textContent("#corrections"), /£10.00.*£9.00/);
  assert.equal(await page.textContent("#owedBalance"),"£6.00");
});
