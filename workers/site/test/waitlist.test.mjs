// Run: node --test workers/site/test/*.test.mjs
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import worker from '../src/index.js';

const settings = { LISTMONK_URL: 'https://lists.test/', LISTMONK_USER: 'user', LISTMONK_TOKEN: 'token', LISTMONK_LIST_ID: '4' };
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

// Replaces fetch with a queue of [status, data] answers and records what was asked.
function listmonk(...answers) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url, ...init, body: init.body && JSON.parse(init.body) });
    const [status, data] = answers.shift();
    return new Response(JSON.stringify({ data }), { status });
  };
  return calls;
}
const post = (body, { env = settings, headers = {}, method = 'POST' } = {}) =>
  worker.fetch(new Request('https://vyago.app/api/waitlist', {
    method,
    headers: { Origin: 'https://vyago.app', 'Content-Type': 'application/json', ...headers },
    body: method === 'POST' ? JSON.stringify(body) : undefined,
  }), env);

test('a new address goes on the waitlist and no other list', async () => {
  const calls = listmonk([200, { id: 1 }]);
  const res = await post({ email: '  Sam@Example.com ' });
  assert.deepEqual([res.status, await res.json()], [200, { ok: true }]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://lists.test/api/subscribers');
  assert.equal(calls[0].headers.Authorization, 'token user:token');
  assert.equal(calls[0].body.email, 'sam@example.com');
  assert.deepEqual(calls[0].body.lists, [4]);
});

test('joining twice is fine and changes nothing', async () => {
  const calls = listmonk([409], [200, { results: [{ id: 7, email: 'sam@example.com', lists: [{ id: 4, subscription_status: 'unconfirmed' }] }] }]);
  assert.equal((await post({ email: 'sam@example.com' })).status, 200);
  assert.equal(calls.length, 2);
});

test('someone who left the waitlist can join again', async () => {
  const calls = listmonk([409], [200, { results: [{ id: 7, email: 'sam@example.com', lists: [{ id: 4, subscription_status: 'unsubscribed' }] }] }], [200, true]);
  assert.equal((await post({ email: 'sam@example.com' })).status, 200);
  assert.deepEqual(calls[2].body, { ids: [7], action: 'add', target_list_ids: [4], status: 'unconfirmed' });
});

test('an address only on another list is not reported as added', async () => {
  listmonk([409], [200, { results: [] }]);
  const res = await post({ email: 'sam@example.com' });
  assert.deepEqual([res.status, (await res.json()).error], [409, 'manual']);
});

test('bad input, other sites and bots never reach Listmonk', async () => {
  const calls = listmonk();
  for (const email of ['', 'sam', 'sam@example', 'a b@example.com', 'sam@example.com, x@y.com', null, 5]) assert.equal((await post({ email })).status, 400);
  assert.equal((await post(null)).status, 400);
  assert.equal((await post({ email: 'sam@example.com' }, { headers: { Origin: 'https://evil.test' } })).status, 403);
  assert.equal((await post({ email: 'sam@example.com' }, { headers: { 'Content-Type': 'text/plain' } })).status, 415);
  assert.equal((await post(null, { method: 'GET' })).status, 405);
  assert.equal((await post({ email: 'sam@example.com', website: 'x' })).status, 200);
  assert.equal((await post({ email: 'sam@example.com' }, { env: { ...settings, WAITLIST_LIMIT: { limit: async () => ({ success: false }) } } })).status, 429);
  assert.equal(calls.length, 0);
});

test('missing settings and Listmonk errors are failures, not success', async () => {
  assert.equal((await post({ email: 'sam@example.com' }, { env: { ...settings, LISTMONK_LIST_ID: '' } })).status, 503);
  listmonk([403]);
  assert.equal((await post({ email: 'sam@example.com' })).status, 502);
  globalThis.fetch = async () => { throw new Error('down'); };
  assert.equal((await post({ email: 'sam@example.com' })).status, 502);
});
