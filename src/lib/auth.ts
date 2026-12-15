import { NextRequest } from 'next/server';
import type { User } from '@supabase/supabase-js';
import { getAdminSupabase } from './supabase';

export class AuthError extends Error {
  status: number;
  constructor(message = 'Unauthorized', status = 401) {
    super(message);
    this.status = status;
  }
}

export async function requireUser(req: NextRequest): Promise<{ user: User; token: string }> {
  const authHeader = req.headers.get('authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    throw new AuthError('Missing Authorization Bearer token', 401);
  }
  const admin = getAdminSupabase();
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data?.user) {
    throw new AuthError('Invalid or expired session token', 401);
  }
  return { user: data.user, token };
}

export function getAppBaseUrl(req?: NextRequest): string {
  if (process.env.NEXT_PUBLIC_APP_URL) {
    return process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, '');
  }
  if (req) {
    const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
    const proto = req.headers.get('x-forwarded-proto') || 'https';
    if (host) return `${proto}://${host}`;
  }
  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL}`;
  }
  return 'http://localhost:3000';
}
