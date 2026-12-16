import crypto from 'crypto';

function getKey(): Buffer {
  const secret =
    process.env.APP_ENCRYPTION_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    'dev-fallback-secret-do-not-use-in-prod';
  return crypto.createHash('sha256').update(secret).digest();
}

export function encryptJson(payload: Record<string, unknown>): string {
  const key = getKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString('base64url');
}

export function decryptJson<T = Record<string, unknown>>(encoded: string): T {
  const key = getKey();
  const raw = Buffer.from(encoded, 'base64url');
  const iv = raw.subarray(0, 12);
  const tag = raw.subarray(12, 28);
  const ciphertext = raw.subarray(28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return JSON.parse(decrypted.toString('utf8')) as T;
}

export interface OAuthStatePayload {
  userId: string;
  provider: string;
  ts: number;
  returnOrigin?: string;
}

const ALLOWED_OAUTH_RETURN_ORIGINS = new Set([
  'https://labofone.app',
  'https://www.labofone.app',
  'https://ouraapiplay.vercel.app',
]);

export function sanitizeOAuthReturnOrigin(
  candidate: string | undefined,
  fallback: string
): string {
  const cleanFallback = fallback.replace(/\/$/, '');
  if (!candidate) return cleanFallback;
  try {
    const parsed = new URL(candidate);
    const origin = parsed.origin;
    if (ALLOWED_OAUTH_RETURN_ORIGINS.has(origin)) return origin;
    if (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return origin;
    }
    const envOrigin = process.env.NEXT_PUBLIC_APP_URL
      ? new URL(process.env.NEXT_PUBLIC_APP_URL).origin
      : null;
    if (envOrigin && origin === envOrigin) return origin;
    const whoopRedirectOrigin = process.env.WHOOP_REDIRECT_URI?.trim()
      ? new URL(process.env.WHOOP_REDIRECT_URI.trim()).origin
      : null;
    if (whoopRedirectOrigin && origin === whoopRedirectOrigin) return origin;
    const fallbackOrigin = new URL(cleanFallback).origin;
    if (origin === fallbackOrigin) return origin;
  } catch {
    // Fall back on malformed origin
  }
  return cleanFallback;
}

export function signOAuthState(data: OAuthStatePayload): string {
  const payload = Buffer.from(JSON.stringify(data), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getKey()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyOAuthState(
  state: string,
  expectedProvider: string
): OAuthStatePayload | null {
  const parts = state.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', getKey()).update(payload).digest('base64url');
  if (sig.length !== expectedSig.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as OAuthStatePayload;
    if (parsed.provider !== expectedProvider) return null;
    // 15 minute window
    if (Date.now() - Number(parsed.ts) > 15 * 60 * 1000) return null;
    if (!parsed.userId) return null;
    return parsed;
  } catch {
    return null;
  }
}
