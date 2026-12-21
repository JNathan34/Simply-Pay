import { sha256 } from "../functions/api/sync.js";
import { scope } from "./agent-auth.js";
import allocatePayment from "./allocate-payment.js";

const str = (maxLength, description) => ({ type: "string", minLength: 1, maxLength, description });
const id = str(128, "Exact ID from the latest lookup.");
const version = str(64, "Current version from a lookup. Reuse for retries. Never retry stale writes without checking for changes.");
const amount = { type: "number", minimum: 0.01, maximum: 999999999.99, description: "Amount in account currency, up to two decimal places." };
const person = str(80, "Full name. For similar names, ask which person the user means.");
const reason = { type: "string", maxLength: 160 };
const date = { type: "string", pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$", description: "Calendar date YYYY-MM-DD. New entries default to today in London." };
const remove = { type: "boolean", const: true, description: "Set only after the user confirms this exact deletion." };
const currency = { type: "string", enum: ["GBP", "EUR", "CAD", "USD", "AUD"] };
function tool(name, description, fields, required, action = "read") {
  const read = action === "read";
  return { name, description, inputSchema: { type: "object", additionalProperties: false,
    properties: read ? fields : { version, ...fields }, required: read ? required : ["version", ...required] },
    annotations: { readOnlyHint: read, destructiveHint: action === "delete" || action === "edit", openWorldHint: false },
    securitySchemes: [{ type: "oauth2", scopes: [scope] }] };
}
export const catalog = [
  tool("list_debts", "List matching people and balances. Defaults to outstanding. Returns the total for all outstanding people and current version.",
    { search: str(80, "Part of a name or reason."), status: { type: "string", enum: ["outstanding", "settled", "all"] } }, []),
  tool("get_person", "Get one person's debts, remaining amounts, creation dates and payment history.", { personId: id }, ["personId"]),
  tool("add_item", "Add a debt. Supply personId for an existing person, or person for a new one. Check all records including settled people first.",
    { personId: id, person, amount, reason, createdDate: date }, ["amount"], "add"),
  tool("edit_item", "Correct an item's original amount, reason or creation date. Amount cannot fall below payments.",
    { personId: id, itemId: id, amount, reason, createdDate: date }, ["personId", "itemId"], "edit"),
  tool("edit_person", "Correct the name or start date of a person's record.", { personId: id, person, createdDate: date }, ["personId"], "edit"),
  tool("record_payment", "Record money already received. Omit itemId unless the user specifies an item. Automatically clear an exact remaining balance or pay the smallest balances first in one call. Does not move money.",
    { personId: id, itemId: id, amount, date }, ["personId", "amount"], "add"),
  tool("edit_payment", "Correct a payment amount, date or item for this person.",
    { personId: id, paymentId: id, itemId: id, amount, date }, ["personId", "paymentId"], "edit"),
  tool("delete_payment", "Remove a confirmed payment entry and restore its balance.", { personId: id, paymentId: id, confirm: remove }, ["personId", "paymentId", "confirm"], "delete"),
  tool("delete_item", "Remove an item without payments. Removing the last item removes the record.", { personId: id, itemId: id, confirm: remove }, ["personId", "itemId", "confirm"], "delete"),
  tool("delete_person", "Delete the entire record and its payment history. Confirm exact name with the user first.",
    { personId: id, person, confirm: remove }, ["personId", "person", "confirm"], "delete"),
  tool("set_currency", "Change the Debt Tracker currency label across all debts. Does not convert amounts. Confirm the change first.",
    { currency, confirm: { type: "boolean", const: true } }, ["currency", "confirm"], "edit")
];

export class DebtError extends Error {}
function check(ok, message = "Check the supplied fields and try again.") {
  if (!ok) throw new DebtError(message);
}
function validate(schema, args) {
  check(args && typeof args === "object" && !Array.isArray(args));
  for (const key of schema.required) check(Object.hasOwn(args, key), "Missing " + key);
  for (const [key, value] of Object.entries(args)) {
    check(Object.hasOwn(schema.properties, key));
    const rule = schema.properties[key];
    check(typeof value === rule.type);
    if (rule.enum) check(rule.enum.includes(value));
    if (rule.const !== undefined) check(value === rule.const);
    if (rule.type === "number") check(value >= rule.minimum && value <= rule.maximum && Math.round(value * 100) / 100 === value);
    if (rule.maxLength) check(value.length <= rule.maxLength && (!rule.minLength || value.trim()));
    if (rule.pattern) check(new RegExp(rule.pattern).test(value) && !value.startsWith("0000") &&
      Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value, "Invalid calendar date.");
  }
}

const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/London" }).format(new Date());
const cents = n => Math.round(Number(n) * 100);
const sum = rows => rows.reduce((n, row) => n + cents(row.amount), 0);
const key = s => s.trim().replace(/\s+/g, " ").toLowerCase();
const find = (rows, target) => {
  const matches = rows.filter(row => row.id === target);
  check(matches.length === 1, "No unique matching ID. Refresh your lookup.");
  return matches[0];
};
function itemLeft(debt, item) {
  return cents(item.amount) - sum(debt.payments.filter(pay => pay.itemId === item.id));
}
function summary(d) {
  return { personId: d.id, person: d.person, createdDate: d.createdDate || null, balance: (sum(d.items) - sum(d.payments)) / 100 };
}
function detail(d) {
  return { ...summary(d),
    items: d.items.map(i => ({ itemId: i.id, reason: i.reason || "", amount: i.amount, remaining: itemLeft(d, i) / 100,
      createdDate: i.createdDate || null, dateEstimated: Boolean(i.dateEstimated) })),
    payments: d.payments.map(p => ({ paymentId: p.id, transactionId: p.transactionId || p.id, amount: p.amount, itemId: p.itemId, date: p.date })) };
}

function mutate(debts, name, a, state) {
  if (name === "set_currency") {
    state.settings.moneyOwedCurrency = a.currency;
    return { currency: a.currency };
  }
  if (name === "add_item") check(Boolean(a.person) !== Boolean(a.personId), "Specify either a new name or an existing personId.");
  if (a.person && name !== "delete_person") {
    check(!debts.some(d => d.id !== a.personId && key(d.person) === key(a.person)), "That name exists. Look it up including settled people and use its personId.");
  }
  let d;
  if (name === "add_item" && a.person) {
    d = { id: crypto.randomUUID(), person: a.person.trim(), createdDate: a.createdDate || today(), items: [], payments: [] };
    debts.push(d);
  } else d = find(debts, a.personId);
  const item = a.itemId ? find(d.items, a.itemId) : null;
  const payment = a.paymentId ? find(d.payments, a.paymentId) : null;
  switch (name) {
    case "add_item":
      d.items.push({ id: crypto.randomUUID(), amount: a.amount, reason: a.reason?.trim() || "", createdDate: a.createdDate || today() });
      break;
    case "edit_item":
      check(a.amount || a.reason !== undefined || a.createdDate);
      if (a.amount) item.amount = a.amount;
      if (a.reason !== undefined) item.reason = a.reason.trim();
      if (a.createdDate) { item.createdDate = a.createdDate; item.dateEstimated = false; }
      break;
    case "edit_person":
      check(a.person || a.createdDate);
      if (a.person) d.person = a.person.trim();
      if (a.createdDate) d.createdDate = a.createdDate;
      break;
    case "record_payment": {
      const parts = item ? [{ itemId: item.id, amount: a.amount }] : allocatePayment(d, a.amount);
      check(parts.length, "Payment cannot exceed the outstanding balance. Check the person's items.");
      const paidOn = a.date || today();
      const transactionId = crypto.randomUUID();
      for (const part of parts) d.payments.push({ id: crypto.randomUUID(), transactionId, ...part, date: paidOn });
      break;
    }
    case "edit_payment": {
      const before = { ...payment };
      check(item || a.amount || a.date);
      if (item) payment.itemId = item.id;
      if (a.amount) payment.amount = a.amount;
      if (a.date) payment.date = a.date;
      (d.paymentChanges ??= []).push({ at: new Date().toISOString(), before, after: { ...payment } });
      break;
    }
    case "delete_payment":
      (d.paymentChanges ??= []).push({ at: new Date().toISOString(), before: payment });
      d.payments.splice(d.payments.indexOf(payment), 1);
      break;
    case "delete_item":
      check(!d.payments.some(p => p.itemId === item.id), "Cannot remove an item with payments.");
      d.items.splice(d.items.indexOf(item), 1);
      break;
    case "delete_person":
      check(a.person === d.person, "Confirm the exact name.");
      break;
    default: throw new DebtError("Unknown operation.");
  }
  if (!d.items.length || name === "delete_person") {
    debts.splice(debts.indexOf(d), 1);
    return { removedPersonId: d.id };
  }
  check(d.items.every(i => itemLeft(d, i) >= 0), "Payments cannot exceed the original item amount.");
  d.amount = sum(d.items) / 100;
  d.reason = d.items[0].reason || "";
  return summary(d);
}

const stale = "The tracker has changed. Read the latest records and check the intended change before proceeding.";
export async function runDebtTool(db, hash, tool, args) {
  validate(tool.inputSchema, args);
  const row = await db.prepare(`SELECT s.payload, s.google_sub, s.updated_ms FROM debt_agent g
    JOIN account_sync s ON s.google_sub=g.google_sub
    WHERE g.access_hash=? AND g.access_until>?`).bind(hash, Date.now()).first();
  check(row, "Open Simply Pay and sync this account first.");
  const state = JSON.parse(row.payload);
  const debts = state.moneyOwed;
  check(Array.isArray(debts) && state.settings && debts.every(d => typeof d.person === "string" && Array.isArray(d.items) && Array.isArray(d.payments)),
    "Open the current Simply Pay site and sync your records before using this connection.");
  const currentCurrency = () => state.settings.moneyOwedCurrency || state.settings.currency || "GBP";
  const revision = () => sha256(JSON.stringify([debts, currentCurrency(), state.agentRevision || ""]));
  let version = await revision();
  let result;
  if (tool.name === "list_debts") {
    const search = key(args.search || "");
    const status = args.status || "outstanding";
    const people = debts.filter(d => key(d.person).includes(search) || d.items.some(i => key(i.reason || "").includes(search)))
      .map(summary).filter(d => status === "all" || (d.balance > 0) === (status === "outstanding"));
    result = { people, totalOutstanding: debts.reduce((n, d) => n + Math.max(0, sum(d.items) - sum(d.payments)), 0) / 100 };
  } else if (tool.name === "get_person") {
    result = detail(find(debts, args.personId));
  } else {
    check(args.version === version, stale);
    result = mutate(debts, tool.name, args, state);
    const time = Math.max(Date.now(), row.updated_ms + 1);
    state.updatedAt = new Date(time).toISOString();
    state.agentRevision = crypto.randomUUID();
    const payload = JSON.stringify(state);
    check(new TextEncoder().encode(payload).length <= 900000, "Sync storage limit reached.");
    const saved = await db.prepare(`UPDATE account_sync SET payload=?, updated_at=?, updated_ms=?, modified_at=?
      WHERE google_sub=? AND payload=? AND EXISTS
      (SELECT 1 FROM debt_agent g WHERE g.google_sub=account_sync.google_sub AND g.access_hash=? AND g.access_until>?)`)
      .bind(payload, state.updatedAt, time, Date.now(), row.google_sub, row.payload, hash, Date.now()).run();
    check(saved.meta.changes === 1, stale);
    version = await revision();
  }
  await db.prepare("UPDATE debt_agent SET last_tool=?, last_used=? WHERE access_hash=?").bind(tool.name, Date.now(), hash).run();
  return { ...result, version, currency: currentCurrency(), updatedAt: state.updatedAt || null };
}
