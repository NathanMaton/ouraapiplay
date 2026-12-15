import { NextRequest, NextResponse } from 'next/server';
import { AuthError, getAppBaseUrl, requireUser } from '@/lib/auth';
import { getAdminSupabase } from '@/lib/supabase';
import { buildDailySummaries, computeExperimentImpact } from '@/lib/analytics';
import type {
  Experiment,
  ExperimentLog,
  HealthObservation,
  HealthSource,
  MediaEvent,
} from '@/lib/types';

export async function GET(req: NextRequest) {
  try {
    const { user } = await requireUser(req);
    const admin = getAdminSupabase();

    const [sourcesRes, obsRes, expsRes, logsRes, mediaRes] = await Promise.all([
      admin.from('hl_sources').select('*').eq('user_id', user.id).order('provider'),
      admin
        .from('hl_observations')
        .select('*')
        .eq('user_id', user.id)
        .order('recorded_date', { ascending: false })
        .limit(1500),
      admin
        .from('hl_experiments')
        .select('*')
        .eq('user_id', user.id)
        .order('started_at', { ascending: false }),
      admin
        .from('hl_experiment_logs')
        .select('*')
        .eq('user_id', user.id)
        .order('log_date', { ascending: false })
        .limit(300),
      admin
        .from('hl_media_events')
        .select('*')
        .eq('user_id', user.id)
        .order('captured_at', { ascending: false })
        .limit(30),
    ]);

    const sources = (sourcesRes.data || []) as HealthSource[];
    const observations = (obsRes.data || []) as HealthObservation[];
    const experiments = (expsRes.data || []) as Experiment[];
    const logs = (logsRes.data || []) as ExperimentLog[];
    const mediaEvents = (mediaRes.data || []) as MediaEvent[];

    const dailySummaries = buildDailySummaries(observations, logs);
    const impacts = experiments.map((exp) => computeExperimentImpact(exp, dailySummaries, logs));
    const hasSampleData = observations.some((o) => Boolean(o.metadata?.sample));

    return NextResponse.json({
      user: { id: user.id, email: user.email },
      sources,
      dailySummaries,
      experiments,
      impacts,
      logs,
      mediaEvents,
      hasSampleData,
      oauthConfig: {
        whoopOAuthEnabled: Boolean(process.env.WHOOP_CLIENT_ID && process.env.WHOOP_CLIENT_SECRET),
        ouraOAuthEnabled: Boolean(process.env.OURA_CLIENT_ID && process.env.OURA_CLIENT_SECRET),
        appUrl: getAppBaseUrl(req),
      },
    });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load dashboard' },
      { status: 500 }
    );
  }
}
