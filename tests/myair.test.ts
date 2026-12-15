import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchMyAirNights, loginMyAir } from '../src/lib/myair';

const idToken = `x.${Buffer.from(JSON.stringify({ myAirCountryId: 'US' })).toString('base64url')}.y`;

function fakeFetch(opts: { authn?: unknown; authnStatus?: number; graphql?: unknown } = {}) {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const impl = (async (url: string, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    const u = String(url);
    if (u.endsWith('/api/v1/authn')) {
      return new Response(JSON.stringify(opts.authn ?? { status: 'SUCCESS', sessionToken: 'sess' }), {
        status: opts.authnStatus ?? 200,
      });
    }
    if (u.includes('/v1/authorize')) {
      return new Response(null, { status: 302, headers: { location: 'https://myair.resmed.com#code=abc&state=s' } });
    }
    if (u.endsWith('/v1/token')) {
      return new Response(JSON.stringify({ access_token: 'tok', id_token: idToken }));
    }
    return new Response(
      JSON.stringify(
        opts.graphql ?? {
          data: {
            getPatientWrapper: {
              sleepRecords: {
                items: [
                  { startDate: '2026-12-12', totalUsage: 0, ahi: 0, leakPercentile: 0, sleepScore: 0 },
                  { startDate: '2026-12-13', totalUsage: 462, ahi: 1.4, leakPercentile: 6.2, sleepScore: 88 },
                  { startDate: '2026-12-14', totalUsage: 501, ahi: 0.6, leakPercentile: 3.1, sleepScore: 95 },
                ],
              },
            },
          },
        }
      )
    );
  }) as typeof fetch;
  return { impl, calls };
}

test('myAir sync signs in with PKCE and maps used nights', async () => {
  const { impl, calls } = fakeFetch();
  const result = await fetchMyAirNights({ email: 'a@b.c', password: 'pw' }, 30, impl);
  assert.equal(result.format, 'myair');
  assert.deepEqual(
    result.nights.map((n) => [n.nightOf, n.usageHours, n.ahi, n.leak95, n.myairScore, n.pressureMedian]),
    [
      ['2026-12-13', 7.7, 1.4, 6.2, 88, null],
      ['2026-12-14', 8.35, 0.6, 3.1, 95, null],
    ]
  );
  const authorize = new URL(calls[1].url);
  assert.equal(authorize.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(authorize.searchParams.get('sessionToken'), 'sess');
  const token = new URLSearchParams(String(calls[2].init?.body));
  assert.equal(token.get('code'), 'abc');
  assert.ok(token.get('code_verifier'));
  const headers = calls[3].init?.headers as Record<string, string>;
  assert.equal(headers.Authorization, 'Bearer tok');
  assert.equal(headers.rmdcountry, 'US');
  assert.ok(headers.rmdhandsetid, 'myAir rejects calls without handset headers');
});

test('myAir sign-in reports bad passwords and email-code prompts', async () => {
  await assert.rejects(
    loginMyAir({ email: 'a@b.c', password: 'bad' }, fakeFetch({ authn: { errorCode: 'E0000004' }, authnStatus: 401 }).impl),
    /rejected that email or password/
  );
  await assert.rejects(
    loginMyAir({ email: 'a@b.c', password: 'pw' }, fakeFetch({ authn: { status: 'MFA_REQUIRED' } }).impl),
    /email verification code/
  );
});

test('myAir sync surfaces GraphQL errors and empty histories', async () => {
  await assert.rejects(
    fetchMyAirNights({ email: 'a@b.c', password: 'pw' }, 30, fakeFetch({ graphql: { errors: [{ message: 'Error' }] } }).impl),
    /sleep records failed/
  );
  const empty = await fetchMyAirNights(
    { email: 'a@b.c', password: 'pw' },
    30,
    fakeFetch({ graphql: { data: { getPatientWrapper: { sleepRecords: { items: [] } } } } }).impl
  );
  assert.deepEqual(empty.nights, []);
});
