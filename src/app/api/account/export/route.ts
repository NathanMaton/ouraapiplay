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

const PAGE_SIZE = 1000;

async function fetchAllPages<T>(
  fetchPage: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>
): Promise<T[]> {
  const all: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await fetchPage(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    const batch = (data || []) as T[];
    all.push(...batch);
    if (batch.length < PAGE_SIZE) break;
  }
  return all;
}

export async function GET(req: NextRequest) {
  try {
    const { user } = await requireUser(req);
    const format = (req.nextUrl.searchParams.get('format') || 'json').toLowerCase();
    const scope = (req.nextUrl.searchParams.get('scope') || 'daily').toLowerCase();
    if (format !== 'json' && format !== 'csv') {
      return NextResponse.json({ error: 'Format must be json or csv' }, { status: 400 });
    }

    const admin = getAdminSupabase();
    const [sources, observations, experiments, logs, chatMessages, mediaEvents] = await Promise.all([
      fetchAllPages<HealthSource>((from, to) =>
        admin.from('hl_sources').select('*').eq('user_id', user.id).order('provider').range(from, to)
      ),
      fetchAllPages<HealthObservation>((from, to) =>
        admin
          .from('hl_observations')
          .select('*')
          .eq('user_id', user.id)
          .order('recorded_date', { ascending: true })
          .order('observed_at', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to)
      ),
      fetchAllPages<Experiment>((from, to) =>
        admin
          .from('hl_experiments')
          .select('*')
          .eq('user_id', user.id)
          .order('started_at', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to)
      ),
      fetchAllPages<ExperimentLog>((from, to) =>
        admin
          .from('hl_experiment_logs')
          .select('*')
          .eq('user_id', user.id)
          .order('log_date', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to)
      ),
      fetchAllPages<ChatMessage>((from, to) =>
        admin
          .from('hl_chat_messages')
          .select('*')
          .eq('user_id', user.id)
          .order('created_at', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to)
      ),
      fetchAllPages<MediaEvent>((from, to) =>
        admin
          .from('hl_media_events')
          .select('*')
          .eq('user_id', user.id)
          .order('captured_at', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to)
      ),
    ]);

    const dailySummaries = buildDailySummaries(observations, logs);
    const dateStamp = new Date().toISOString().slice(0, 10);

    const encoder = new TextEncoder();

    if (format === 'csv') {
      const csv =
        scope === 'observations'
          ? buildObservationsCsv(observations)
          : buildDailySummaryCsv(dailySummaries);
      const filename =
        scope === 'observations'
          ? `lab-of-one-observations-${dateStamp}.csv`
          : `lab-of-one-daily-${dateStamp}.csv`;
      const bytes = encoder.encode(csv);
      const stream = new ReadableStream({
        start(controller) {
          const CHUNK = 64 * 1024;
          for (let i = 0; i < bytes.byteLength; i += CHUNK) {
            controller.enqueue(bytes.subarray(i, i + CHUNK));
          }
          controller.close();
        },
      });
      return new NextResponse(stream, {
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

    const stream = new ReadableStream({
      start(controller) {
        const write = (chunk: string) => controller.enqueue(encoder.encode(chunk));
        write('{"exported_at":' + JSON.stringify(bundle.exported_at));
        write(',"version":' + JSON.stringify(bundle.version));
        write(',"user":' + JSON.stringify(bundle.user));
        write(',"sources":' + JSON.stringify(bundle.sources));
        write(',"daily_summaries":' + JSON.stringify(bundle.daily_summaries));
        write(',"observations":[');
        for (let i = 0; i < bundle.observations.length; i++) {
          if (i > 0) write(',');
          write(JSON.stringify(bundle.observations[i]));
        }
        write('],"experiments":' + JSON.stringify(bundle.experiments));
        write(',"experiment_logs":' + JSON.stringify(bundle.experiment_logs));
        write(',"chat_messages":' + JSON.stringify(bundle.chat_messages));
        write(',"media_events":' + JSON.stringify(bundle.media_events));
        write('}\n');
        controller.close();
      },
    });

    return new NextResponse(stream, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="lab-of-one-export-${dateStamp}.json"`,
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
