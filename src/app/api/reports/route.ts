import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { AuthError, requireUser } from '@/lib/auth';
import { getAdminSupabase } from '@/lib/supabase';
import { buildDailySummaries } from '@/lib/analytics';
import { buildClinicianReportSnapshot } from '@/lib/clinician-report';
import { getExperimentRecords } from '@/lib/experiment-records';

function isMissingTableError(err: { code?: string } | null | undefined): boolean {
  return Boolean(err && (err.code === '42P01' || err.code === 'PGRST205'));
}

export async function GET(req: NextRequest) {
  try {
    const { user } = await requireUser(req);
    const admin = getAdminSupabase();

    const { data, error } = await admin
      .from('hl_shared_reports')
      .select(
        'id, token, title, window_days, include_cpap, include_wearables, include_experiments, include_notes, expires_at, revoked_at, created_at'
      )
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) {
      if (isMissingTableError(error)) {
        return NextResponse.json({ reports: [], migrationRequired: true });
      }
      throw error;
    }

    return NextResponse.json({ reports: data || [], migrationRequired: false });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to list shared reports' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireUser(req);
    const body = (await req.json().catch(() => ({}))) as {
      title?: string;
      windowDays?: number;
      expiresInDays?: number | null;
      includeCpap?: boolean;
      includeWearables?: boolean;
      includeExperiments?: boolean;
      includeNotes?: boolean;
    };

    const windowDays = Math.min(365, Math.max(7, Math.floor(Number(body.windowDays) || 30)));
    const includeCpap = body.includeCpap !== false;
    const includeWearables = body.includeWearables !== false;
    const includeExperiments = body.includeExperiments !== false;
    const includeNotes = body.includeNotes === true;

    if (!includeCpap && !includeWearables && !includeExperiments) {
      return NextResponse.json(
        { error: 'Select at least one section (CPAP, Wearables, or Experiments) to include.' },
        { status: 400 }
      );
    }

    const expiresInDays =
      body.expiresInDays === null
        ? null
        : Math.min(365, Math.max(1, Math.floor(Number(body.expiresInDays) || 30)));
    const expiresAt =
      expiresInDays !== null
        ? new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000).toISOString()
        : null;

    const admin = getAdminSupabase();
    const [obsQuery, logsQuery] = getExperimentRecords(admin, user.id);
    const [obsRes, logsRes, expRes] = await Promise.all([
      obsQuery,
      logsQuery,
      admin
        .from('hl_experiments')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false }),
    ]);
    if (obsRes.error) throw obsRes.error;
    if (logsRes.error) throw logsRes.error;
    if (expRes.error) throw expRes.error;

    const observations = obsRes.data || [];
    const logs = logsRes.data || [];
    const experiments = expRes.data || [];
    const dailySummaries = buildDailySummaries(observations, logs);

    const title = (body.title || `Clinician Report (${windowDays}d)`).trim().slice(0, 120);
    const snapshot = buildClinicianReportSnapshot(dailySummaries, experiments, logs, {
      title,
      windowDays,
      includeCpap,
      includeWearables,
      includeExperiments,
      includeNotes,
    });

    const token = crypto.randomBytes(24).toString('base64url');

    const { data, error } = await admin
      .from('hl_shared_reports')
      .insert({
        user_id: user.id,
        token,
        title: snapshot.title,
        window_days: windowDays,
        include_cpap: includeCpap,
        include_wearables: includeWearables,
        include_experiments: includeExperiments,
        include_notes: includeNotes,
        snapshot,
        expires_at: expiresAt,
      })
      .select(
        'id, token, title, window_days, include_cpap, include_wearables, include_experiments, include_notes, expires_at, revoked_at, created_at'
      )
      .single();

    if (error) {
      if (isMissingTableError(error)) {
        return NextResponse.json(
          { error: 'Shared reports table is not migrated yet (run 002_reports_and_billing.sql).' },
          { status: 503 }
        );
      }
      throw error;
    }

    return NextResponse.json({
      report: data,
      sharePath: `/report/${token}`,
    });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create shared report' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { user } = await requireUser(req);
    const id = req.nextUrl.searchParams.get('id');
    if (!id) {
      return NextResponse.json({ error: 'Missing report id' }, { status: 400 });
    }

    const admin = getAdminSupabase();
    const { error } = await admin
      .from('hl_shared_reports')
      .update({ revoked_at: new Date().toISOString() })
      .eq('id', id)
      .eq('user_id', user.id);

    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to revoke report' },
      { status: 500 }
    );
  }
}
