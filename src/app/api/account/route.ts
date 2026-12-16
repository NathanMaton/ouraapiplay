import { NextRequest, NextResponse } from 'next/server';
import { AuthError, requireUser } from '@/lib/auth';
import { getAdminSupabase } from '@/lib/supabase';
import {
  cancelStripeSubscription,
  isTestModeStripeKey,
  isValidStripeSecretKey,
} from '@/lib/stripe';

const USER_TABLES = [
  'hl_chat_messages',
  'hl_experiment_logs',
  'hl_experiments',
  'hl_media_events',
  'hl_observations',
  'hl_source_credentials',
  'hl_sources',
] as const;

const OPTIONAL_USER_TABLES = ['hl_shared_reports', 'hl_subscriptions'] as const;

const SHARED_TRACKER_TABLES = ['session_notes', 'health_logs', 'weight_logs'] as const;

async function hasSharedTrackerData(
  admin: ReturnType<typeof getAdminSupabase>,
  userId: string
): Promise<boolean> {
  for (const table of SHARED_TRACKER_TABLES) {
    const { data, error } = await admin
      .from(table)
      .select('user_id')
      .eq('user_id', userId)
      .limit(1);
    if (error) {
      // If the table simply doesn't exist in this Supabase project, ignore it;
      // on any other error fail safe so we don't delete a shared auth login.
      if (error.code === '42P01' || error.code === 'PGRST205') continue;
      return true;
    }
    if (data && data.length > 0) {
      return true;
    }
  }
  return false;
}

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

    // Cancel any active Stripe subscription in the matching mode before removing billing rows
    if (isValidStripeSecretKey(process.env.STRIPE_SECRET_KEY)) {
      const testMode = isTestModeStripeKey(process.env.STRIPE_SECRET_KEY);
      const { data: sub, error: subErr } = await admin
        .from('hl_subscriptions')
        .select('stripe_subscription_id, status, test_mode')
        .eq('user_id', user.id)
        .maybeSingle();
      if (
        !subErr &&
        sub?.stripe_subscription_id &&
        Boolean(sub.test_mode) === testMode &&
        !['canceled', 'incomplete_expired'].includes(sub.status || '')
      ) {
        await cancelStripeSubscription({
          secretKey: process.env.STRIPE_SECRET_KEY!,
          subscriptionId: sub.stripe_subscription_id,
        });
      }
    }

    for (const table of USER_TABLES) {
      const { error } = await admin.from(table).delete().eq('user_id', user.id);
      if (error) {
        return NextResponse.json(
          {
            error: `Failed to delete data from ${table}: ${error.message}. Please retry to complete account deletion.`,
          },
          { status: 500 }
        );
      }
    }

    for (const table of OPTIONAL_USER_TABLES) {
      const { error } = await admin.from(table).delete().eq('user_id', user.id);
      if (error && error.code !== '42P01' && error.code !== 'PGRST205') {
        return NextResponse.json(
          {
            error: `Failed to delete data from ${table}: ${error.message}. Please retry to complete account deletion.`,
          },
          { status: 500 }
        );
      }
    }

    const keepSharedLogin = await hasSharedTrackerData(admin, user.id);
    if (keepSharedLogin) {
      return NextResponse.json({
        ok: true,
        deletedUserId: user.id,
        authDeleted: false,
        note: 'All Lab of One data was deleted; your shared Supabase login was preserved because Health Tracker records exist on this account.',
      });
    }

    const { error: deleteUserErr } = await admin.auth.admin.deleteUser(user.id);
    if (deleteUserErr) {
      return NextResponse.json(
        { error: `Lab of One data deleted, but auth account removal failed: ${deleteUserErr.message}` },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true, deletedUserId: user.id, authDeleted: true });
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
