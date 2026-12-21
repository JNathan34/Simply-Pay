const { test } = require("node:test");
const assert = require("node:assert/strict");
const { DatabaseSync } = require("node:sqlite");
const { createHash, randomBytes } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { issuer, resource, oauth, manage } = require("../lib/agent-auth.js");
const { sha256, onRequestPost: sync } = require("../functions/api/sync.js");
const { onRequest: mcp } = require("../functions/mcp.js");

function fixture(t) {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  db.exec(fs.readFileSync(path.join(__dirname, "..", "schema.sql"), "utf8"));
  const env = { SYNC_DB: { prepare(sql) {
    const q = db.prepare(sql);
    return { bind: (...values) => ({
      first: () => q.get(...values), run: () => ({ meta: q.run(...values) })
    }) };
  } } };
  const call = (handler, endpoint, body, headers = {}) => handler({ env, request: new Request(issuer + endpoint, {
    method: body ? "POST" : "GET", headers, body: body instanceof URLSearchParams ? body : JSON.stringify(body)
  }) });
  const rpc = (method, params, token) => call(mcp, "/mcp", { id: 1, jsonrpc: "2.0", method, params },
    token ? { Authorization: "Bearer " + token } : {});
  const owner = { Origin: issuer, "X-Simply-Pay": "dots", Cookie: "simply_pay_sync_session=test-only" };
  const api = (body, headers = owner) => call(manage, "/api/agent", body, headers);
  const post = state => call(sync, "/api/sync", { state }, owner);
  const initial = { settings: { bankName: "PRIVATE BANK", moneyOwedCurrency: "GBP" }, moneyOwed: [],
    invoices: [{ company: "PRIVATE COMPANY" }], updatedAt: "2026-10-01T00:00:00.000Z" };
  const issue = async () => {
    db.prepare("INSERT INTO sync_sessions VALUES (?,?,?,?,?)").run(await sha256("test-only"), "one", "", 9999999999, 0);
    await post(initial);
    const uri = "https://chatgpt.com/connector_platform_oauth_redirect";
    const reg = await call(oauth, "/oauth/register", { redirect_uris: [uri] });
    assert.equal(reg.status, 201);
    const { client_id } = await reg.json();
    const verifier = randomBytes(32).toString("base64url");
    const p = { client_id, redirect_uri: uri, response_type: "code", resource, scope: "debts.manage", state: "test-state",
      code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256" };
    const auth = await call(oauth, "/oauth/authorize?" + new URLSearchParams(p));
    assert.equal(auth.status, 302);
    assert.ok(auth.headers.get("location").startsWith(issuer + "/#connect-dots?"));
    assert.equal((await api({ sub: "two", action: "allow", request: p })).status, 403);
    const response = await api({ sub: "one", action: "allow", request: p });
    const url = new URL((await response.json()).redirect);
    assert.equal(url.searchParams.get("iss"), issuer);
    assert.equal(url.searchParams.get("state"), p.state);
    const exchange = args => call(oauth, "/oauth/token", new URLSearchParams({ client_id, resource, ...args }));
    const code = { code: url.searchParams.get("code"), redirect_uri: uri, code_verifier: verifier, grant_type: "authorization_code" };
    assert.equal((await exchange({ ...code, code_verifier: "a".repeat(43) })).status, 400);
    const tokens = await (await exchange(code)).json();
    assert.ok(tokens.access_token);
    assert.equal((await exchange(code)).status, 400);
    return { tokens, exchange };
  };
  return { db, rpc, api, owner, issue, post, initial };
}

test("Dots requires consent, rotates tokens and disconnects immediately", async t => {
  const { rpc, api, issue, owner } = fixture(t);
  assert.equal((await rpc("tools/list")).status, 200);
  const args = { name: "list_debts" };
  assert.equal((await rpc("tools/call", args)).status, 401);
  assert.equal((await api(undefined, { "X-Simply-Pay": "dots" })).status, 401);
  const { tokens, exchange } = await issue();
  const refresh = { grant_type: "refresh_token", refresh_token: tokens.refresh_token };
  const next = await (await exchange(refresh)).json();
  assert.equal((await exchange(refresh)).status, 400);
  assert.equal((await rpc("tools/call", args, tokens.access_token)).status, 401);
  assert.equal((await rpc("tools/call", args, next.access_token)).status, 200);
  assert.equal((await (await api()).json()).connected, true);
  const revoke = { action: "disconnect", sub: "one" };
  assert.equal((await api(revoke, { ...owner, Origin: "https://other.example" })).status, 403);
  await api(revoke);
  assert.equal((await rpc("tools/call", args, next.access_token)).status, 401);
  assert.equal((await exchange({ ...refresh, refresh_token: next.refresh_token })).status, 400);
});

test("all debt operations enforce versions, preserve other data, and reject duplicate and invalid payments", async t => {
  const { db, rpc, issue, initial, post } = fixture(t);
  const { tokens } = await issue();
  let version;
  const tool = async (name, args = {}, fail = false) => {
    const read = ["get_person", "list_debts"].includes(name);
    const response = await rpc("tools/call", { name, arguments: read ? args : { version, ...args } }, tokens.access_token);
    const body = await response.json();
    assert.doesNotMatch(JSON.stringify(body), /PRIVATE/);
    assert.equal(Boolean(body.result?.isError), fail, name + " " + body.result?.content?.[0]?.text);
    if (fail) return;
    version = body.result.structuredContent.version;
    return body.result.structuredContent;
  };
  await tool("list_debts");
  const old = version;
  const { personId } = await tool("add_item", { person: "Kim", amount: 12.35, reason: "Travel", createdDate: "2026-11-23" });
  await tool("add_item", { version: old, personId, amount: 5 }, true);
  await tool("add_item", { person: "kim", amount: 5 }, true);
  await tool("add_item", { personId, amount: 5, createdDate: "2026-02-30" }, true);
  const { itemId } = (await tool("get_person", { personId })).items[0];
  await tool("edit_person", { personId, person: "Kim B" });
  await tool("edit_item", { personId, itemId, reason: "Bus" });
  await tool("record_payment", { personId, itemId, amount: 13 }, true);
  await tool("record_payment", { personId, itemId, amount: 12.35 });
  assert.equal((await tool("list_debts")).people.length, 0);
  assert.equal((await tool("list_debts", { status: "settled" })).people.length, 1);
  const { paymentId } = (await tool("get_person", { personId })).payments[0];
  await tool("edit_item", { personId, itemId, amount: 10 }, true);
  await tool("delete_item", { personId, itemId, confirm: true }, true);
  await tool("edit_payment", { personId, paymentId, amount: 12.30 });
  assert.equal((await tool("list_debts")).totalOutstanding, 0.05);
  const stale = await (await post({ ...initial, updatedAt: "2030-01-01T00:00:00Z" })).json();
  assert.equal(stale.state.moneyOwed.length, 1);
  await tool("delete_payment", { personId, paymentId, confirm: true });
  await tool("add_item", { personId, amount: 20 });
  await tool("delete_item", { personId, itemId, confirm: true });
  await tool("add_item", { personId, amount: 5.01 });
  await tool("add_item", { personId, amount: 5.01 });
  await tool("add_item", { personId, amount: 10 });
  await tool("record_payment", { personId, amount: 40.03 }, true);
  const beforePayment = version;
  await tool("record_payment", { personId, amount: 20 });
  await tool("record_payment", { personId, amount: 20, version: beforePayment }, true);
  assert.deepEqual((await tool("get_person", { personId })).items.map(i => i.remaining), [0, 5.01, 5.01, 10]);
  await tool("record_payment", { personId, amount: 5.01 });
  assert.deepEqual((await tool("get_person", { personId })).items.map(i => i.remaining), [0, 0, 5.01, 10]);
  const split = await tool("record_payment", { personId, amount: 8.02, date: "2026-12-01" });
  assert.equal(split.balance, 6.99);
  const detail = await tool("get_person", { personId });
  assert.ok(detail.payments.at(-1).transactionId);
  assert.equal(detail.payments.at(-1).transactionId, detail.payments.at(-2).transactionId);
  assert.deepEqual(detail.payments.slice(-2).map(p => [p.itemId, p.amount, p.date]), [
    [detail.items[2].itemId, 5.01, "2026-12-01"], [detail.items[3].itemId, 3.01, "2026-12-01"]
  ]);
  await tool("set_currency", { currency: "EUR", confirm: true });
  await tool("delete_person", { personId, person: "Kim B" }, true);
  await tool("delete_person", { personId, person: "Kim B", confirm: true });
  const state = JSON.parse(db.prepare("SELECT payload FROM account_sync").get().payload);
  assert.deepEqual(state.moneyOwed, []);
  assert.deepEqual(state.invoices, initial.invoices);
  assert.equal(state.settings.bankName, initial.settings.bankName);
  assert.equal(state.settings.moneyOwedCurrency, "EUR");
});

test("documents whole-snapshot behaviour when two devices edit independent records", async t => {
  const {issue, post, initial} = fixture(t);
  await issue();
  const phone = { ...structuredClone(initial), entries:[{id:"shift"}], updatedAt:"2026-10-02T09:00:00Z" };
  const laptop = { ...structuredClone(initial), moneyOwed:[{id:"expense"}], updatedAt:"2026-10-02T09:00:01Z" };
  assert.deepEqual((await (await post(phone)).json()).state, phone);
  const latest = (await (await post(laptop)).json()).state;
  // Characterisation only. A future merge strategy should preserve both.
  assert.deepEqual(latest, laptop);
  assert.equal(latest.entries, undefined);
  assert.deepEqual((await (await post(phone)).json()).state, latest);
});
