import { NextRequest, NextResponse } from 'next/server';
import { AuthError, requireUser } from '@/lib/auth';
import { getAdminSupabase } from '@/lib/supabase';
import { buildDailySummaries } from '@/lib/analytics';
import {
  buildDailySummaryCsv,
  buildObservationsCsv,
  sanitizeSourcesForExport,
  type AccountExportBundle,
} from '@/lib/export';
import type {
  ChatMessage,
  Experiment,
  ExperimentLog,
  HealthObservation,
  HealthSource,
  MediaEvent,
} from '@/lib/types';

export async function GET(req: NextRequest) {
  try {
    const { user } = await requireUser(req);
    const format = (req.nextUrl.searchParams.get('format') || 'json').toLowerCase();
    const scope = (req.nextUrl.searchParams.get('scope') || 'daily').toLowerCase();
    if (format !== 'json' && format !== 'csv') {
      return NextResponse.json({ error: 'Format must be json or csv' }, { status: 400 });
    }

    const admin = getAdminSupabase();
    const [sourcesRes, obsRes, expsRes, logsRes, chatRes, mediaRes] = await Promise.all([
      admin.from('hl_sources').select('*').eq('user_id', user.id).order('provider'),
      admin
        .from('hl_observations')
        .select('*')
        .eq('user_id', user.id)
        .order('recorded_date', { ascending: true })
        .order('observed_at', { ascending: true })
        .limit(10000),
      admin
        .from('hl_experiments')
        .select('*')
        .eq('user_id', user.id)
        .order('started_at', { ascending: true }),
      admin
        .from('hl_experiment_logs')
        .select('*')
        .eq('user_id', user.id)
        .order('log_date', { ascending: true })
        .limit(5000),
      admin
        .from('hl_chat_messages')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: true })
        .limit(2000),
      admin
        .from('hl_media_events')
        .select('*')
        .eq('user_id', user.id)
        .order('captured_at', { ascending: true })
        .limit(1000),
    ]);

    const sources = (sourcesRes.data || []) as HealthSource[];
    const observations = (obsRes.data || []) as HealthObservation[];
    const experiments = (expsRes.data || []) as Experiment[];
    const logs = (logsRes.data || []) as ExperimentLog[];
    const chatMessages = (chatRes.data || []) as ChatMessage[];
    const mediaEvents = (mediaRes.data || []) as MediaEvent[];
    const dailySummaries = buildDailySummaries(observations, logs);
    const dateStamp = new Date().toISOString().slice(0, 10);

    if (format === 'csv') {
      const csv =
        scope === 'observations'
          ? buildObservationsCsv(observations)
          : buildDailySummaryCsv(dailySummaries);
      const filename =
        scope === 'observations'
          ? `health-lab-observations-${dateStamp}.csv`
          : `health-lab-daily-${dateStamp}.csv`;
      return new NextResponse(csv, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="${filename}"`,
          'Cache-Control': 'no-store',
        },
      });
    }

    const bundle: AccountExportBundle = {
      exported_at: new Date().toISOString(),
      version: '1.0',
      user: {
        id: user.id,
        email: user.email ?? null,
      },
      sources: sanitizeSourcesForExport(sources),
      daily_summaries: dailySummaries,
      observations,
      experiments,
      experiment_logs: logs,
      chat_messages: chatMessages,
      media_events: mediaEvents,
    };

    return new NextResponse(JSON.stringify(bundle, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="health-lab-export-${dateStamp}.json"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to export account data' },
      { status: 500 }
    );
  }
}
