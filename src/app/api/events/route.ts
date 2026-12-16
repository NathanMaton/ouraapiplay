import { NextRequest, NextResponse } from "next/server";
import { FUNNEL_EVENTS, isSameOriginEvent } from "@/lib/funnel-events";

export async function POST(req: NextRequest) {
  if (
    !isSameOriginEvent(
      req.headers.get("origin"),
      req.url,
      req.headers.get("host"),
    )
  )
    return new NextResponse(null, { status: 403 });
  if (Number(req.headers.get("content-length") || 0) > 256)
    return new NextResponse(null, { status: 413 });
  const raw = await req.text();
  if (raw.length > 256) return new NextResponse(null, { status: 413 });
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  if (!body || !FUNNEL_EVENTS.includes(body.event))
    return new NextResponse(null, { status: 400 });
  // Only allowlisted fields reach Vercel logs, even if a caller sends extra data.
  console.info(
    "labofone_funnel",
    JSON.stringify({
      event: body.event,
      ...(body.interval === "month" || body.interval === "year"
        ? { interval: body.interval }
        : {}),
    }),
  );
  return new NextResponse(null, { status: 204 });
}
