const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

test('work log, date shortcuts, rates, per-company invoicing and restoring shifts', async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH || undefined});
  try {
    for (const width of [320, 1280]) {
      const page = await browser.newPage({
        viewport: {width, height: 800}, isMobile: width < 800, hasTouch: width < 800,
        serviceWorkers: 'block', reducedMotion: 'reduce'
      });
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      page.setDefaultTimeout(4000);
      await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.hostname !== 'localhost') return route.fulfill({body: '', contentType: 'text/javascript'});
        return route.fulfill({path: path.join(__dirname, '..', url.pathname === '/' ? 'index.html' : url.pathname)});
      });
      await page.addInitScript(() => {
        localStorage.setItem('simplyPay.activeProduct', 'simply-pay');
        if (!localStorage.getItem('hoursLogApp.v1')) {
          localStorage.setItem('hoursLogApp.v1', JSON.stringify({
            settings: {companies: ['North', 'South'], defaultCompany: 'North', darkMode: innerWidth < 800}
          }));
        }
      });
      await page.goto('http://localhost/');
      const read = () => page.evaluate(() => JSON.parse(localStorage.getItem('hoursLogApp.v1')));
      const fits = async () => assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
        [...document.querySelectorAll('dialog[open]')].every(el => el.scrollWidth <= el.clientWidth + 1)));
      const click = selector => page.locator(selector).click();
      assert(await page.isVisible('#emptyLog'));
      assert(await page.isDisabled('#newInvoice'));
      await click('#newShift');
      await fits();
      await page.fill('#hoursWorked', '5');
      await click('#saveEntry');
      await click('#newShift');
      const today = await page.inputValue('#workDate');
      await click('#shiftYesterday');
      assert.notEqual(await page.inputValue('#workDate'), today);
      await click('#repeatShift');
      assert.equal(await page.inputValue('#workDate'), today);
      assert.equal(await page.inputValue('#hoursWorked'), '5');
      assert.equal((await read()).entries.length, 1);
      await click('#cancelEdit');
      await click('.shift-row');
      await page.fill('#hoursWorked', '4.5');
      await click('#saveEntry');
      assert.equal((await read()).entries.length, 1);
      await click('#newInvoice');
      assert(await page.isDisabled('#createInvoice'));
      await click('#invoiceRate');
      assert(await page.locator('#defaultRate').evaluate(el => document.activeElement === el));
      await page.fill('#defaultRate', '20');
      await click('#settingsDone');
      assert.equal(await page.textContent('#summaryTotal'), '£90.00');
      await click('[data-work-view=calendar]');
      await fits();
      const day = page.locator('.calendar-day:not(.outside-month)').nth(10);
      const date = await day.getAttribute('data-date');
      await day.click();
      await click('#logSelectedDate');
      assert.equal(await page.inputValue('#workDate'), date);
      await page.selectOption('#entryCompany', 'South');
      await page.fill('#hoursWorked', '0.01');
      await page.selectOption('#chargeType', 'fixed');
      await page.fill('#fixedAmount', '35.50');
      await click('#saveEntry');
      assert.equal(await page.textContent('#summaryTotal'), '£125.50');
      await click('#newInvoice');
      await page.selectOption('#invoiceCompany', 'North');
      assert.equal(await page.textContent('#invoiceTotal'), '£90.00');
      await fits();
      await click('#createInvoice');
      const billed = await read();
      assert.deepEqual(billed.entries.map(e => e.company), ['South']);
      assert.equal(billed.invoices[0].total, 90);
      await click('.invoice-row summary');
      await fits();
      await click('[data-action=mark-paid]');
      await page.selectOption('#invoiceFilter', 'unpaid');
      assert(await page.isVisible('#emptyHistory'));
      await page.selectOption('#invoiceFilter', 'paid');
      await click('.invoice-row summary');
      await click('[data-action=return-invoice]');
      assert.match(await page.textContent('#actionMessage'), /marked paid/);
      await click('#actionAccept');
      await page.waitForSelector('.shift-row');
      await page.reload();
      assert.equal(await page.locator('.shift-row').count(), 2);
      assert.equal((await read()).invoices.length, 0);
      await page.locator('.shift-row').first().click();
      await click('#deleteShift');
      await page.keyboard.press('Escape');
      assert.ok(await page.isVisible('#shiftDialog'));
      assert.equal((await read()).entries.length, 2);
      await click('#deleteShift');
      await click('#actionAccept');
      await page.waitForSelector('#shiftDialog', {state:'hidden'});
      assert.equal((await read()).entries.length, 1);
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally {
    await browser.close();
  }
});
