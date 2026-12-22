import assert from 'node:assert/strict';
import test from 'node:test';

import { createIdentity } from './billingIdentity.ts';

function fake({ failLogin = 0 } = {}) {
  const calls = [];
  let fails = failLogin;
  return {
    calls,
    sdk: {
      configure: (id) => calls.push(`configure ${id}`),
      logIn: async (id) => {
        await new Promise((r) => setTimeout(r, 2));
        calls.push(`logIn ${id}`);
        if (fails-- > 0) throw new Error('offline');
      },
      logOut: async () => {
        await new Promise((r) => setTimeout(r, 5));
        calls.push('logOut');
      },
    },
  };
}

test('configures once, then signs the next person in to the same SDK', async () => {
  const f = fake();
  const id = createIdentity(f.sdk);
  await id.set('a');
  await id.set('a');
  await id.set(null);
  await id.set('b');
  assert.deepEqual(f.calls, ['configure a', 'logOut', 'logIn b']);
  assert.equal(await id.ready(), 'b');
});

test('ready waits for a sign-in that is still under way', async () => {
  const f = fake();
  const id = createIdentity(f.sdk);
  void id.set('a');
  void id.set('b');
  assert.equal(await id.ready(), 'b');
});

test('nobody is signed in before set, or after signing out', async () => {
  const f = fake();
  const id = createIdentity(f.sdk);
  assert.equal(await id.ready(), null);
  await id.set('a');
  void id.set(null);
  assert.equal(await id.ready(), null);
});

test('a failed switch never leaves the previous person active, and is retried', async () => {
  const f = fake({ failLogin: 2 });
  const id = createIdentity(f.sdk);
  await id.set('a');
  await id.set('b');
  assert.equal(await id.ready(), null);
  assert.equal(await id.ready(), 'b');
});
