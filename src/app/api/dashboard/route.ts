import { NextRequest, NextResponse } from 'next/server';
import { AuthError, getAppBaseUrl, requireUser } from '@/lib/auth';
import { getAdminSupabase } from '@/lib/supabase';
import { getExperimentRecords } from '@/lib/experiment-records';
import { readHealthTracker } from '@/lib/health-tracker';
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
    const { user, token } = await requireUser(req);
    const admin = getAdminSupabase();
    const [observationsQuery, logsQuery] = getExperimentRecords(admin, user.id);

    const [sourcesRes, obsRes, expsRes, logsRes, mediaRes, healthTracker] = await Promise.all([
      admin.from('hl_sources').select('*').eq('user_id', user.id).order('provider'),
      observationsQuery,
      admin
        .from('hl_experiments')
        .select('*')
        .eq('user_id', user.id)
        .order('started_at', { ascending: false }),
      logsQuery,
      admin
        .from('hl_media_events')
        .select('*')
        .eq('user_id', user.id)
        .order('captured_at', { ascending: false })
        .limit(30),
      readHealthTracker(user.id, token),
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
      healthTracker,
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
