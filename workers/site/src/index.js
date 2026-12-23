// The vyago.app website Worker. Static files in apps/web are served by Cloudflare's static
// assets; this script only handles the paths in wrangler.jsonc "run_worker_first":
//   /c/*            public share card pages, passed on to the API's /c/* routes
//   /api/waitlist   adds an email to the waitlist (waitlist.js)
// The API renders the page and sets its own headers (CSP, noindex, cache), so the response is
// passed through as it is, minus cookies.

import { waitlist } from "./waitlist.js";

const DEFAULT_API = "https://api.vyago.app";
// /c/{shareId}, /c/{shareId}/image, /c/{shareId}/og.png and /c/{shareId}/make (the "Make yours"
// redirect, which counts the click); nothing else is forwarded.
const SHARE_PATH = /^\/c\/[A-Za-z0-9]{10}(\/image|\/og\.png|\/make)?\/?$/;
const TIMEOUT_MS = 60000; // the API's free plan can take ~40 s to wake

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/waitlist") return waitlist(request, env);
    if (!url.pathname.startsWith("/c/")) return env.ASSETS.fetch(request);
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
    }
    if (!SHARE_PATH.test(url.pathname)) return notFound(env, request);

    const base = (env.API_ORIGIN || DEFAULT_API).replace(/\/+$/, "");
    const target = new URL(base + url.pathname.replace(/\/$/, ""));
    const version = url.searchParams.get("v");
    if (version && /^[A-Za-z0-9]{1,32}$/.test(version)) target.searchParams.set("v", version);

    let upstream;
    try {
      upstream = await fetch(target, {
        method: request.method,
        headers: { Accept: request.headers.get("Accept") || "*/*" },
        redirect: "manual",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      return new Response("Vyago is busy. Try again in a minute.", {
        status: 502,
        headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
      });
    }
    const headers = new Headers(upstream.headers);
    headers.delete("set-cookie");
    return new Response(upstream.body, { status: upstream.status, headers });
  },
};

async function notFound(env, request) {
  const page = await env.ASSETS.fetch(new Request(new URL("/404.html", request.url)));
  return new Response(page.body, { status: 404, headers: page.headers });
}
