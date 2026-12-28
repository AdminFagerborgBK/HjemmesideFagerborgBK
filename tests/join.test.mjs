// Node 24. Exercise the Edge handler with mocked Cloudflare, Auth and mail.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { registerHooks } from 'node:module';

const previousFetch = globalThis.fetch;
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('npm:@supabase/supabase-js@')) {
      return {
        url: 'data:text/javascript,export const createClient=()=>globalThis.joinClient()',
        shortCircuit: true,
      };
    }
    return nextResolve(specifier, context);
  },
});
let handler;
let settings;
globalThis.Deno = {
  serve: callback => { handler = callback; },
  env: { get: key => settings[key] },
};
await import('../supabase/functions/join/index.ts');
hooks.deregister();
after(() => {
  globalThis.fetch = previousFetch;
  delete globalThis.Deno;
  delete globalThis.joinClient;
});

async function join({ token = 'synthetic-challenge', configured = true, status = 200,
                      success = false, timeout = false, existing = true } = {}) {
  settings = {
    TURNSTILE_SECRET_KEY: configured ? 'synthetic' : undefined,
    RESEND_API_KEY: 'synthetic',
  };
  const calls = [];
  globalThis.fetch = async (url, options) => {
    if (url === 'https://challenges.cloudflare.com/turnstile/v0/siteverify') {
      calls.push('verify');
      assert.equal(options.body.get('response'), token);
      if (timeout) throw new Error('No response');
      return Response.json({ success }, { status });
    }
    calls.push('mail');
    assert.equal(url, 'https://api.resend.com/emails');
    return Response.json({ id: 'sample-receipt' });
  };
  globalThis.joinClient = () => {
    calls.push('database');
    const query = {
      select: () => query,
      eq: () => query,
      maybeSingle: async () => ({ data: existing ? { id: 'fixture' } : null }),
      insert: () => { calls.push('insert'); return query; },
      single: async () => ({ data: { id: 'fixture' } }),
    };
    return { from: () => query };
  };
  const response = await handler(new Request('https://example.invalid/', {
    method: 'POST',
    body: JSON.stringify({ email: 'test@example.invalid', turnstile_token: token }),
  }));
  return { calls, status: response.status, data: await response.json() };
}

test('missing challenge or missing server configuration cannot access the database or send mail', async () => {
  for (const input of [{ token: '' }, { token: '  ' }, { token: {} }, { configured: false }]) {
    const response = await join(input);
    assert.equal(response.status, 400);
    assert.deepEqual(response.calls, []);
  }
});
test('challenge rejection, HTTP failure and timeout stop before any member lookup or email', async () => {
  for (const input of [{}, { success: true, status: 503 }, { timeout: true }]) {
    const response = await join(input);
    assert.equal(response.status, 400);
    assert.deepEqual(response.calls, ['verify']);
  }
});
test('a verified challenge retains the existing and new member flows', async () => {
  for (const existing of [true, false]) {
    const response = await join({ success: true, existing });
    assert.equal(response.status, 200);
    assert.equal(response.data.status, existing ? 'exists' : 'created');
    assert.equal(response.data.mailAccepted, true);
    assert.deepEqual(response.calls, existing
      ? ['verify', 'database', 'mail']
      : ['verify', 'database', 'insert', 'mail', 'mail']);
  }
});
