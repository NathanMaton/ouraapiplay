import { NextRequest, NextResponse } from 'next/server';
import { getAdminSupabase } from '@/lib/supabase';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const cleanToken = (token || '').trim();
    if (!cleanToken || cleanToken.length < 16 || cleanToken.length > 128) {
      return NextResponse.json({ error: 'Report not found' }, { status: 404 });
    }

    const admin = getAdminSupabase();
    const { data, error } = await admin
      .from('hl_shared_reports')
      .select('title, snapshot, expires_at, revoked_at, created_at')
      .eq('token', cleanToken)
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      return NextResponse.json({ error: 'Report not found' }, { status: 404 });
    }

    if (data.revoked_at) {
      return NextResponse.json({ error: 'This report link has been revoked.' }, { status: 410 });
    }
    if (data.expires_at && new Date(data.expires_at).getTime() < Date.now()) {
      return NextResponse.json({ error: 'This report link has expired.' }, { status: 410 });
    }

    return NextResponse.json(
      {
        report: {
          title: data.title,
          createdAt: data.created_at,
          expiresAt: data.expires_at,
          snapshot: data.snapshot,
        },
      },
      {
        headers: {
          'Cache-Control': 'private, no-store',
          'X-Robots-Tag': 'noindex, nofollow',
        },
      }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load shared report' },
      { status: 500 }
    );
  }
}
