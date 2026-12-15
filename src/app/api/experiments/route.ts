import { NextRequest, NextResponse } from 'next/server';
import { AuthError, requireUser } from '@/lib/auth';
import { getAdminSupabase } from '@/lib/supabase';

export async function GET(req: NextRequest) {
  try {
    const { user } = await requireUser(req);
    const admin = getAdminSupabase();
    const { data, error } = await admin
      .from('hl_experiments')
      .select('*')
      .eq('user_id', user.id)
      .order('started_at', { ascending: false });
    if (error) throw error;
    return NextResponse.json({ experiments: data || [] });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: 'Failed to list experiments' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireUser(req);
    const body = (await req.json()) as {
      title?: string;
      hypothesis?: string;
      protocol?: string;
      target_metrics?: string[];
      started_at?: string;
      notes?: string;
    };
    const title = (body.title || '').trim();
    if (!title) {
      return NextResponse.json({ error: 'Experiment title is required' }, { status: 400 });
    }

    const admin = getAdminSupabase();
    const { data, error } = await admin
      .from('hl_experiments')
      .insert({
        user_id: user.id,
        title,
        hypothesis: (body.hypothesis || '').trim(),
        protocol: (body.protocol || '').trim(),
        target_metrics:
          Array.isArray(body.target_metrics) && body.target_metrics.length > 0
            ? body.target_metrics
            : ['energy_rating', 'recovery_score', 'hrv_ms'],
        status: 'active',
        started_at: body.started_at || new Date().toISOString().slice(0, 10),
        notes: (body.notes || '').trim(),
      })
      .select('*')
      .single();
    if (error) throw error;
    return NextResponse.json({ experiment: data }, { status: 201 });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create experiment' },
      { status: 400 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { user } = await requireUser(req);
    const body = (await req.json()) as {
      id?: string;
      status?: 'active' | 'paused' | 'completed';
      notes?: string;
      ended_at?: string | null;
    };
    if (!body.id) {
      return NextResponse.json({ error: 'Experiment id is required' }, { status: 400 });
    }
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (body.status) {
      patch.status = body.status;
      if (body.status === 'completed' && body.ended_at === undefined) {
        patch.ended_at = new Date().toISOString().slice(0, 10);
      }
      if (body.status === 'active') {
        patch.ended_at = null;
      }
    }
    if (typeof body.notes === 'string') patch.notes = body.notes;
    if (body.ended_at !== undefined) patch.ended_at = body.ended_at;

    const admin = getAdminSupabase();
    const { data, error } = await admin
      .from('hl_experiments')
      .update(patch)
      .eq('id', body.id)
      .eq('user_id', user.id)
      .select('*')
      .single();
    if (error) throw error;
    return NextResponse.json({ experiment: data });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: 'Failed to update experiment' }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { user } = await requireUser(req);
    const id = req.nextUrl.searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 });
    const admin = getAdminSupabase();
    const { error } = await admin
      .from('hl_experiments')
      .delete()
      .eq('id', id)
      .eq('user_id', user.id);
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: 'Failed to delete experiment' }, { status: 400 });
  }
}
