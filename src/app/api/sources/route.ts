import { NextRequest, NextResponse } from 'next/server';
import { AuthError, requireUser } from '@/lib/auth';
import { getAdminSupabase } from '@/lib/supabase';

export async function DELETE(req: NextRequest) {
  try {
    const { user } = await requireUser(req);
    const provider = req.nextUrl.searchParams.get('provider');
    if (!provider) {
      return NextResponse.json({ error: 'Missing provider query param' }, { status: 400 });
    }
    const admin = getAdminSupabase();
    const { data: source } = await admin
      .from('hl_sources')
      .select('id')
      .eq('user_id', user.id)
      .eq('provider', provider)
      .maybeSingle();

    if (source) {
      await admin.from('hl_source_credentials').delete().eq('source_id', source.id);
      await admin
        .from('hl_sources')
        .update({
          status: 'disconnected',
          last_error: null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', source.id);
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Disconnect failed' },
      { status: 500 }
    );
  }
}
