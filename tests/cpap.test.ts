import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cpapNightsToObservations,
  parseCpapCsv,
  parseCpapFile,
  parseMyAirJson,
  parseResmedStrEdf,
  parseUsageHours,
} from '../src/lib/cpap';
import { buildAiContextSummary, buildDailySummaries, getCoachCalendar, hasWearableData } from '../src/lib/analytics';
import type { HealthObservation } from '../src/lib/types';

interface EdfSignalSpec {
  label: string;
  dim: string;
  physMin: number;
  physMax: number;
  values: number[];
}

// Minimal ResMed-style STR.edf: one record per day, one sample per signal, digital = physical * 100 unless noted.
function buildStrEdf(startDate: string, signals: EdfSignalSpec[]): Uint8Array {
  const ns = signals.length;
  const days = signals[0].values.length;
  const pad = (v: string | number, n: number) => String(v).padEnd(n, ' ').slice(0, n);
  const [y, m, d] = startDate.split('-');
  let header = pad('0', 8) + pad('X', 80) + pad('Startdate X', 80) + pad(`${d}.${m}.${y.slice(2)}`, 8) + pad('12.00.00', 8);
  header += pad(256 + ns * 256, 8) + pad('', 44) + pad(days, 8) + pad(86400, 8) + pad(ns, 4);
  header += signals.map((s) => pad(s.label, 16)).join('');
  header += signals.map(() => pad('', 80)).join('');
  header += signals.map((s) => pad(s.dim, 8)).join('');
  header += signals.map((s) => pad(s.physMin, 8)).join('');
  header += signals.map((s) => pad(s.physMax, 8)).join('');
  header += signals.map(() => pad(0, 8)).join('');
  header += signals.map(() => pad(32767, 8)).join('');
  header += signals.map(() => pad('', 80)).join('');
  header += signals.map(() => pad(1, 8)).join('');
  header += signals.map(() => pad('', 32)).join('');
  const bytes = new Uint8Array(header.length + days * ns * 2);
  for (let i = 0; i < header.length; i++) bytes[i] = header.charCodeAt(i);
  const view = new DataView(bytes.buffer);
  let pos = header.length;
  for (let day = 0; day < days; day++) {
    for (const s of signals) {
      const v = s.values[day];
      const digital = v < 0 ? -1 : Math.round(((v - s.physMin) / (s.physMax - s.physMin)) * 32767);
      view.setInt16(pos, digital, true);
      pos += 2;
    }
  }
  return bytes;
}

test('parseUsageHours reads OSCAR, myAir and decimal durations', () => {
  assert.equal(parseUsageHours('07:30:00'), 7.5);
  assert.equal(parseUsageHours('6h 45m'), 6.75);
  assert.equal(parseUsageHours('7.2'), 7.2);
  assert.equal(parseUsageHours('432', true), 7.2);
});

test('parseCpapCsv reads an OSCAR Summary export and skips nights without usage', () => {
  const csv = [
    'Date,Session Count,Start,End,Total Time,AHI,CA Count,A Count,OA Count,H Count,Median Pressure,95% Pressure,Max Pressure,Median Leak,95% Leak',
    '2026-12-10,1,2026-12-10T23:05:00,2026-12-11T06:41:00,07:36:00,2.14,1,0,4,11,9.42,11.80,12.6,4.2,14.6',
    '2026-12-11,0,,,00:00:00,0,0,0,0,0,0,0,0,0,0',
    '2026-12-12,2,2026-12-12T22:50:00,2026-12-13T06:10:00,07:05:00,3.40,2,0,6,15,9.80,12.20,13.0,5.1,22.4',
  ].join('\n');
  const result = parseCpapCsv(csv);
  assert.equal(result.format, 'oscar');
  assert.equal(result.nights.length, 2);
  assert.deepEqual(result.nights[0], {
    nightOf: '2026-12-10', usageHours: 7.6, ahi: 2.14, leak95: 14.6, leakMedian: 4.2,
    pressureMedian: 9.42, pressure95: 11.8, myairScore: null,
  });
});

test('parseCpapCsv rejects OSCAR Details exports with a helpful message', () => {
  assert.throws(() => parseCpapCsv('DateTime,Session,Event,Data/Duration\n2026-12-10T23:10:00,1,Hypopnea,12'), /Summary/);
});

test('parseCpapCsv reads a myAir nightly CSV', () => {
  const csv = 'Date,Usage hours,Mask seal,Events per hour,Mask on/off,myAir score,Leak (L/min)\n12/13/2026,7h 12m,20,1.8,1,96,9.6';
  const result = parseCpapCsv(csv);
  assert.equal(result.format, 'myair');
  assert.equal(result.nights[0].nightOf, '2026-12-13');
  assert.equal(result.nights[0].usageHours, 7.2);
  assert.equal(result.nights[0].ahi, 1.8);
  assert.equal(result.nights[0].leak95, 9.6);
  assert.equal(result.nights[0].leakMedian, null);
  assert.equal(result.nights[0].myairScore, 96);
});

test('parseCpapCsv handles semicolon files with decimal commas and day-first dates', () => {
  const csv = 'Date;Usage hours;Events per hour;Leak (L/min)\n13/12/2026;7,2;1,8;9,6\n02/12/2026;6,5;2,4;12,0';
  const result = parseCpapCsv(csv);
  assert.deepEqual(
    result.nights.map((n) => [n.nightOf, n.usageHours, n.ahi, n.leak95]),
    [['2026-12-02', 6.5, 2.4, 12], ['2026-12-13', 7.2, 1.8, 9.6]]
  );
});

test('parseCpapCsv keeps thousands separators in usage minutes', () => {
  const result = parseCpapCsv('Date,Usage (min),AHI\n2026-12-10,"1,020",2.0');
  assert.equal(result.nights[0].usageHours, 17);
  assert.equal(parseCpapCsv('Date;Usage (min);AHI\n2026-12-10;1,020.0;2.1').nights[0].usageHours, 17);
});

test('parseCpapCsv reads three-place decimal commas in semicolon files', () => {
  const result = parseCpapCsv('Date;Usage (min);AHI\n2026-12-10;"1 020";2,125');
  assert.equal(result.nights[0].ahi, 2.125);
  assert.equal(result.nights[0].usageHours, 17);
});

test('parseCpapCsv skips rows with impossible dates', () => {
  const result = parseCpapCsv('Date,Total Time,AHI\n2026-13-01,07:00:00,2.0\n2026-12-10,07:00:00,2.0');
  assert.deepEqual(result.nights.map((n) => n.nightOf), ['2026-12-10']);
});

test('parseResmedStrEdf rejects headers with invalid samples per record', () => {
  const edf = buildStrEdf('2026-12-10', [{ label: 'Mask Dur', dim: 'min', physMin: 0, physMax: 1440, values: [452] }]);
  const bad = edf.slice();
  const pos = 256 + 216; // samples-per-record field of the only signal
  for (let i = 0; i < 8; i++) bad[pos + i] = ' '.charCodeAt(0);
  bad[pos] = '0'.charCodeAt(0);
  assert.throws(() => parseResmedStrEdf(bad), /malformed/);
});

test('parseMyAirJson reads myAir sleepRecords (totalUsage minutes, leakPercentile L/min)', () => {
  const json = JSON.stringify({
    data: {
      getPatientWrapper: {
        sleepRecords: {
          items: [
            { startDate: '2026-12-12', totalUsage: 441, sleepScore: 92, ahi: 2.4, leakPercentile: 12.1, maskPairCount: 1 },
            { startDate: '2026-12-13', totalUsage: 0, sleepScore: 0, ahi: 0, leakPercentile: 0, maskPairCount: 0 },
          ],
        },
      },
    },
  });
  const result = parseMyAirJson(json);
  assert.equal(result.format, 'myair');
  assert.equal(result.nights.length, 1);
  assert.equal(result.nights[0].usageHours, 7.35);
  assert.equal(result.nights[0].leak95, 12.1);
  assert.equal(result.nights[0].pressureMedian, null);
});

test('parseResmedStrEdf reads daily STR.edf records and converts leak from L/s to L/min', () => {
  const edf = buildStrEdf('2026-12-10', [
    { label: 'Mask Dur', dim: 'min', physMin: 0, physMax: 1440, values: [452, 0, 418] },
    { label: 'AHI', dim: '', physMin: 0, physMax: 100, values: [2.1, -1, 3.6] },
    { label: 'Leak.50', dim: 'L/s', physMin: 0, physMax: 2, values: [0.07, -1, 0.1] },
    { label: 'Leak.95', dim: 'L/s', physMin: 0, physMax: 2, values: [0.24, -1, 0.41] },
    { label: 'MaskPress.50', dim: 'cmH2O', physMin: 0, physMax: 30, values: [9.4, -1, 10.2] },
    { label: 'MaskPress.95', dim: 'cmH2O', physMin: 0, physMax: 30, values: [11.6, -1, 12.4] },
  ]);
  const result = parseCpapFile({ bytes: edf });
  assert.equal(result.format, 'resmed_sd');
  assert.equal(result.nights.length, 2);
  const [first, second] = result.nights;
  assert.equal(first.nightOf, '2026-12-10');
  assert.equal(second.nightOf, '2026-12-12');
  assert.ok(Math.abs((first.usageHours ?? 0) - 452 / 60) < 0.01);
  assert.ok(Math.abs((first.ahi ?? 0) - 2.1) < 0.01);
  assert.ok(Math.abs((first.leak95 ?? 0) - 14.4) < 0.01);
  assert.ok(Math.abs((first.pressureMedian ?? 0) - 9.4) < 0.01);
  assert.throws(() => parseResmedStrEdf(new Uint8Array(10)), /Not an EDF/);
});

test('CPAP nights land on the wake-up date alongside Whoop/Oura sleep and reach the coach', () => {
  const result = parseCpapCsv('Date,Total Time,AHI,Median Pressure,95% Leak\n2026-12-14,07:12:00,1.9,9.1,11.2');
  const rows = cpapNightsToObservations(result, 'u', 'src');
  assert.equal(rows.length, 4);
  assert.ok(rows.every((r) => r.recorded_date === '2026-12-15' && r.provider === 'cpap'));
  assert.equal((rows[0].metadata as Record<string, unknown>).night_of, '2026-12-14');

  const obs: HealthObservation[] = [
    ...rows.map((r, i) => ({ ...r, id: `c${i}`, external_id: null, created_at: '' }) as unknown as HealthObservation),
    {
      id: 'o1', user_id: 'u', source_id: null, provider: 'oura', domain: 'sleep', metric_key: 'sleep_duration_min',
      recorded_date: '2026-12-15', observed_at: '2026-12-15T08:00:00Z', value_num: 420, value_text: null,
      unit: 'min', confidence: null, metadata: {}, external_id: null,
    } as HealthObservation,
  ];
  const days = buildDailySummaries(obs, []);
  assert.equal(days.length, 1);
  assert.equal(days[0].cpap_usage_hrs, 7.2);
  assert.equal(days[0].cpap_ahi, 1.9);
  assert.equal(days[0].cpap_leak_95, 11.2);
  assert.equal(days[0].cpap_pressure, 9.1);
  assert.equal(days[0].combined_sleep_hrs, 7);
  assert.equal(hasWearableData([{ ...days[0], oura_sleep_min: null, combined_sleep_hrs: null }]), true);

  const { text, stats } = buildAiContextSummary(days, [], [], [], [], getCoachCalendar('UTC'), obs);
  assert.match(text, /CPAPUse=7.2h \| CPAP_AHI=1.9\/h \| CPAPLeak95=11.2L\/min \| CPAPPressure=9.1cmH2O/);
  assert.match(text, /CPAP AHI: high 1.9 events\/h on 2026-12-15/);
  assert.match(text, /dated by the wake-up morning/);
  assert.equal(stats.avgCpapAhi, 1.9);
});
