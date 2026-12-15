import crypto from 'crypto';
import { parseMyAirJson, type CpapImportResult } from './cpap';

// ResMed has no public myAir API. These are the North America endpoints myair.resmed.com itself uses,
// as documented by the open-source Home Assistant integration (prestomation/resmed_myair_sensors).
const MYAIR_NA = {
  oktaUrl: 'https://resmed-ext-1.okta.com',
  authServerId: 'aus4ccsxvnidQgLmA297',
  clientId: '0oa4ccq1v413ypROi297',
  apiKey: 'da2-cenztfjrezhwphdqtwtbpqvzui',
  graphqlUrl: 'https://graphql.myair-prd.dht.live/graphql',
  redirectUrl: 'https://myair.resmed.com',
  product: 'myAir',
};

// myAir rejects GraphQL calls without handset headers (errorCode invalidHeaders).
const MYAIR_HANDSET_ID = '02c1c662-c289-41fd-a9ae-196ff15b5166';

export interface MyAirCredentials {
  email: string;
  password: string;
}

export interface MyAirTokens {
  accessToken: string;
  countryCode: string;
}

type FetchLike = typeof fetch;

async function readJson(res: Response, step: string): Promise<Record<string, unknown>> {
  try {
    return (await res.json()) as Record<string, unknown>;
  } catch {
    throw new Error(`myAir ${step} returned an unexpected response (HTTP ${res.status}).`);
  }
}

function base64Url(buf: Buffer): string {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function countryFromIdToken(idToken: string): string {
  try {
    const payload = JSON.parse(Buffer.from(idToken.split('.')[1] ?? '', 'base64url').toString('utf8'));
    if (typeof payload.myAirCountryId === 'string') return payload.myAirCountryId;
  } catch {
    // fall through
  }
  return 'US';
}

export async function loginMyAir(creds: MyAirCredentials, fetchImpl: FetchLike = fetch): Promise<MyAirTokens> {
  const jsonHeaders = { 'Content-Type': 'application/json', Accept: 'application/json' };
  const authnRes = await fetchImpl(`${MYAIR_NA.oktaUrl}/api/v1/authn`, {
    method: 'POST',
    headers: jsonHeaders,
    body: JSON.stringify({ username: creds.email, password: creds.password }),
  });
  const authn = await readJson(authnRes, 'sign-in');
  if (authn.status === 'MFA_REQUIRED') {
    throw new Error('myAir asked for an email verification code, which Health Lab cannot answer yet. Use the file upload instead.');
  }
  if (authn.status !== 'SUCCESS' || typeof authn.sessionToken !== 'string') {
    throw new Error(
      authnRes.status === 401 ? 'myAir rejected that email or password.' : `myAir sign-in failed (HTTP ${authnRes.status}).`
    );
  }

  const verifier = base64Url(crypto.randomBytes(40));
  const challenge = base64Url(crypto.createHash('sha256').update(verifier).digest());
  const authorize = new URL(`${MYAIR_NA.oktaUrl}/oauth2/${MYAIR_NA.authServerId}/v1/authorize`);
  authorize.search = new URLSearchParams({
    client_id: MYAIR_NA.clientId,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    prompt: 'none',
    redirect_uri: MYAIR_NA.redirectUrl,
    response_mode: 'fragment',
    response_type: 'code',
    sessionToken: authn.sessionToken,
    scope: 'openid profile email',
    state: crypto.randomBytes(8).toString('hex'),
  }).toString();
  const codeRes = await fetchImpl(authorize.toString(), { headers: jsonHeaders, redirect: 'manual' });
  const location = codeRes.headers.get('location') || '';
  const code = new URLSearchParams(location.split('#')[1] || '').get('code');
  if (!code) throw new Error('myAir did not return an authorization code.');

  const tokenRes = await fetchImpl(`${MYAIR_NA.oktaUrl}/oauth2/${MYAIR_NA.authServerId}/v1/token`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: MYAIR_NA.clientId,
      redirect_uri: MYAIR_NA.redirectUrl,
      grant_type: 'authorization_code',
      code_verifier: verifier,
      code,
    }).toString(),
  });
  const token = await readJson(tokenRes, 'token exchange');
  if (typeof token.access_token !== 'string') throw new Error('myAir did not return an access token.');
  return {
    accessToken: token.access_token,
    countryCode: typeof token.id_token === 'string' ? countryFromIdToken(token.id_token) : 'US',
  };
}

function isoDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export async function fetchMyAirSleepRecords(
  tokens: MyAirTokens,
  days = 30,
  fetchImpl: FetchLike = fetch
): Promise<Array<Record<string, unknown>>> {
  const end = new Date();
  const start = new Date(end.getTime() - days * 86400000);
  const query = `query GetPatientSleepRecords {
    getPatientWrapper {
      sleepRecords(startMonth: "${isoDay(start)}", endMonth: "${isoDay(end)}") {
        items { startDate totalUsage sleepScore usageScore ahiScore maskScore leakScore ahi maskPairCount leakPercentile }
      }
    }
  }`;
  const res = await fetchImpl(MYAIR_NA.graphqlUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': MYAIR_NA.apiKey,
      Authorization: `Bearer ${tokens.accessToken}`,
      rmdhandsetplatform: 'Web',
      rmdhandsetid: MYAIR_HANDSET_ID,
      rmdhandsetmodel: 'Chrome',
      rmdhandsetosversion: '127.0.6533.119',
      'accept-language': 'en-US,en;q=0.9',
      rmdproduct: MYAIR_NA.product,
      rmdappversion: '1.0.0',
      rmdlanguage: 'en',
      rmdcountry: tokens.countryCode,
    },
    body: JSON.stringify({ operationName: 'GetPatientSleepRecords', variables: {}, query }),
  });
  const body = await readJson(res, 'sleep records');
  const errors = body.errors as Array<{ message?: string }> | undefined;
  if (errors?.length) throw new Error(`myAir sleep records failed: ${errors[0]?.message ?? 'unknown error'}`);
  const data = body.data as { getPatientWrapper?: { sleepRecords?: { items?: unknown } } } | undefined;
  const items = data?.getPatientWrapper?.sleepRecords?.items;
  if (!Array.isArray(items)) throw new Error('myAir returned no sleep records.');
  return items as Array<Record<string, unknown>>;
}

export async function fetchMyAirNights(
  creds: MyAirCredentials,
  days = 30,
  fetchImpl: FetchLike = fetch
): Promise<CpapImportResult> {
  const tokens = await loginMyAir(creds, fetchImpl);
  const items = await fetchMyAirSleepRecords(tokens, days, fetchImpl);
  // Nights with no mask time come back as zero rows; keep only nights the machine was used.
  const used = items.filter((r) => Number(r.totalUsage) > 0);
  if (used.length === 0) return { format: 'myair', nights: [] };
  return parseMyAirJson(JSON.stringify(used));
}
