import test from "node:test";
import assert from "node:assert/strict";
import { isSameOriginEvent } from "../src/lib/funnel-events";

test("funnel accepts its public host behind a Next listener but rejects foreign origins", () => {
  assert.equal(
    isSameOriginEvent(
      "http://127.0.0.1:4312",
      "http://localhost:4312/api/events",
      "127.0.0.1:4312",
    ),
    true,
  );
  assert.equal(
    isSameOriginEvent(
      "https://labofone.app",
      "https://labofone.app/api/events",
      "labofone.app",
    ),
    true,
  );
  assert.equal(
    isSameOriginEvent(
      "https://foreign.example",
      "https://labofone.app/api/events",
      "labofone.app",
    ),
    false,
  );
  assert.equal(
    isSameOriginEvent(
      "http://labofone.app",
      "https://labofone.app/api/events",
      "labofone.app",
    ),
    false,
  );
  assert.equal(
    isSameOriginEvent(null, "https://labofone.app/api/events", "labofone.app"),
    false,
  );
});
