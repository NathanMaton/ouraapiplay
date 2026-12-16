import test from "node:test";
import assert from "node:assert/strict";
import {
  authReturnUrl,
  parseSignupIntent,
  readSignupIntent,
  saveSignupIntent,
  SIGNUP_INTENT_KEY,
} from "../src/lib/signup-intent";
import { SAMPLE_MORNINGS, SAMPLE_REPORT_NIGHTS } from "../src/lib/sample-data";

test("monthly and annual Pro choices survive the auth return URL, including a different device", () => {
  for (const interval of ["month", "year"] as const) {
    const intent = { plan: "pro", interval } as const;
    const callback = new URL(authReturnUrl("https://labofone.app", intent));
    assert.deepEqual(parseSignupIntent(callback), intent);
    assert.equal(callback.searchParams.get("tab"), "sources");
  }
});

test("Free has no checkout intent and malformed plans cannot select a paid interval", () => {
  const url = new URL(authReturnUrl("https://labofone.app", { plan: "free" }));
  assert.deepEqual(parseSignupIntent(url), { plan: "free" });
  assert.equal(url.searchParams.has("tab"), false);
  for (const query of [
    "plan=pro&interval=weekly",
    "plan=pro",
    "interval=month",
    "plan=enterprise",
  ]) {
    assert.equal(
      parseSignupIntent(new URL(`https://labofone.app/?${query}`)),
      null,
    );
  }
});

test("intent survives OAuth reload, explicit Free overrides old Pro, and old intent expires", () => {
  const storage = new Map<string, string>();
  const fakeStorage = {
    getItem: (k: string) => storage.get(k) || null,
    setItem: (k: string, v: string) => storage.set(k, v),
  };
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const previousStorage = Object.getOwnPropertyDescriptor(
    globalThis,
    "localStorage",
  );
  const fakeWindow = { location: { href: "https://labofone.app/" } };
  Object.defineProperty(globalThis, "window", {
    value: fakeWindow,
    configurable: true,
  });
  Object.defineProperty(globalThis, "localStorage", {
    value: fakeStorage,
    configurable: true,
  });
  try {
    saveSignupIntent({ plan: "pro", interval: "month" });
    assert.deepEqual(readSignupIntent(), { plan: "pro", interval: "month" });
    fakeWindow.location.href = "https://labofone.app/?plan=free";
    assert.deepEqual(readSignupIntent(), { plan: "free" });
    fakeWindow.location.href = "https://labofone.app/";
    storage.set(
      SIGNUP_INTENT_KEY,
      JSON.stringify({
        plan: "pro",
        interval: "year",
        savedAt: Date.now() - 8 * 86400000,
      }),
    );
    assert.equal(readSignupIntent(), null);
    storage.set(SIGNUP_INTENT_KEY, "invalid json");
    assert.equal(readSignupIntent(), null);
  } finally {
    if (previousWindow)
      Object.defineProperty(globalThis, "window", previousWindow);
    else Reflect.deleteProperty(globalThis, "window");
    if (previousStorage)
      Object.defineProperty(globalThis, "localStorage", previousStorage);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});

test("public sample has 30 distinct wake dates and missing recovery is not silently filled", () => {
  assert.equal(SAMPLE_REPORT_NIGHTS.length, 30);
  assert.equal(new Set(SAMPLE_REPORT_NIGHTS.map((n) => n.date)).size, 30);
  assert.equal(
    SAMPLE_REPORT_NIGHTS.filter((n) => n.recovery === null).length,
    1,
  );
  assert.equal(
    SAMPLE_REPORT_NIGHTS.at(-1)?.recovery,
    SAMPLE_MORNINGS.at(-1)?.recovery,
  );
  assert.equal(
    SAMPLE_REPORT_NIGHTS.at(-2)?.usage,
    SAMPLE_MORNINGS.at(-2)?.usage,
  );
});
