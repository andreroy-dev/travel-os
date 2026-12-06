// Passes each message sent to <code>@in.vyago.app to the API's /emails/inbound endpoint.
// The API's free Render plan can take ~40 s to wake, so the call is retried with back-off.

const MAX_RAW_BYTES = 14 * 1024 * 1024; // base64 grows it by a third; the API takes 20 MB
const RETRY_DELAYS_MS = [2000, 5000, 10000, 20000, 30000]; // ~67 s of waiting in all
const ATTEMPT_TIMEOUT_MS = 60000;

export default {
  async email(message, env, ctx) {
    if (message.rawSize > MAX_RAW_BYTES) {
      message.setReject("Message too large for Vyago (limit 14 MB).");
      return;
    }
    const raw = await new Response(message.raw).arrayBuffer();
    const body = JSON.stringify({ to: message.to, from: message.from, raw: toBase64(raw) });

    const outcome = await deliver(env, body);
    if (outcome === "ok") return;
    if (outcome === "unknown-address") {
      message.setReject("This Vyago forwarding address does not exist.");
      return;
    }
    // The API could not take it: keep a copy rather than lose the booking.
    if (env.FALLBACK_ADDRESS) {
      await message.forward(env.FALLBACK_ADDRESS);
      return;
    }
    throw new Error(`Vyago API did not accept the message (${outcome}).`);
  },
};

export async function deliver(env, body, sleep = wait) {
  let last = "no-attempt";
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
    if (attempt > 0) await sleep(RETRY_DELAYS_MS[attempt - 1]);
    try {
      const response = await fetch(env.API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Inbound-Secret": env.INBOUND_EMAIL_SECRET },
        body,
        signal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
      });
      if (response.ok) return "ok";
      if (response.status === 404) {
        // 404 means either "address not registered" or "forwarding not set up".
        const text = await response.text();
        if (text.includes("not registered")) return "unknown-address";
        last = "404 forwarding off";
        continue;
      }
      last = `HTTP ${response.status}`;
      // 401 (wrong secret) and 422 (unreadable message) will not improve with a retry.
      if (response.status === 401 || response.status === 422) return last;
    } catch (error) {
      last = error && error.name ? error.name : "network error";
    }
  }
  return last;
}

function toBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
