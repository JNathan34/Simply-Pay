const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright");

let browser;
before(async () => { browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined }); });
after(async () => { await browser?.close(); });

async function openApp(t, { product = "simply-pay", width = 390, height = 844, plex } = {}) {
  const origin = "http://localhost";
  const page = await browser.newPage({
    serviceWorkers: "block", reducedMotion: "reduce", viewport: { width, height },
    isMobile: width < 740, hasTouch: width < 740,
    storageState: { cookies: [], origins: [{ origin, localStorage: [
      { name: "simplyPay.activeProduct", value: product },
      { name: "hoursLogApp.v1", value: JSON.stringify({
        settings: { companies: ["Studio"], currency: "GBP", darkMode: false },
        moneyOwed: [{ person: "Sam", amount: 40, id: "sam" }]
      }) }
    ] }] }
  });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.setDefaultTimeout(5000);
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin === origin) {
      return route.fulfill({ path: path.join(__dirname, "..", url.pathname === "/" ? "index.html" : url.pathname) });
    }
    if (url.hostname === "plexpoint.uk" && plex) {
      return plex(route, url.pathname.split("/").pop(), route.request().postDataJSON());
    }
    if (url.hostname === "accounts.google.com") {
      return route.fulfill({ contentType: "text/javascript", body: `
        window.google = { accounts: { id: {
          initialize() {},
          renderButton(host, options) {
            const button = document.createElement("button");
            button.style.width = options.width + "px";
            button.type = "button";
            button.textContent = "Sign in with Google";
            host.append(button);
          }
        } } };
      ` });
    }
    return route.fulfill({ body: "", contentType: "text/javascript" });
  });
  await page.goto(origin);
  return page;
}

const settings = page => page.evaluate(() => JSON.parse(localStorage.getItem("hoursLogApp.v1")).settings);
const section = (page, id) => page.click('#settingsNav button[aria-controls="' + id + '"]');
const focused = (page, selector) => page.locator(selector).evaluate(el => document.activeElement === el);

async function fits(page) {
  const overflow = await page.evaluate(() => [...document.querySelectorAll(
    "html, dialog[open], .settings-body, .settings-content, .settings-nav, .settings-section, .plex-picker-menu"
  )].filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 1).map(el => el.id || el.className || el.tagName));
  assert.deepEqual(overflow, []);
}

test("switch products with the keyboard, keep work and debt currencies separate and return focus on close", async t => {
  const page = await openApp(t, { width: 1080, height: 780 });
  await page.focus("#productSwitcher");
  await page.keyboard.press("Enter");
  assert(await focused(page, '#productMenu [aria-current="page"]'));
  await page.keyboard.press("End");
  assert(await focused(page, '#productMenu [data-product="plexpoint"]'));
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  assert.equal(await page.textContent("#productTitle"), "Debt Tracker");
  assert(await focused(page, "#productSwitcher"));
  await page.keyboard.press("ArrowUp");
  assert.equal(await page.getAttribute("#productSwitcher", "aria-expanded"), "true");
  await page.keyboard.press("Escape");
  assert.equal(await page.getAttribute("#productSwitcher", "aria-expanded"), "false");
  await page.click("#openSettings");
  assert(await page.isHidden("#settingsNav"));
  assert(await page.isVisible("#dotsSettings"));
  assert(await page.isHidden("#invoiceSettings"));
  await page.selectOption("#moneyOwedCurrency", "EUR");
  await page.click("#darkMode");
  await page.keyboard.press("Escape");
  assert(await focused(page, "#openSettings"));
  await page.reload();
  assert.equal(await page.getAttribute("html", "data-theme"), "dark");
  await page.click("#openSettings");
  assert.equal(await page.inputValue("#moneyOwedCurrency"), "EUR");
  await page.mouse.click(8, 8);
  assert(await page.isHidden("#settingsOverlay"));
  await page.click("#productSwitcher");
  await page.click('#productMenu [data-product="simply-pay"]');
  await page.click("#openSettings");
  assert(await page.isChecked("#darkMode"));
  assert.equal(await page.inputValue("#currency"), "GBP");
  await page.selectOption("#currency", "CAD");
  assert.equal((await settings(page)).moneyOwedCurrency, "EUR");
  await page.click("#settingsDone");
  assert(await page.isHidden("#settingsOverlay"));
});

test("Google sign-in refits an open account panel when the phone rotates", async t => {
  const page = await openApp(t, { product: "money-owed", width: 812, height: 375 });
  await page.click("#openSettings");
  await page.waitForSelector("#googleButton button");
  const button = page.locator("#googleButton button");
  assert.equal(await button.evaluate(el => el.style.width), "320px");
  await page.setViewportSize({ width: 320, height: 640 });
  await page.waitForFunction(() => document.querySelector("#googleButton button")?.style.width ===
    document.querySelector("#googleAccountSection").clientWidth + "px");
  assert(await button.evaluate(el => el.getBoundingClientRect().right <= innerWidth));
  await fits(page);
  await page.setViewportSize({ width: 812, height: 375 });
  await page.waitForFunction(() => document.querySelector("#googleButton button")?.style.width === "320px");
  await fits(page);
});

test("rates, companies and invoice settings save on a small phone, including after switching sections", async t => {
  const page = await openApp(t, { width: 320, height: 640 });
  await page.click("#openSettings");
  await page.waitForFunction(() => document.querySelector("#openSettings svg").getBBox().width > 0);
  await page.fill("#defaultRate", "18.50");
  assert.equal(await page.getAttribute("#dailyRate", "placeholder"), "148.00");
  assert.equal(await page.inputValue("#dailyRate"), "");
  await page.fill("#defaultWork", "Editing");
  await fits(page);
  await section(page, "companySettings");
  await page.fill("#newCompanyName", "Garden & Co");
  await page.press("#newCompanyName", "Enter");
  assert.equal(await page.textContent("#settingsToast"), "Company added.");
  const colour = page.getByLabel("Colour for Garden & Co");
  const choice = await colour.evaluate(el => [...el.options].find(opt => !opt.selected).value);
  await colour.selectOption(choice);
  assert(await colour.evaluate(el => el === document.activeElement));
  await page.fill("#newCompanyName", "Long".repeat(20));
  await page.click("#addCompany");
  await fits(page);
  await page.locator('[data-action="remove-company"]').last().click();
  assert.deepEqual((await settings(page)).companies, ["Studio", "Garden & Co"]);
  await section(page, "invoiceSettings");
  await page.fill("#businessName", "New studio");
  await page.fill("#nextInvoiceNumber", "AB-100");
  await page.fill("#bankName", "Test account");
  await page.fill("#accountNumber", "00123456");
  await page.fill("#sortCode", "00-01-02");
  await fits(page);
  await section(page, "googleAccountSection");
  assert(await page.isVisible("#googleAccountSection"));
  assert(await page.isHidden("#dotsSettings"));
  assert.equal(await page.locator("#settingsContent").evaluate(el => el.scrollTop), 0);
  await page.click("#settingsDone");
  await page.reload();
  const saved = await settings(page);
  assert.equal(saved.companyColors["Garden & Co"], choice);
  assert.equal(saved.defaultWork, "Editing");
  assert.equal(saved.defaultRate, "18.50");
  assert.equal(saved.bankName, "Test account");
  assert.equal(saved.accountNumber, "00123456");
  assert.equal(saved.sortCode, "00-01-02");
  assert.equal(saved.nextInvoiceNumber, "AB-100");
  await page.click("#openSettings");
  await section(page, "invoiceSettings");
  assert.equal(await page.inputValue("#businessName"), "New studio");
});

function plexFixture() {
  let users = [
    { id: "a", accountStatus: "enabled", displayName: "Alex Green", plexUsername: "alex", email: "alex@example.test" },
    { id: "b", accountStatus: "enabled", displayName: "Morgan Reed", plexUsername: "morgan", email: "other@example.test" }
  ];
  const available = users.map((user, i) => ({ ...user, overseerrId: i + 10, status: "available" }));
  const writes = [];
  let active = false;
  async function plex(route, endpoint, body) {
    if (endpoint === "users") return route.fulfill({ json: { users } });
    if (!body && endpoint === "overseerr-users") {
      return route.fulfill({ json: { users: [...available, { status: "imported", overseerrId: 42 }] } });
    }
    if (!body) return route.fulfill({ json: {
      account: users[0], billing: { payments: [] },
      tiers: ["Bronze", "Gold", "Ruby", "Platinum", "Silver", "Diamond", "VIP"].map((name, i) => ({
        name: name + " Tier", id: "tier-" + i, monthlyPriceMinor: 100 * (i + 1), currency: "GBP"
      }))
    } });
    if (body.action === "demo_users_status") return route.fulfill({ json: { total: 48, active } });
    writes.push(body);
    if (body.action === "rename_user") users.find(u => u.id === body.userId).displayName = body.displayName;
    if (body.action === "remove_user") users = users.filter(u => u.id !== body.userId);
    if (body.action === "set_demo_users_enabled") active = body.enabled;
    if (body.action === "import_users") return route.fulfill({ json: {
      imported: available.filter(u => body.userIds.includes(u.overseerrId))
    } });
    return route.fulfill({ json: { total: 48, active } });
  }
  return { plex, writes };
}

test("member search, rename, cancel and remove work without leaving settings", async t => {
  const { plex, writes } = plexFixture();
  const page = await openApp(t, { product: "plexpoint", plex });
  await page.click("#openSettings");
  await page.fill("#plexManagedSearch", "OTHER@");
  assert.equal(await page.locator(".plexpoint-managed-user").count(), 1);
  const rename = page.getByRole("button", { name: "Rename Morgan Reed" });
  await rename.click();
  assert(await focused(page, "#actionValue"));
  await page.fill("#actionValue", "   ");
  await page.click("#actionAccept");
  assert(await page.isVisible("#actionDialog"));
  await page.keyboard.press("Escape");
  assert(await page.isVisible("#settingsOverlay"));
  assert.deepEqual(writes, []);
  await rename.click();
  await page.fill("#actionValue", "  Morgan R  ");
  await page.keyboard.press("Enter");
  const remove = page.getByRole("button", { name: "Remove Morgan R", exact: true });
  await remove.click();
  assert(await focused(page, '#actionDialog [value="cancel"]'));
  await page.keyboard.press("Enter");
  assert(await page.isHidden("#actionDialog"));
  assert.deepEqual(writes, [{ action: "rename_user", userId: "b", displayName: "Morgan R" }]);
  await remove.click();
  await page.click("#actionAccept");
  await page.locator("#plexManageStatus").getByText("Member removed from billing.").waitFor();
  assert.deepEqual(writes.at(-1), { action: "remove_user", userId: "b" });
  assert.match(await page.textContent("#plexManagedUsers"), /No matching/);
  await page.fill("#plexManagedSearch", "");
  assert.equal(await page.locator(".plexpoint-managed-user").count(), 1);
  await page.keyboard.press("Escape");
  await page.waitForSelector("#settingsOverlay", { state: "hidden" });
});

test("PlexPoint import counts only available members and demo visibility is explicit", async t => {
  const { plex, writes } = plexFixture();
  const page = await openApp(t, { product: "plexpoint", width: 320, height: 512, plex });
  await page.click("#openSettings");
  await section(page, "plexImportSettings");
  await page.click("#plexImportLoad");
  await page.waitForSelector("#plexImportFooter");
  assert(await page.locator("#settingsContent").evaluate(el => el.scrollHeight > el.clientHeight));
  await page.focus("#settingsContent");
  assert(await focused(page, "#settingsContent"));
  await page.keyboard.press("PageDown");
  await page.waitForFunction(() => document.querySelector("#settingsContent").scrollTop > 0);
  const options = page.locator("[data-plex-import-user]");
  assert.equal(await options.count(), 2);
  assert(await page.isDisabled("#plexImportSave"));
  await page.check("#plexImportAll");
  assert.match(await page.textContent("#plexImportSave"), /\(2\)/);
  await options.first().uncheck();
  assert(await page.locator("#plexImportAll").evaluate(el => el.indeterminate));
  assert.match(await page.textContent("#plexImportSave"), /\(1\)/);
  await fits(page);
  assert.deepEqual(writes, []);
  await page.click("#plexImportSave");
  await page.waitForFunction(() => document.querySelectorAll("[data-plex-import-user]").length === 1);
  assert.deepEqual(writes, [{ action: "import_users", userIds: [11] }]);
  assert(await page.isDisabled("#plexImportSave"));
  await section(page, "plexDemoSettings");
  await page.waitForSelector("#plexDemoOption");
  assert(await page.isHidden("#plexDemoUsers"));
  assert.equal(writes.length, 1);
  await page.check("#plexDemoToggle");
  await page.locator("#plexDemoStatus").getByText(/now visible/).waitFor();
  assert.deepEqual(writes.at(-1), { action: "set_demo_users_enabled", enabled: true });
  await section(page, "plexMembersSettings");
  await page.click("#darkMode");
  assert.equal((await settings(page)).darkMode, true);
  await page.click("#settingsDone");
});

test("Plex plan, access and method menus support keyboard navigation and stay inside the viewport", async t => {
  const { plex, writes } = plexFixture();
  const page = await openApp(t, { product: "plexpoint", width: 360, height: 600, plex });
  await page.locator("#plexMemberCards .plex-member-name").first().click();
  const tier = "#plexTierPicker .plex-picker-trigger";
  await page.waitForSelector(tier);
  await page.focus(tier);
  await page.keyboard.press("ArrowDown");
  assert(await focused(page, '#plexTierOptions [aria-selected="true"]'));
  assert.equal(await page.getAttribute("#plexTierOptions [data-tier=gold] use", "href"), "icons/controls.svg?v=1#crown");
  await page.keyboard.press("End");
  const box = await page.locator("#plexTierOptions").boundingBox();
  assert(box.y >= 0 && box.y + box.height <= 600);
  await page.keyboard.press("Enter");
  assert.equal(await page.inputValue("#plexTier"), "tier-6");
  assert(await focused(page, tier));
  await page.keyboard.press("Tab");
  assert(await focused(page, "#plexAccessPicker button.plex-picker-trigger"));
  await page.keyboard.press("Space");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Escape");
  assert.equal(await page.inputValue("#plexAccess"), "enabled");
  await page.keyboard.press("Enter");
  await page.click("#plexAccessOptions [data-picker-value=pending]");
  assert.equal(await page.inputValue("#plexAccess"), "pending");
  await page.click("[data-member-view=plexPaymentForm]");
  await page.click("#plexMethodPicker .plex-picker-trigger");
  await fits(page);
  await page.click("#plexMethodOptions [data-picker-value=cash]");
  assert.equal(await page.inputValue("#plexMethod"), "cash");
  await page.click("#plexMethodPicker .plex-picker-trigger");
  await page.keyboard.press("Tab");
  assert(await focused(page, "#plexReceivedOn"));
  assert(await page.isHidden("#plexMethodOptions"));
  assert.deepEqual(writes, []);
});

test("Plex settings distinguish temporary errors from signed-out sessions and can retry", async t => {
  let attempts = 0;
  const page = await openApp(t, {
    product: "plexpoint", width: 812, height: 375,
    plex: route => {
      attempts++;
      if (attempts === 1) return route.fulfill({ status: 503, json: { message: "Unavailable" } });
      if (attempts === 2) return route.fulfill({ json: { users: [] } });
      return route.fulfill({ status: 401, json: {} });
    }
  });
  await page.click("#openSettings");
  await page.waitForSelector("#settingsPlexRetry");
  assert(await page.isHidden("#settingsPlexLogin"));
  await page.click("#settingsPlexRetry");
  await page.waitForSelector("#plexManagedSearch");
  assert.match(await page.textContent("#plexManagedUsers"), /No members yet/);
  await fits(page);
  await page.click("#plexUsersLoad");
  await page.waitForSelector("#settingsPlexLogin");
  assert(await page.isHidden("#settingsPlexRetry"));
  assert(await page.isHidden("#settingsNav"));
  assert.equal(attempts, 3);
  await page.click("#settingsDone");
  assert(await page.isHidden("#settingsOverlay"));
});

test("settings keep the current product identity and keyboard navigation skips hidden sections", async t => {
  const page = await openApp(t);
  await page.click("#openSettings");
  await page.focus('[aria-controls="rateSettings"]');
  await page.keyboard.press("ArrowRight");
  assert(await focused(page, '[aria-controls="companySettings"]'));
  await page.keyboard.press("Enter");
  assert(await page.isVisible("#companySettings"));
  await page.keyboard.press("End");
  assert(await focused(page, '[aria-controls="googleAccountSection"]'));
  await page.keyboard.press("ArrowRight");
  assert(await focused(page, '[aria-controls="rateSettings"]'));
  await page.keyboard.press("Escape");
  assert(await focused(page, "#openSettings"));
  await page.click("#productSwitcher");
  await page.click('[data-product="money-owed"]');
  await page.click("#openSettings");
  assert.equal(await page.textContent("#settingsEyebrow"), "Debt Tracker");
  assert(await page.evaluate(() => document.querySelector("#debtCurrencySettings").getBoundingClientRect().top <
    document.querySelector("#googleAccountSection").getBoundingClientRect().top));
  await page.setViewportSize({width:812,height:375});
  await page.keyboard.press("Escape");
  assert(await page.isHidden("#settingsOverlay"));
});

test("settings fit phone, tablet, desktop and enlarged text in both themes", async t => {
  for (const product of ["money-owed", "simply-pay", "plexpoint"]) {
    const { plex, writes } = plexFixture();
    const page = await openApp(t, {product,plex});
    await page.click("#openSettings");
    await page.locator("#settingsLogo").evaluate(img => img.decode());
    assert(await page.evaluate(() => document.querySelector("#brandMark").src === document.querySelector("#settingsLogo").src));
    for (const [width,height,size] of [[360,740,16],[390,844,16],[430,932,16],[768,900,16],[1280,820,16],[320,640,21],[390,380,16]]) {
      await page.setViewportSize({width,height});
      await page.evaluate(size => document.documentElement.style.fontSize = size + "px",size);
      if (product === "money-owed") {
        await page.waitForFunction(() => {
          const panel = document.querySelector("#googleAccountSection");
          const button = document.querySelector("#googleButton button");
          return button && parseFloat(button.style.width) === Math.min(320, panel.clientWidth)
            && button.getBoundingClientRect().right <= panel.getBoundingClientRect().right + 1;
        });
      }
      await fits(page);
      await page.click("#darkMode");
      await fits(page);
    }
    assert.deepEqual(writes, []);
  }
});
