import { sha256, randomToken, json, sessionIdentity } from "../functions/api/sync.js";

export const issuer = "https://simply-pay.plexpoint.uk";
export const resource = issuer + "/mcp";
export const scope = "debts.manage";
export const challenge = `Bearer resource_metadata="${issuer}/.well-known/oauth-protected-resource/mcp", scope="${scope}"`;
const callback = /^https:\/\/chatgpt\.com\/(?:connector_platform_oauth_redirect|connector\/oauth\/[a-zA-Z0-9_-]{1,128})$/;
const clientId = async uri => "simply_" + await sha256(uri);
const invalid = () => json({ error: "invalid_request" }, 400);
const allowed = uri => typeof uri === "string" && callback.test(uri);

export function metadata({ request }) {
  const path = new URL(request.url).pathname;
  if (path === "/.well-known/oauth-authorization-server") return json({
    issuer, authorization_endpoint: issuer + "/oauth/authorize", token_endpoint: issuer + "/oauth/token",
    registration_endpoint: issuer + "/oauth/register", authorization_response_iss_parameter_supported: true,
    response_types_supported: ["code"], grant_types_supported: ["authorization_code", "refresh_token"],
    scopes_supported: [scope], token_endpoint_auth_methods_supported: ["none"], code_challenge_methods_supported: ["S256"]
  });
  if (["/.well-known/oauth-protected-resource", "/.well-known/oauth-protected-resource/mcp"].includes(path)) {
    return json({ resource, authorization_servers: [issuer], scopes_supported: [scope], bearer_methods_supported: ["header"] });
  }
  return new Response("Not found", { status: 404 });
}

async function validRequest(p) {
  return p && allowed(p.redirect_uri) && p.client_id === await clientId(p.redirect_uri) &&
    p.response_type === "code" && typeof p.state === "string" && p.state.length > 0 && p.state.length <= 2048 &&
    p.resource === resource && (!p.scope || p.scope === scope) &&
    p.code_challenge_method === "S256" && /^[\w-]{43}$/.test(p.code_challenge);
}

export async function oauth({ request, env }) {
  const url = new URL(request.url);
  if (url.origin !== issuer) return invalid();
  if (url.pathname === "/oauth/authorize" && request.method === "GET") {
    const p = Object.fromEntries(url.searchParams);
    if (url.search.length > 6000 || !(await validRequest(p))) return invalid();
    return new Response(null, { status: 302, headers: {
      Location: issuer + "/#connect-dots?" + url.searchParams.toString(),
      "Cache-Control": "no-store", "Referrer-Policy": "no-referrer"
    } });
  }
  if (request.method !== "POST" || Number(request.headers.get("Content-Length")) > 16384) return invalid();
  const body = await request.text();
  if (body.length > 16384) return invalid();
  if (url.pathname === "/oauth/register") {
    let input;
    try { input = JSON.parse(body); } catch { return invalid(); }
    const uris = input?.redirect_uris;
    if (!Array.isArray(uris) || uris.length !== 1 || !allowed(uris[0])) return json({ error: "invalid_redirect_uri" }, 400);
    return json({ client_id: await clientId(uris[0]), redirect_uris: uris, token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], scope }, 201);
  }
  if (url.pathname !== "/oauth/token") return invalid();
  const p = Object.fromEntries(new URLSearchParams(body));
  const badGrant = () => json({ error: "invalid_grant" }, 400);
  if (!p.client_id || (p.resource && p.resource !== resource) || (p.scope && p.scope !== scope)) return badGrant();
  const now = Date.now();
  const access = "sp_agent_a_" + randomToken(), refresh = "sp_agent_r_" + randomToken();
  const params = [await sha256(access), await sha256(refresh), now + 3600000, now + 90 * 86400000, p.client_id, now];
  let result;
  // Atomic exchange prevents a code or old refresh token being used twice.
  const exchange = `UPDATE debt_agent SET access_hash=?, refresh_hash=?, access_until=?, expires=?, code_hash=NULL,
    challenge=NULL WHERE client_id=? AND expires>?`;
  if (p.grant_type === "authorization_code" && p.code && allowed(p.redirect_uri) && /^[\w.~-]{43,128}$/.test(p.code_verifier || "")) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(p.code_verifier));
    const proof = btoa(String.fromCharCode(...new Uint8Array(digest))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
    result = await env.SYNC_DB.prepare(exchange + " AND code_hash=? AND challenge=? AND redirect_uri=?")
      .bind(...params, await sha256(p.code), proof, p.redirect_uri).run();
  } else if (p.grant_type === "refresh_token" && p.refresh_token) {
    result = await env.SYNC_DB.prepare(exchange + " AND refresh_hash=?").bind(...params, await sha256(p.refresh_token)).run();
  }
  if (result?.meta.changes !== 1) return badGrant();
  return json({ access_token: access, refresh_token: refresh, token_type: "Bearer", expires_in: 3600, scope });
}

export async function manage({ request, env }) {
  if (new URL(request.url).origin !== issuer || request.headers.has("Authorization") ||
      request.headers.get("X-Simply-Pay") !== "dots" ||
      (request.method !== "GET" && request.headers.get("Origin") !== issuer)) return json({ error: "Forbidden" }, 403);
  const user = await sessionIdentity(request, env);
  if (!user) return json({ error: "Sign in to Simply Pay first." }, 401);
  const db = env.SYNC_DB;
  if (request.method === "GET") {
    const row = await db.prepare("SELECT last_tool, last_used, expires FROM debt_agent WHERE google_sub=? AND access_hash IS NOT NULL AND expires>?")
      .bind(user.sub, Date.now()).first();
    return json({ connected: Boolean(row), ...row });
  }
  if (request.method !== "POST") return invalid();
  const input = await request.json().catch(() => null);
  if (!input || input.sub !== user.sub) return json({ error: "Reconnect the correct Google account first." }, 403);
  if (input.action === "disconnect") {
    await db.prepare("DELETE FROM debt_agent WHERE google_sub=?").bind(user.sub).run();
    return json({ connected: false });
  }
  const p = input.request;
  if (!["allow", "deny"].includes(input.action) || !(await validRequest(p))) return invalid();
  const redirect = new URL(p.redirect_uri);
  redirect.searchParams.set("state", p.state);
  redirect.searchParams.set("iss", issuer);
  if (input.action === "allow") {
    const code = "sp_agent_c_" + randomToken();
    await db.prepare(`INSERT OR REPLACE INTO debt_agent
      (google_sub, client_id, redirect_uri, challenge, code_hash, expires) VALUES (?,?,?,?,?,?)`)
      .bind(user.sub, p.client_id, p.redirect_uri, p.code_challenge, await sha256(code), Date.now() + 120000).run();
    redirect.searchParams.set("code", code);
  } else redirect.searchParams.set("error", "access_denied");
  return json({ redirect: redirect.href });
}
