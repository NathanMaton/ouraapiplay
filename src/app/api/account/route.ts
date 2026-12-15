import { NextRequest, NextResponse } from 'next/server';
import { AuthError, requireUser } from '@/lib/auth';
import { getAdminSupabase } from '@/lib/supabase';

const USER_TABLES = [
  'hl_chat_messages',
  'hl_experiment_logs',
  'hl_experiments',
  'hl_media_events',
  'hl_observations',
  'hl_source_credentials',
  'hl_sources',
] as const;

export async function DELETE(req: NextRequest) {
  try {
    const { user } = await requireUser(req);
    const body = (await req.json().catch(() => ({}))) as { confirmEmail?: string };
    const expectedEmail = (user.email || '').trim().toLowerCase();
    const providedEmail = (body.confirmEmail || '').trim().toLowerCase();

    if (!expectedEmail || providedEmail !== expectedEmail) {
      return NextResponse.json(
        { error: 'Please type your account email address to confirm permanent deletion.' },
        { status: 400 }
      );
    }

    const admin = getAdminSupabase();

    for (const table of USER_TABLES) {
      const { error } = await admin.from(table).delete().eq('user_id', user.id);
      if (error) {
        return NextResponse.json(
          { error: `Failed to delete data from ${table}: ${error.message}` },
          { status: 500 }
        );
      }
    }

    const { error: deleteUserErr } = await admin.auth.admin.deleteUser(user.id);
    if (deleteUserErr) {
      return NextResponse.json(
        { error: `Health Lab data deleted, but auth account removal failed: ${deleteUserErr.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true, deletedUserId: user.id });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to delete account' },
      { status: 500 }
    );
  }
}
