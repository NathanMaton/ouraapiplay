import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDailySummaryCsv,
  buildObservationsCsv,
  csvEscape,
  sanitizeSourcesForExport,
} from '../src/lib/export';
import manifest from '../src/app/manifest';
import type { DailySummary, HealthObservation, HealthSource } from '../src/lib/types';

test('csvEscape quotes commas, quotes, newlines and neutralizes spreadsheet formulas', () => {
  assert.equal(csvEscape(null), '');
  assert.equal(csvEscape('plain'), 'plain');
  assert.equal(csvEscape(-12.5), '-12.5');
  assert.equal(csvEscape('-12.5'), '-12.5');
  assert.equal(csvEscape('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(csvEscape('+cmd|foo'), "'+cmd|foo");
  assert.equal(csvEscape('@alert'), "'@alert");
  assert.equal(csvEscape('hello, "world"'), '"hello, ""world"""');
  assert.equal(csvEscape('line1\nline2'), '"line1\nline2"');
});

test('sanitizeSourcesForExport strips credential-like config keys', () => {
  const sources: HealthSource[] = [
    {
      id: 'src-1',
      user_id: 'u-1',
      provider: 'cpap',
      category: 'sleep_therapy',
      display_name: 'ResMed CPAP',
      status: 'connected',
      auth_type: 'import',
      external_user_id: null,
      config: {
        last_import_format: 'resmed_sd',
        myair_email: 'user@example.com',
        secret_token: 'should-be-stripped',
        apiKey: 'strip-me',
      },
      last_synced_at: null,
      last_error: null,
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-01T00:00:00Z',
    },
  ];
  const safe = sanitizeSourcesForExport(sources);
  assert.deepEqual(safe[0].config, {
    last_import_format: 'resmed_sd',
    myair_email: 'user@example.com',
  });
});

test('buildDailySummaryCsv and buildObservationsCsv serialize rows cleanly', () => {
  const days: DailySummary[] = [
    {
      date: '2026-12-15',
      whoop_recovery: 78,
      whoop_hrv: 62.5,
      whoop_rhr: 51,
      whoop_strain: 11.4,
      whoop_sleep_min: 445,
      whoop_sleep_perf: 89,
      oura_readiness: null,
      oura_sleep_score: null,
      oura_activity_score: null,
      oura_hrv: null,
      oura_rhr: null,
      oura_sleep_min: null,
      energy_level: 8,
      focus_level: 8,
      mood_level: 7,
      combined_hrv: 62.5,
      combined_sleep_hrs: 7.4,
      camera_posture: null,
      camera_desk_min: null,
      cpap_ahi: 1.2,
      cpap_usage_hrs: 7.1,
      cpap_leak_95: 8.4,
      cpap_pressure: 10.2,
      cpap_pressure_95: 11.8,
      note: 'Good seal, felt sharp',
    },
  ];
  const dailyCsv = buildDailySummaryCsv(days);
  const lines = dailyCsv.trim().split('\n');
  assert.equal(lines.length, 2);
  assert.ok(lines[0].startsWith('date,whoop_recovery_pct,'));
  assert.ok(lines[1].includes('"Good seal, felt sharp"'));
  assert.ok(lines[1].includes(',1.2,7.1,8.4,10.2,11.8,'));

  const obs: HealthObservation[] = [
    {
      id: 'o-1',
      user_id: 'u-1',
      source_id: null,
      provider: 'cpap',
      domain: 'sleep',
      metric_key: 'ahi_events_per_hr',
      recorded_date: '2026-12-15',
      observed_at: '2026-12-15T12:00:00Z',
      value_num: 1.2,
      value_text: null,
      unit: 'events/hr',
      confidence: 1,
      metadata: {},
      external_id: null,
    },
  ];
  const obsCsv = buildObservationsCsv(obs);
  assert.ok(obsCsv.includes('2026-12-15,2026-12-15T12:00:00Z,cpap,sleep,ahi_events_per_hr,1.2,,events/hr'));
});

test('PWA manifest exposes standalone display and icons', () => {
  const m = manifest();
  assert.equal(m.display, 'standalone');
  assert.equal(m.short_name, 'Health Lab');
  assert.ok(Array.isArray(m.icons) && m.icons.length >= 3);
  assert.ok(m.icons.some((i) => i.src === '/icon-192.png'));
  assert.ok(m.icons.some((i) => i.src === '/icon-512.png'));
});
