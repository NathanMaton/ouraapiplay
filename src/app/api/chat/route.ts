import { NextRequest, NextResponse } from 'next/server';
import { AuthError, requireUser } from '@/lib/auth';
import { getAdminSupabase } from '@/lib/supabase';
import { getExperimentRecords } from '@/lib/experiment-records';
import { buildAiContextSummary, buildDailySummaries, computeExperimentImpact, getCoachCalendar } from '@/lib/analytics';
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
      'I do not see any synced Whoop, Oura, CPAP, or energy check-in data yet. ' +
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
  if (stats.avgCpapAhi !== null && stats.avgCpapAhi !== undefined) summaryBits.push(`CPAP AHI: **${stats.avgCpapAhi}/h**`);
  if (stats.avgCpapUsageHrs !== null && stats.avgCpapUsageHrs !== undefined) summaryBits.push(`CPAP use: **${stats.avgCpapUsageHrs} hrs**`);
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
  const cpapNights = recent.filter((d) => d.cpap_ahi !== null || d.cpap_usage_hrs !== null);
  if (/cpap|ahi|apnea|leak|mask|pressure/.test(q) && cpapNights.length > 0) {
    lines.push('\n**CPAP nights (dated by wake-up morning):**');
    for (const d of cpapNights) {
      const bits = [
        d.cpap_usage_hrs !== null ? `${d.cpap_usage_hrs}h use` : null,
        d.cpap_ahi !== null ? `AHI ${d.cpap_ahi}/h` : null,
        d.cpap_leak_95 !== null ? `leak ${d.cpap_leak_95} L/min` : null,
        d.cpap_pressure !== null ? `${d.cpap_pressure} cmH2O` : null,
        d.combined_sleep_hrs !== null ? `wearable sleep ${d.combined_sleep_hrs}h` : null,
      ].filter(Boolean);
      lines.push(`- ${d.date}: ${bits.join(', ')}`);
    }
  } else if (q.includes('low') || q.includes('crash') || q.includes('tired') || q.includes('energy')) {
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
    const body = (await req.json()) as { message?: string; timeZone?: string };
    const message = (body.message || '').trim();
    if (!message) {
      return NextResponse.json({ error: 'Message is required' }, { status: 400 });
    }

    const admin = getAdminSupabase();

    const [observationsQuery, logsQuery] = getExperimentRecords(admin, user.id);
    const [sourcesRes, obsRes, expsRes, logsRes, mediaRes, historyRes] = await Promise.all([
      admin.from('hl_sources').select('*').eq('user_id', user.id),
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
      mediaEvents,
      getCoachCalendar(body.timeZone),
      observations
    );

    // Save user message first
    await admin.from('hl_chat_messages').insert({
      user_id: user.id,
      role: 'user',
      content: message,
      context_snapshot: stats,
    });

    const systemPrompt = `You are the user's Health & Experiment Coach. Use only the health context below for claims about their records.
Rules:
- Use the stated local dates for relative dates and the supplied impact figures for experiment comparisons; do not recalculate them from daily rows or prior replies.
- Outside experiment comparisons: for a high, low or average over the full listed dates, use the supplied ranges; for other periods or metrics, work from the daily rows and name the dates used.
- Daily metrics cannot verify an intraday event. A dated note is a report, not an intraday measurement. Say when a timing, value, or metric is unavailable.
- Distinguish observations and correlations from causes; acknowledge small samples and changes tested together.
- Do not describe sample data as actual readings or assume data implies a live connection. Mention demo provenance when relevant and use the stated connection counts.
- CPAP AHI, leak and pressure are machine estimates: do not diagnose or suggest changing prescribed pressure settings; suggest raising persistent changes with their sleep clinician.
- When asked to design an experiment, propose a 7-14 day protocol with a clear hypothesis and 2-3 target metrics unless the user requests a different design.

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
