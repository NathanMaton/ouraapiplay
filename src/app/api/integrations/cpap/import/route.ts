import { NextRequest, NextResponse } from 'next/server';
import { AuthError, requireUser } from '@/lib/auth';
import { getAdminSupabase } from '@/lib/supabase';
import { CPAP_FORMAT_LABELS, parseCpapFile } from '@/lib/cpap';
import { errorMessage, saveCpapNights } from '@/lib/cpap-store';

export async function POST(req: NextRequest) {
  try {
    const { user } = await requireUser(req);
    const body = (await req.json()) as { text?: string; base64?: string; fileName?: string };
    if (typeof body.text !== 'string' && !body.base64) {
      return NextResponse.json({ error: 'A CPAP file is required' }, { status: 400 });
    }

    let parsed;
    try {
      parsed = parseCpapFile(
        body.base64 ? { bytes: new Uint8Array(Buffer.from(body.base64, 'base64')) } : { text: body.text }
      );
    } catch (err) {
      return NextResponse.json({ error: errorMessage(err, 'Unrecognized CPAP file') }, { status: 400 });
    }

    const admin = getAdminSupabase();
    const { importedCount } = await saveCpapNights(admin, user.id, parsed, {
      config: { last_import_file: body.fileName ?? null },
    });

    const nights = parsed.nights;
    return NextResponse.json({
      ok: true,
      format: parsed.format,
      formatLabel: CPAP_FORMAT_LABELS[parsed.format],
      importedNights: nights.length,
      importedCount,
      firstNight: nights[0]?.nightOf ?? null,
      lastNight: nights[nights.length - 1]?.nightOf ?? null,
    });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: errorMessage(err, 'CPAP import failed') }, { status: 400 });
  }
}
