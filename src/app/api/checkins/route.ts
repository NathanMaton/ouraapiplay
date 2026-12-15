import { NextRequest, NextResponse } from 'next/server';
import { AuthError, requireUser } from '@/lib/auth';
import { isCalendarDate } from '@/lib/dates';
import { getAdminSupabase } from '@/lib/supabase';

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireUser(req);
    const body = (await req.json()) as {
      log_date?: string;
      experiment_id?: string | null;
      adhered?: boolean | null;
      energy_level?: number | null;
      focus_level?: number | null;
      mood_level?: number | null;
      tags?: string[];
      note?: string;
    };

    const logDate = body.log_date || new Date().toISOString().slice(0, 10);
    if (!isCalendarDate(logDate)) {
      return NextResponse.json({ error: 'Check-in date is invalid' }, { status: 400 });
    }
    const clamp = (v: unknown) => {
      if (v === null || v === undefined || v === '') return null;
      const n = Number(v);
      if (!Number.isFinite(n)) return null;
      return Math.max(1, Math.min(10, Math.round(n)));
    };

    const energy = clamp(body.energy_level);
    const focus = clamp(body.focus_level);
    const mood = clamp(body.mood_level);

    const admin = getAdminSupabase();
    if (body.experiment_id) {
      const { data: experiment, error } = await admin
        .from('hl_experiments')
        .select('started_at, ended_at, status')
        .eq('id', body.experiment_id)
        .eq('user_id', user.id)
        .maybeSingle();
      if (error) throw error;
      if (!experiment || experiment.status !== 'active' || logDate < experiment.started_at ||
          (experiment.ended_at && logDate > experiment.ended_at)) {
        return NextResponse.json(
          { error: 'Select an active experiment that covers the check-in date' },
          { status: 400 }
        );
      }
    }

    const { data: log, error: logErr } = await admin
      .from('hl_experiment_logs')
      .insert({
        user_id: user.id,
        experiment_id: body.experiment_id || null,
        log_date: logDate,
        adhered: body.experiment_id && typeof body.adhered === 'boolean' ? body.adhered : null,
        energy_level: energy,
        focus_level: focus,
        mood_level: mood,
        tags: Array.isArray(body.tags) ? body.tags : [],
        note: (body.note || '').trim(),
      })
      .select('*')
      .single();
    if (logErr) throw logErr;

    const observedAt = `${logDate}T18:00:00.000Z`;
    const obsRows: Array<Record<string, unknown>> = [];
    if (energy !== null) {
      obsRows.push({
        user_id: user.id,
        provider: 'manual',
        domain: 'energy',
        metric_key: 'energy_rating',
        recorded_date: logDate,
        observed_at: observedAt,
        value_num: energy,
        unit: '/10',
        metadata: { note: (body.note || '').trim() },
      });
    }
    if (focus !== null) {
      obsRows.push({
        user_id: user.id,
        provider: 'manual',
        domain: 'energy',
        metric_key: 'focus_rating',
        recorded_date: logDate,
        observed_at: observedAt,
        value_num: focus,
        unit: '/10',
        metadata: {},
      });
    }
    if (mood !== null) {
      obsRows.push({
        user_id: user.id,
        provider: 'manual',
        domain: 'energy',
        metric_key: 'mood_rating',
        recorded_date: logDate,
        observed_at: observedAt,
        value_num: mood,
        unit: '/10',
        metadata: {},
      });
    }
    if (obsRows.length > 0) {
      await admin
        .from('hl_observations')
        .upsert(obsRows, { onConflict: 'user_id,provider,metric_key,observed_at' });
    }

    return NextResponse.json({ ok: true, log }, { status: 201 });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      {
        error:
          err && typeof err === 'object' && 'message' in err && typeof err.message === 'string'
            ? err.message
            : 'Failed to save check-in',
      },
      { status: 400 }
    );
  }
}
