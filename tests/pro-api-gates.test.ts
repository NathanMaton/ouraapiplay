import assert from 'node:assert/strict';
import test from 'node:test';
import { NextRequest } from 'next/server';
import { POST as sendChat } from '../src/app/api/chat/route';
import { POST as createReport } from '../src/app/api/reports/route';

test('chat and report creation require a matching active Pro subscription or trial', async (t) => {
  const env = {
    NEXT_PUBLIC_SUPABASE_URL: 'https://supabase.example.com',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: 'test-anon-key',
    SUPABASE_SERVICE_ROLE_KEY: 'test-service-key',
    STRIPE_SECRET_KEY: 'sk_live_example',
    AI_GATEWAY_API_KEY: '',
    VERCEL_OIDC_TOKEN: '',
  };
  for (const [key, value] of Object.entries(env)) {
    const original = process.env[key];
    process.env[key] = value;
    t.after(() => {
      if (original === undefined) delete process.env[key];
      else process.env[key] = original;
    });
  }
  if (!('WebSocket' in globalThis)) {
    Object.defineProperty(globalThis, 'WebSocket', {
      configurable: true,
      value: class UnexpectedWebSocket {
        constructor() {
          assert.fail('Pro API requests must not open a WebSocket');
        }
      },
    });
    t.after(() => { Reflect.deleteProperty(globalThis, 'WebSocket'); });
  }

  let subscription: { plan: string; status: string; test_mode: boolean } | null;
  const requests: string[] = [];
  t.mock.method(globalThis, 'fetch', async (input: string, init: RequestInit) => {
    const url = new URL(input);
    assert.equal(url.origin, env.NEXT_PUBLIC_SUPABASE_URL);
    requests.push(url.pathname);
    if (url.pathname === '/auth/v1/user') {
      assert.equal(new Headers(init.headers).get('authorization'), 'Bearer user-token');
      return Response.json({ id: 'user-123' });
    }
    if (url.pathname === '/rest/v1/hl_subscriptions') {
      assert.equal(url.searchParams.get('user_id'), 'eq.user-123');
      return Response.json(subscription ? [subscription] : []);
    }
    if (init.method === 'POST') {
      assert.ok(['/rest/v1/hl_chat_messages', '/rest/v1/hl_shared_reports'].includes(url.pathname));
      const row = JSON.parse(String(init.body));
      assert.equal(row.user_id, 'user-123');
      return Response.json({ id: 'inserted-row', ...row });
    }
    return Response.json([]);
  });

  const cases = [
    { name: 'free account with no subscription', row: null, allowed: false },
    { name: 'inactive Pro subscription', row: { plan: 'pro', status: 'canceled', test_mode: false }, allowed: false },
    { name: 'test-mode Pro subscription in live mode', row: { plan: 'pro', status: 'active', test_mode: true }, allowed: false },
    { name: 'active Pro subscription', row: { plan: 'pro', status: 'active', test_mode: false }, allowed: true },
    { name: 'Pro trial', row: { plan: 'pro', status: 'trialing', test_mode: false }, allowed: true },
  ];
  for (const { name, row, allowed } of cases) {
    for (const route of [
      { path: '/api/chat', post: sendChat, body: { message: 'Summarize my health' }, result: 'reply' },
      { path: '/api/reports', post: createReport, body: {}, result: 'sharePath' },
    ] as const) {
      await t.test(`${route.path}: ${name}`, async () => {
        subscription = row;
        requests.length = 0;
        const res = await route.post(new NextRequest(`https://lab.example.com${route.path}`, {
          method: 'POST',
          headers: { Authorization: 'Bearer user-token', 'Content-Type': 'application/json' },
          body: JSON.stringify(route.body),
        }));
        const data = await res.json();
        assert.equal(res.status, allowed ? 200 : 402, JSON.stringify(data));
        if (allowed) {
          assert.equal(typeof data[route.result], 'string');
          assert.ok(data[route.result].length > 0);
        } else {
          assert.match(data.error, /Lab of One Pro/);
          assert.deepEqual(requests, ['/auth/v1/user', '/rest/v1/hl_subscriptions']);
        }
      });
    }
  }
});
