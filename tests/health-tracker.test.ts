import test from 'node:test';
import assert from 'node:assert/strict';
import { readHealthTracker } from '../src/lib/health-tracker';
import { summarizeTrackerForCoach } from '../src/lib/health-tracker-summary';

test('Health Tracker uses the scoped session and matches Tracker calendar and undo behavior', async (t) => {
  if (!('WebSocket' in globalThis)) {
    Object.defineProperty(globalThis, 'WebSocket', {
      configurable: true,
      value: class UnexpectedWebSocket {
        constructor() {
          assert.fail('Health Tracker reads must not open a WebSocket');
        }
      },
    });
    t.after(() => { Reflect.deleteProperty(globalThis, 'WebSocket'); });
  }

  const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const originalKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://tracker.example.com';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test-anon-key';
  t.after(() => {
    if (originalUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
    if (originalKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalKey;
  });

  const legacyLift = { week: '2026-W48', day: 'Wed', created_at: '2026-11-25T03:00:00Z', device_id: 'device' };
  const recent = { week: 'health_w202649', day: 'Thu', created_at: '2026-12-03T21:00:00Z', device_id: 'device' };
  const rows: Record<string, object[]> = {
    session_notes: [
      { ...recent, session_type: 'bike', duration_min: 42, distance_miles: 10 },
      { ...legacyLift, session_type: 'lift', duration_min: null, distance_miles: null },
    ],
    health_logs: [
      { ...recent, exercise: 'Warm-up', checked: false },
      { ...recent, exercise: 'Intervals', checked: true },
      { ...recent, created_at: '2026-12-03T20:00:00Z', exercise: 'Warm-up', checked: true },
    ],
    weight_logs: [
      { ...legacyLift, exercise: 'Squat', weight_lbs: 135, reps: 5 },
      { ...legacyLift, device_id: 'other', exercise: 'Bench', weight_lbs: 0, reps: null },
    ],
  };
  let unavailable = false;
  const requests: { table: string; owner: string | null; token: string | null; key: string | null }[] = [];
  t.mock.method(globalThis, 'fetch', async (input: string, init: RequestInit) => {
    const url = new URL(input);
    const table = url.pathname.split('/').at(-1)!;
    const headers = new Headers(init.headers);
    requests.push({ table, owner: url.searchParams.get('user_id'), token: headers.get('authorization'), key: headers.get('apikey') });
    if (unavailable && table === 'weight_logs') return Response.json({ message: 'read failed' }, { status: 403 });
    return Response.json(rows[table]);
  });

  const tracker = await readHealthTracker('user-123', 'test-user-token');
  assert.deepEqual(requests, Object.keys(rows).map((table) => ({
    table, owner: 'eq.user-123', token: 'Bearer test-user-token', key: 'test-anon-key',
  })));
  assert.deepEqual(tracker, [
    { date: '2026-12-03', workout: { type: 'bike', minutes: 42, miles: 10 }, completedExercises: ['Intervals'], weights: [] },
    { date: '2026-11-25', workout: { type: 'lift', minutes: null, miles: null }, completedExercises: [], weights: [{ exercise: 'Squat', pounds: 135, reps: 5 }] },
    { date: '2026-11-24', workout: null, completedExercises: [], weights: [{ exercise: 'Bench', pounds: 0, reps: null }] },
  ]);
  const coach = summarizeTrackerForCoach(tracker, 2);
  assert.match(coach, /exercise loads, not body weight/);
  assert.match(coach, /2026-12-03 .*Biking · 42 min · 10 mi .*Completed exercises: Intervals/);
  assert.match(coach, /2026-11-25 .*Squat: 135 lb × 5 reps/);
  assert.doesNotMatch(coach, /2026-11-24|Warm-up/);

  unavailable = true;
  assert.equal(await readHealthTracker('user-123', 'test-user-token'), null);
  assert.equal(summarizeTrackerForCoach(null, 2), 'Health Tracker data is unavailable.');
});
