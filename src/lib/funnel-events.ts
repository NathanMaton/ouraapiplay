export const FUNNEL_EVENTS = [
  "hero_cta",
  "sample_interaction",
  "signup_started",
  "signup_completed",
  "checkout_started",
] as const;
export type FunnelEvent = (typeof FUNNEL_EVENTS)[number];

export function isSameOriginEvent(
  origin: string | null,
  requestUrl: string,
  host: string | null,
): boolean {
  if (!origin) return false;
  try {
    const source = new URL(origin);
    const target = new URL(requestUrl);
    // Next's internal origin can be localhost behind a listener/proxy. Host
    // preserves the browser-facing authority, including its local port.
    return (
      source.origin === origin &&
      source.protocol === target.protocol &&
      (source.origin === target.origin || source.host === host)
    );
  } catch {
    return false;
  }
}
// Deliberately no user IDs, email addresses, URLs or health data.
export function trackFunnel(event: FunnelEvent, interval?: "month" | "year") {
  void fetch("/api/events", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ event, ...(interval ? { interval } : {}) }),
    keepalive: true,
  }).catch(() => {});
}
