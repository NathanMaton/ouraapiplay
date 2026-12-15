import { NextRequest, NextResponse } from 'next/server';
import { AuthError, requireUser } from '@/lib/auth';
import { getAdminSupabase } from '@/lib/supabase';

interface PassiveIngestBody {
  provider?: string;
  display_name?: string;
  category?: 'passive_camera' | 'environment' | 'wearable';
  event_type?: string;
  summary?: string;
  captured_at?: string;
  labels?: string[];
  metrics?: Record<string, number | string>;
  storage_ref?: string;
  observations?: Array<{
    domain?: string;
    metric_key: string;
    value_num?: number;
    value_text?: string;
    unit?: string;
    observed_at?: string;
    confidence?: number;
  }>;
}

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireUser(req);
    const body = (await req.json()) as PassiveIngestBody;
    const provider = (body.provider || 'camera').trim().toLowerCase();
    const category = body.category || 'passive_camera';
    const capturedAt = body.captured_at || new Date().toISOString();
    const recordedDate = capturedAt.slice(0, 10);

    const admin = getAdminSupabase();

    const { data: source, error: srcErr } = await admin
      .from('hl_sources')
      .upsert(
        {
          user_id: user.id,
          provider,
          category,
          display_name: body.display_name || (provider === 'camera' ? 'Workspace Camera' : provider),
          status: 'connected',
          auth_type: 'webhook',
          last_synced_at: new Date().toISOString(),
          last_error: null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,provider' }
      )
      .select('id')
      .single();

    if (srcErr || !source) throw srcErr || new Error('Failed to register passive source');

    let mediaEventId: string | null = null;
    if (body.event_type && body.summary) {
      const { data: ev, error: evErr } = await admin
        .from('hl_media_events')
        .insert({
          user_id: user.id,
          source_id: source.id,
          captured_at: capturedAt,
          recorded_date: recordedDate,
          event_type: body.event_type,
          summary: body.summary,
          labels: Array.isArray(body.labels) ? body.labels : [],
          metrics: body.metrics || {},
          storage_ref: body.storage_ref || null,
        })
        .select('id')
        .single();
      if (evErr) throw evErr;
      mediaEventId = ev.id;
    }

    const obsRows = (body.observations || []).map((o) => {
      const obsAt = o.observed_at || capturedAt;
      return {
        user_id: user.id,
        source_id: source.id,
        provider,
        domain: o.domain || 'vision_event',
        metric_key: o.metric_key,
        recorded_date: obsAt.slice(0, 10),
        observed_at: obsAt,
        value_num: typeof o.value_num === 'number' ? o.value_num : null,
        value_text: o.value_text ?? null,
        unit: o.unit ?? null,
        confidence: typeof o.confidence === 'number' ? o.confidence : 1.0,
        metadata: { event_type: body.event_type || null },
      };
    });

    if (obsRows.length > 0) {
      const { error: obsErr } = await admin
        .from('hl_observations')
        .upsert(obsRows, { onConflict: 'user_id,provider,metric_key,observed_at' });
      if (obsErr) throw obsErr;
    }

    return NextResponse.json({
      ok: true,
      sourceId: source.id,
      mediaEventId,
      observationsInserted: obsRows.length,
    });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Passive ingest failed' },
      { status: 400 }
    );
  }
}
