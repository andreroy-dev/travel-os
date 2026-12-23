// POST /api/waitlist: adds an email to the Vyago waitlist, a list of its own in the self-hosted Listmonk.
// It uses a Listmonk API user whose role can manage that one list and nothing else, so this code can't
// touch any other list or its subscribers. Emails are never logged.
//
// Settings: LISTMONK_URL, LISTMONK_USER, LISTMONK_LIST_ID (wrangler.jsonc vars) and LISTMONK_TOKEN (Worker secret).
// Until all four are set the route answers 503 and the popup tells people to write to support instead.

const EMAIL = /^[A-Za-z0-9.!#$&'*+/=?^_`{|}~-]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/;
const MAX_BODY = 2000;
const TIMEOUT_MS = 10000;

export async function waitlist(request, env) {
  if (request.method !== "POST") return reply(405, "method", { Allow: "POST" });
  // Only the site's own pages. A JSON body also means another site can't post here with a plain form.
  if (request.headers.get("Origin") !== new URL(request.url).origin) return reply(403, "origin");
  if (!/^application\/json\b/i.test(request.headers.get("Content-Type") || "")) return reply(415, "type");

  if (env.WAITLIST_LIMIT) {
    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    const { success } = await env.WAITLIST_LIMIT.limit({ key: ip });
    if (!success) return reply(429, "busy");
  }

  let body;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY) return reply(413, "size");
    body = JSON.parse(text);
  } catch {
    return reply(400, "email");
  }
  // "website" is a hidden field people never see. Bots that fill it in are told it worked.
  if (body?.website) return reply(200);
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  if (email.length > 254 || !EMAIL.test(email)) return reply(400, "email");

  const listId = Number(env.LISTMONK_LIST_ID);
  if (!env.LISTMONK_URL || !env.LISTMONK_USER || !env.LISTMONK_TOKEN || !Number.isInteger(listId) || listId < 1) {
    console.error("waitlist: Listmonk settings are missing");
    return reply(503, "unavailable");
  }

  try {
    return (await addToList(env, listId, email)) ? reply(200) : reply(409, "manual");
  } catch (error) {
    console.error("waitlist:", error.message);
    return reply(502, "unavailable");
  }
}

// True once the address is on the list. False when Listmonk knows the address from another list only:
// this API user isn't allowed to change those people, so someone has to add them by hand.
async function addToList(env, listId, email) {
  const created = await listmonk(env, "POST", "/api/subscribers", {
    email,
    name: "",
    status: "enabled",
    lists: [listId],
    attribs: { source: "vyago.app waitlist" },
  });
  if (created.ok) return true;
  if (created.status !== 409) throw new Error(`Listmonk create ${created.status}`);

  const found = await listmonk(env, "GET", `/api/subscribers?${new URLSearchParams({ list_id: listId, search: email, per_page: "50" })}`);
  if (!found.ok) throw new Error(`Listmonk search ${found.status}`);
  const person = (await found.json()).data?.results?.find((s) => s.email.toLowerCase() === email);
  if (!person || person.status === "blocklisted") {
    console.warn("waitlist: address is in Listmonk but can't be added by the waitlist user");
    return false;
  }
  const membership = person.lists?.find((l) => l.id === listId);
  if (membership?.subscription_status !== "unsubscribed") return true;

  // They left the waitlist earlier and are asking to be back on it.
  const readded = await listmonk(env, "PUT", "/api/subscribers/lists", {
    ids: [person.id],
    action: "add",
    target_list_ids: [listId],
    status: "unconfirmed",
  });
  if (!readded.ok) throw new Error(`Listmonk re-add ${readded.status}`);
  return true;
}

function listmonk(env, method, path, body) {
  return fetch(env.LISTMONK_URL.replace(/\/+$/, "") + path, {
    method,
    headers: {
      Authorization: `token ${env.LISTMONK_USER}:${env.LISTMONK_TOKEN}`,
      ...(body && { "Content-Type": "application/json" }),
    },
    body: body && JSON.stringify(body),
    redirect: "manual",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

function reply(status, error, headers = {}) {
  return new Response(JSON.stringify(error ? { ok: false, error } : { ok: true }), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers },
  });
}
