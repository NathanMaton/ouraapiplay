export type SignupIntent =
  | { plan: "free" }
  | { plan: "pro"; interval: "month" | "year" };
export const SIGNUP_INTENT_KEY = "labofone.signup-intent";
const MAX_AGE = 7 * 24 * 60 * 60 * 1000;

export function parseSignupIntent(url: URL): SignupIntent | null {
  if (url.searchParams.get("plan") === "free") return { plan: "free" };
  if (url.searchParams.get("plan") !== "pro") return null;
  const interval = url.searchParams.get("interval");
  return interval === "month" || interval === "year"
    ? { plan: "pro", interval }
    : null;
}

export function readSignupIntent(): SignupIntent | null {
  if (typeof window === "undefined") return null;
  const fromUrl = parseSignupIntent(new URL(window.location.href));
  if (fromUrl) return fromUrl;
  try {
    const stored = JSON.parse(
      localStorage.getItem(SIGNUP_INTENT_KEY) || "null",
    );
    if (
      !stored ||
      !Number.isFinite(stored.savedAt) ||
      Date.now() - stored.savedAt > MAX_AGE
    )
      return null;
    return parseSignupIntent(
      new URL(
        `https://labofone.app/?plan=${stored.plan}&interval=${stored.interval}`,
      ),
    );
  } catch {
    return null;
  }
}

export function saveSignupIntent(intent: SignupIntent) {
  try {
    localStorage.setItem(
      SIGNUP_INTENT_KEY,
      JSON.stringify({ ...intent, savedAt: Date.now() }),
    );
  } catch {
    /* URL also carries intent when storage is disabled. */
  }
}

export function authReturnUrl(
  origin: string,
  intent: SignupIntent | null,
): string {
  const url = new URL("/", origin);
  if (intent?.plan === "pro") {
    url.searchParams.set("tab", "sources");
    url.searchParams.set("plan", "pro");
    url.searchParams.set("interval", intent.interval);
  } else if (intent?.plan === "free") url.searchParams.set("plan", "free");
  return url.toString();
}

export function clearSignupIntent() {
  try {
    localStorage.removeItem(SIGNUP_INTENT_KEY);
  } catch {
    /* optional storage */
  }
  const url = new URL(window.location.href);
  url.searchParams.delete("plan");
  url.searchParams.delete("interval");
  url.searchParams.delete("auth");
  window.history.replaceState(null, "", url);
}
