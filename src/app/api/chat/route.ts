import { NextRequest, NextResponse } from 'next/server';
import { AuthError, requireUser } from '@/lib/auth';
import { getAdminSupabase } from '@/lib/supabase';
import { buildAiContextSummary, buildDailySummaries, computeExperimentImpact } from '@/lib/analytics';
import type {
  DailySummary,
  Experiment,
  ExperimentLog,
  HealthObservation,
  HealthSource,
  MediaEvent,
} from '@/lib/types';

function buildLocalFallbackReply(
  question: string,
  dailySummaries: DailySummary[],
  experiments: Experiment[],
  logs: ExperimentLog[],
  stats: Record<string, unknown>
): string {
  const recent = dailySummaries.slice(-7);
  if (recent.length === 0) {
    return (
      'I do not see any synced Whoop, Oura, or energy check-in data yet. ' +
      'Connect your Oura or Whoop in the Sources tab (or click "Load 14-day sample data") ' +
      'and log a quick energy check-in so I can analyze your recovery, HRV, and experiment results.'
    );
  }

  const lines: string[] = [];
  lines.push(`Here is what your last ${recent.length} days of health data show:`);
  const summaryBits: string[] = [];
  if (stats.avgEnergy !== null) summaryBits.push(`Avg Energy: **${stats.avgEnergy}/10**`);
  if (stats.avgWhoopRecovery !== null) summaryBits.push(`Whoop Recovery: **${stats.avgWhoopRecovery}%**`);
  if (stats.avgOuraReadiness !== null) summaryBits.push(`Oura Readiness: **${stats.avgOuraReadiness}/100**`);
  if (stats.avgHrv !== null) summaryBits.push(`HRV: **${stats.avgHrv} ms**`);
  if (stats.avgSleepHrs !== null) summaryBits.push(`Sleep: **${stats.avgSleepHrs} hrs**`);
  if (summaryBits.length > 0) {
    lines.push(summaryBits.join(' · '));
  }

  const activeExps = experiments.filter((e) => e.status === 'active');
  if (activeExps.length > 0) {
    lines.push('\n**Active experiment readouts:**');
    for (const exp of activeExps) {
      const impact = computeExperimentImpact(exp, dailySummaries, logs);
      const deltas = impact.metrics
        .filter((m) => m.duringAvg !== null)
        .map((m) => {
          const d =
            m.delta !== null ? ` (${m.delta >= 0 ? '+' : ''}${m.delta}${m.unit} vs baseline)` : '';
          return `${m.label}: ${m.duringAvg}${m.unit}${d}`;
        })
        .join(', ');
      lines.push(`- **${exp.title}**: ${deltas || 'Collecting more baseline/adherence days.'}`);
    }
  }

  const q = question.toLowerCase();
  if (q.includes('low') || q.includes('crash') || q.includes('tired') || q.includes('energy')) {
    const lowest = [...recent]
      .filter((d) => d.energy_level !== null)
      .sort((a, b) => (a.energy_level ?? 99) - (b.energy_level ?? 99))[0];
    if (lowest) {
      lines.push(
        `\nYour lowest energy day recently was **${lowest.date}** (Energy ${lowest.energy_level}/10` +
          `${lowest.whoop_recovery !== null ? `, Whoop Recovery ${lowest.whoop_recovery}%` : ''}` +
          `${lowest.combined_sleep_hrs !== null ? `, Sleep ${lowest.combined_sleep_hrs}h` : ''}` +
          `${lowest.note ? ` — "${lowest.note}"` : ''}).`
      );
    }
  } else if (q.includes('suggest') || q.includes('next')) {
    lines.push(
      '\n**Suggested next experiment:** Track a 7-day protocol with one clear lever (e.g., 10-minute afternoon walk after lunch or 30-minute earlier lights-out) and target `energy_rating`, `hrv_ms`, and `recovery_score`.'
    );
  }

  return lines.join('\n');
}

export async function GET(req: NextRequest) {
  try {
    const { user } = await requireUser(req);
    const admin = getAdminSupabase();
    const { data, error } = await admin
      .from('hl_chat_messages')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: true })
      .limit(60);
    if (error) throw error;
    return NextResponse.json({ messages: data || [] });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: 'Failed to load chat history' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { user } = await requireUser(req);
    const admin = getAdminSupabase();
    await admin.from('hl_chat_messages').delete().eq('user_id', user.id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: 'Failed to clear chat' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireUser(req);
    const body = (await req.json()) as { message?: string };
    const message = (body.message || '').trim();
    if (!message) {
      return NextResponse.json({ error: 'Message is required' }, { status: 400 });
    }

    const admin = getAdminSupabase();

    const [sourcesRes, obsRes, expsRes, logsRes, mediaRes, historyRes] = await Promise.all([
      admin.from('hl_sources').select('*').eq('user_id', user.id),
      admin
        .from('hl_observations')
        .select('*')
        .eq('user_id', user.id)
        .order('recorded_date', { ascending: false })
        .limit(800),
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
        .limit(120),
      admin
        .from('hl_media_events')
        .select('*')
        .eq('user_id', user.id)
        .order('captured_at', { ascending: false })
        .limit(10),
      admin
        .from('hl_chat_messages')
        .select('role, content')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(12),
    ]);

    const sources = (sourcesRes.data || []) as HealthSource[];
    const observations = (obsRes.data || []) as HealthObservation[];
    const experiments = (expsRes.data || []) as Experiment[];
    const logs = (logsRes.data || []) as ExperimentLog[];
    const mediaEvents = (mediaRes.data || []) as MediaEvent[];
    const history = ((historyRes.data || []) as Array<{ role: string; content: string }>).reverse();

    const dailySummaries = buildDailySummaries(observations, logs);
    const { text: contextText, stats } = buildAiContextSummary(
      dailySummaries,
      experiments,
      logs,
      sources,
      mediaEvents
    );

    // Save user message first
    await admin.from('hl_chat_messages').insert({
      user_id: user.id,
      role: 'user',
      content: message,
      context_snapshot: stats,
    });

    const systemPrompt = `You are Nathan's personal Health & Experiment Coach inside his Health Lab app.
You have direct access to his synced Whoop, Oura, daily energy/focus check-ins, N=1 experiments, and passive workspace events below.
Rules:
- Be concise, grounded in his actual numbers and dates, and honest about small sample sizes (N=1).
- Spot correlations between sleep, HRV, Whoop recovery/strain, Oura readiness, subjective energy, and experiment adherence.
- When he asks about running an experiment, propose a concrete 7-14 day protocol with a clear hypothesis and 2-3 target metrics.
- Never fabricate numbers that are not in the data below. If a source is not connected yet, mention it briefly.

${contextText}`;

    const gatewayToken = process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN || '';
    const model = process.env.AI_MODEL || 'openai/gpt-4o-mini';

    let reply = '';
    let usedFallback = false;

    if (gatewayToken) {
      try {
        const aiRes = await fetch('https://ai-gateway.vercel.sh/v1/chat/completions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${gatewayToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model,
            messages: [
              { role: 'system', content: systemPrompt },
              ...history.map((m) => ({ role: m.role, content: m.content })),
              { role: 'user', content: message },
            ],
            max_tokens: 900,
            temperature: 0.4,
          }),
        });

        if (aiRes.ok) {
          const json = (await aiRes.json()) as {
            choices?: Array<{ message?: { content?: string } }>;
          };
          const content = json.choices?.[0]?.message?.content?.trim();
          if (content) {
            reply = content;
          }
        }
      } catch {
        // Fall through to deterministic local data-grounded analyzer
      }
    }

    if (!reply) {
      usedFallback = true;
      reply = buildLocalFallbackReply(message, dailySummaries, experiments, logs, stats);
    }

    const { data: assistantMsg } = await admin
      .from('hl_chat_messages')
      .insert({
        user_id: user.id,
        role: 'assistant',
        content: reply,
        context_snapshot: { ...stats, usedFallback, model: usedFallback ? 'local-analyzer' : model },
      })
      .select('*')
      .single();

    return NextResponse.json({
      reply,
      message: assistantMsg,
      stats,
      usedFallback,
    });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Chat failed' },
      { status: 500 }
    );
  }
}
