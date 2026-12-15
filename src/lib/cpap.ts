// CPAP nightly therapy import (ResMed AirSense / AirCurve).
// Three file paths, none needing a vendor API:
//   - ResMed SD card: STR.edf (the machine's daily summary file)
//   - OSCAR: File > Export CSV > Summary
//   - myAir: nightly sleep records JSON (as myAir's web dashboard loads them), or a CSV of the nightly values
// Nights are dated by the wake-up morning so they line up with Whoop and Oura sleep.

export type CpapImportFormat = 'resmed_sd' | 'oscar' | 'myair';

export interface CpapNight {
  nightOf: string;
  usageHours: number | null;
  ahi: number | null;
  leak95: number | null;
  leakMedian: number | null;
  pressureMedian: number | null;
  pressure95: number | null;
  myairScore: number | null;
}

export interface CpapImportResult {
  format: CpapImportFormat;
  nights: CpapNight[];
}

export const CPAP_METRICS = {
  ahi: { metric_key: 'ahi_events_per_hr', unit: 'events/h' },
  usage: { metric_key: 'usage_hours', unit: 'h' },
  leak95: { metric_key: 'leak_95_l_min', unit: 'L/min' },
  leakMedian: { metric_key: 'leak_median_l_min', unit: 'L/min' },
  pressureMedian: { metric_key: 'pressure_median_cmh2o', unit: 'cmH2O' },
  pressure95: { metric_key: 'pressure_95_cmh2o', unit: 'cmH2O' },
  myairScore: { metric_key: 'myair_score', unit: '/100' },
} as const;

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function round(value: number, places = 2): number {
  const f = 10 ** places;
  return Math.round(value * f) / f;
}

function finite(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  let text = String(value).trim();
  if (typeof value !== 'number') text = /^-?\d+,\d{1,2}$/.test(text) ? text.replace(',', '.') : text.replace(/,/g, '');
  const n = typeof value === 'number' ? value : Number(text);
  return Number.isFinite(n) ? n : null;
}

export function parseCalendarDate(raw: string, dayFirst = false): string | null {
  const iso = parseCalendarDateParts(raw, dayFirst);
  if (!iso) return null;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : null;
}

function parseCalendarDateParts(raw: string, dayFirst: boolean): string | null {
  const s = raw.trim().replace(/^"|"$/g, '');
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})\b/);
  if (m) {
    const year = m[3].length === 2 ? `20${m[3]}` : m[3];
    const [month, day] = dayFirst ? [m[2], m[1]] : [m[1], m[2]];
    return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  }
  return null;
}

// Accepts "7:12:30", "7:12", "7h 12m", "7.2", "432 min".
export function parseUsageHours(raw: string, assumeMinutes = false): number | null {
  const s = raw.trim().toLowerCase();
  if (!s) return null;
  let m = s.match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?$/);
  if (m) return Number(m[1]) + Number(m[2]) / 60 + Number(m[3] || 0) / 3600;
  m = s.match(/^(?:(\d+(?:\.\d+)?)\s*h(?:rs?|ours?)?)?\s*(?:(\d+)\s*m(?:in(?:utes?)?)?)?$/);
  if (m && (m[1] || m[2])) return Number(m[1] || 0) + Number(m[2] || 0) / 60;
  m = s.match(/^(\d+(?:\.\d+)?)\s*min/);
  if (m) return Number(m[1]) / 60;
  const n = finite(s);
  if (n === null) return null;
  return assumeMinutes ? n / 60 : n;
}

function detectDelimiter(headerLine: string): string {
  if (headerLine.includes('\t')) return '\t';
  if (headerLine.includes(';')) return ';';
  return ',';
}

function splitCsvLine(line: string, delimiter = ','): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === delimiter) {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out.map((c) => c.trim());
}

function hasUsage(n: CpapNight): boolean {
  return n.usageHours !== null && n.usageHours > 0;
}

function dedupeNights(nights: CpapNight[]): CpapNight[] {
  const byNight = new Map<string, CpapNight>();
  for (const n of nights) {
    if (!hasUsage(n)) continue;
    byNight.set(n.nightOf, n);
  }
  return Array.from(byNight.values()).sort((a, b) => a.nightOf.localeCompare(b.nightOf));
}

// OSCAR "Summary" CSV or a myAir nightly CSV.
export function parseCpapCsv(csvText: string): CpapImportResult {
  const lines = csvText.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) throw new Error('Unrecognized CPAP file. Upload a myAir JSON or CSV, the SD card STR.edf, or an OSCAR Summary CSV.');
  const delimiter = detectDelimiter(lines[0]);
  const header = splitCsvLine(lines[0], delimiter).map((h) => h.toLowerCase());
  const find = (pred: (h: string) => boolean) => header.findIndex(pred);

  if (header.includes('datetime') || (header.includes('session') && !header.includes('session count'))) {
    throw new Error('This looks like an OSCAR Details or Sessions export. In OSCAR choose File > Export CSV > Summary.');
  }

  const isOscar = header.includes('session count') || header.includes('total time');
  const dateIdx = find((h) => h === 'date' || h === 'night' || h === 'night of' || h.startsWith('date') || h === 'day' || h === 'start date' || h === 'startdate');
  const usageIdx = find((h) => h === 'total time' || h.startsWith('usage') || h.includes('usage hours') || h === 'hours used' || h.startsWith('duration') || h.includes('total usage'));
  const ahiIdx = find((h) => h === 'ahi' || h.startsWith('ahi ') || h.includes('events per hour') || h.includes('events/h'));
  const leak95Idx = find((h) => h.includes('leak') && h.includes('95') && !h.includes('count'));
  const leakMedIdx = find((h) => h.includes('leak') && !h.includes('95') && !h.includes('max') && !h.includes('99') && !h.includes('count') && !h.includes('score'));
  const pressureCol = (h: string) =>
    h.includes('pressure') && !h.includes('set') && !h.includes('ipap') && !h.includes('epap') && !h.includes('pulse');
  const pressMedIdx = find((h) => pressureCol(h) && (h.startsWith('median') || h.startsWith('avg') || h.startsWith('average') || h.startsWith('w-avg') || h === 'pressure' || h.startsWith('pressure (')));
  const press95Idx = find((h) => pressureCol(h) && h.startsWith('95'));
  const scoreIdx = find((h) => h.includes('myair score') || h === 'score' || h === 'sleep score');

  if (dateIdx < 0 || (ahiIdx < 0 && usageIdx < 0)) {
    throw new Error('No recognizable CPAP columns. Expected a Date column plus AHI and usage (OSCAR Summary export or a myAir nightly CSV).');
  }

  // myAir reports one leak figure, a 95th percentile; only OSCAR splits median and 95th.
  const leakIsP95 =
    !isOscar && leak95Idx < 0 && leakMedIdx >= 0 && !/median|med\b|50|avg|average/.test(header[leakMedIdx]);
  const usageInMinutes = usageIdx >= 0 && /min/.test(header[usageIdx]);
  const slashDates = lines.slice(1).map((l) => (splitCsvLine(l, delimiter)[dateIdx] || '').match(/^"?(\d{1,2})\/(\d{1,2})\//));
  const dayFirst =
    slashDates.some((m) => m && Number(m[1]) > 12) && !slashDates.some((m) => m && Number(m[2]) > 12);
  const nights: CpapNight[] = [];
  for (const line of lines.slice(1)) {
    const cells = splitCsvLine(line, delimiter);
    const nightOf = parseCalendarDate(cells[dateIdx] || '', dayFirst);
    if (!nightOf) continue;
    // Semicolon or tab files come from decimal-comma locales: a lone comma is a decimal point, unless a dot is the decimal.
    const cell = (i: number) => {
      const v = i >= 0 ? cells[i] ?? '' : '';
      if (delimiter === ',') return v;
      const compact = v.replace(/\s/g, '');
      return compact.includes('.') ? compact.replace(/,/g, '') : compact.replace(',', '.');
    };
    nights.push({
      nightOf,
      usageHours: usageIdx >= 0 ? parseUsageHours(cell(usageIdx), usageInMinutes) : null,
      ahi: finite(cell(ahiIdx)),
      leak95: finite(cell(leakIsP95 ? leakMedIdx : leak95Idx)),
      leakMedian: leakIsP95 ? null : finite(cell(leakMedIdx)),
      pressureMedian: finite(cell(pressMedIdx)),
      pressure95: finite(cell(press95Idx)),
      myairScore: finite(cell(scoreIdx)),
    });
  }
  const result = dedupeNights(nights);
  if (result.length === 0) throw new Error('No CPAP nights with usage found in the CSV.');
  return { format: isOscar ? 'oscar' : 'myair', nights: result };
}

type JsonRecord = Record<string, unknown>;

function findRecordArray(value: unknown, depth = 0): JsonRecord[] | null {
  if (depth > 6 || value === null || typeof value !== 'object') return null;
  if (Array.isArray(value)) {
    const objs = value.filter((v): v is JsonRecord => !!v && typeof v === 'object' && !Array.isArray(v));
    if (objs.some((o) => ('startDate' in o || 'date' in o) && ('ahi' in o || 'totalUsage' in o || 'totalUsageHours' in o))) {
      return objs;
    }
    for (const v of value) {
      const found = findRecordArray(v, depth + 1);
      if (found) return found;
    }
    return null;
  }
  for (const v of Object.values(value as JsonRecord)) {
    const found = findRecordArray(v, depth + 1);
    if (found) return found;
  }
  return null;
}

// myAir nightly records: `sleepRecords.items` (startDate, totalUsage in minutes, ahi,
// leakPercentile in L/min, sleepScore) or `dailyTherapyData` (date, ahi, totalUsageHours).
export function parseMyAirJson(jsonText: string): CpapImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('The myAir file is not valid JSON.');
  }
  const records = findRecordArray(parsed);
  if (!records) {
    throw new Error('No myAir sleep records found. Expected records with startDate, totalUsage and ahi.');
  }
  const nights: CpapNight[] = [];
  for (const r of records) {
    const nightOf = parseCalendarDate(String(r.startDate ?? r.date ?? ''));
    if (!nightOf) continue;
    const usageMin = finite(r.totalUsage);
    const usageHrs = finite(r.totalUsageHours);
    nights.push({
      nightOf,
      usageHours: usageHrs ?? (usageMin !== null ? usageMin / 60 : null),
      ahi: finite(r.ahi),
      leak95: finite(r.leakPercentile ?? r.leak95),
      leakMedian: null,
      pressureMedian: finite(r.pressureMedian ?? r.pressure),
      pressure95: finite(r.pressure95),
      myairScore: finite(r.sleepScore ?? r.myAirScore),
    });
  }
  const result = dedupeNights(nights);
  if (result.length === 0) throw new Error('No myAir nights with usage found.');
  return { format: 'myair', nights: result };
}

interface EdfSignal {
  label: string;
  dimension: string;
  physMin: number;
  physMax: number;
  digMin: number;
  digMax: number;
  samplesPerRecord: number;
}

function ascii(bytes: Uint8Array, start: number, len: number): string {
  let s = '';
  for (let i = start; i < start + len && i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return s.trim();
}

// ResMed SD card STR.edf: one EDF data record per therapy day (noon to noon), dated by its start.
export function parseResmedStrEdf(bytes: Uint8Array): CpapImportResult {
  if (bytes.length < 256 || ascii(bytes, 0, 8) !== '0') {
    throw new Error('Not an EDF file. Upload STR.edf from the root of the ResMed SD card.');
  }
  const startDate = ascii(bytes, 168, 8);
  const dm = startDate.match(/^(\d{2})\.(\d{2})\.(\d{2})$/);
  if (!dm) throw new Error('STR.edf has an unreadable start date.');
  const yy = Number(dm[3]);
  const firstDay = `${yy >= 85 ? 1900 + yy : 2000 + yy}-${dm[2]}-${dm[1]}`;
  if (!parseCalendarDate(firstDay)) throw new Error('STR.edf has an unreadable start date.');
  const headerBytes = Number(ascii(bytes, 184, 8));
  let numRecords = Number(ascii(bytes, 236, 8));
  const ns = Number(ascii(bytes, 252, 4));
  if (!Number.isFinite(ns) || ns <= 0 || headerBytes !== 256 + ns * 256) {
    throw new Error('STR.edf header is malformed.');
  }

  const field = (offset: number, width: number, i: number) => ascii(bytes, 256 + offset * ns + i * width, width);
  const signals: EdfSignal[] = [];
  for (let i = 0; i < ns; i++) {
    signals.push({
      label: field(0, 16, i),
      dimension: ascii(bytes, 256 + ns * 96 + i * 8, 8),
      physMin: Number(ascii(bytes, 256 + ns * 104 + i * 8, 8)),
      physMax: Number(ascii(bytes, 256 + ns * 112 + i * 8, 8)),
      digMin: Number(ascii(bytes, 256 + ns * 120 + i * 8, 8)),
      digMax: Number(ascii(bytes, 256 + ns * 128 + i * 8, 8)),
      samplesPerRecord: Number(ascii(bytes, 256 + ns * 216 + i * 8, 8)),
    });
  }

  if (signals.some((s) => !Number.isInteger(s.samplesPerRecord) || s.samplesPerRecord <= 0 || s.samplesPerRecord > 10000)) {
    throw new Error('STR.edf header is malformed.');
  }
  const recordSamples = signals.reduce((a, s) => a + s.samplesPerRecord, 0);
  const recordBytes = recordSamples * 2;
  const available = Math.floor((bytes.length - headerBytes) / recordBytes);
  if (!Number.isFinite(numRecords) || numRecords < 0 || numRecords > available) numRecords = available;

  const offsets: number[] = [];
  let acc = 0;
  for (const s of signals) {
    offsets.push(acc);
    acc += s.samplesPerRecord;
  }
  const indexOf = (...labels: string[]) => {
    for (const l of labels) {
      const i = signals.findIndex((s) => s.label.toLowerCase() === l.toLowerCase());
      if (i >= 0) return i;
    }
    return -1;
  };
  const idx = {
    duration: indexOf('Mask Dur', 'Duration'),
    ahi: indexOf('AHI'),
    leak50: indexOf('Leak.50', 'Leak Med'),
    leak95: indexOf('Leak.95', 'Leak 95'),
    press50: indexOf('MaskPress.50', 'Mask Pres Med'),
    press95: indexOf('MaskPress.95', 'Mask Pres 95'),
  };
  if (idx.duration < 0 || idx.ahi < 0) {
    throw new Error('STR.edf is missing the Mask Dur / AHI signals; is this a ResMed AirSense or AirCurve card?');
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const read = (record: number, signal: number): number | null => {
    if (signal < 0) return null;
    const s = signals[signal];
    const pos = headerBytes + record * recordBytes + offsets[signal] * 2;
    const digital = view.getInt16(pos, true);
    if (digital < 0) return null;
    const scale = s.digMax !== s.digMin ? (s.physMax - s.physMin) / (s.digMax - s.digMin) : 1;
    return s.physMin + (digital - s.digMin) * scale;
  };
  const leak = (record: number, signal: number) => {
    const v = read(record, signal);
    if (v === null) return null;
    return /l\/s/i.test(signals[signal].dimension) ? v * 60 : v;
  };

  const nights: CpapNight[] = [];
  for (let r = 0; r < numRecords; r++) {
    const minutes = read(r, idx.duration);
    nights.push({
      nightOf: addDays(firstDay, r),
      usageHours: minutes !== null ? minutes / 60 : null,
      ahi: read(r, idx.ahi),
      leak95: leak(r, idx.leak95),
      leakMedian: leak(r, idx.leak50),
      pressureMedian: read(r, idx.press50),
      pressure95: read(r, idx.press95),
      myairScore: null,
    });
  }
  const result = dedupeNights(nights);
  if (result.length === 0) throw new Error('STR.edf has no nights with mask-on time.');
  return { format: 'resmed_sd', nights: result };
}

export function isEdf(bytes: Uint8Array): boolean {
  return bytes.length >= 256 && ascii(bytes, 0, 8) === '0' && /^\d{2}\.\d{2}\.\d{2}$/.test(ascii(bytes, 168, 8));
}

export function parseCpapFile(input: { text?: string; bytes?: Uint8Array }): CpapImportResult {
  if (input.bytes && isEdf(input.bytes)) return parseResmedStrEdf(input.bytes);
  const text = (input.text ?? (input.bytes ? new TextDecoder().decode(input.bytes) : '')).trim();
  if (!text) throw new Error('The CPAP file is empty.');
  if (text.startsWith('{') || text.startsWith('[')) return parseMyAirJson(text);
  return parseCpapCsv(text);
}

export function cpapNightsToObservations(
  result: CpapImportResult,
  userId: string,
  sourceId: string | null,
  extraMetadata: Record<string, unknown> = {}
): Array<Record<string, unknown>> {
  const rows: Array<Record<string, unknown>> = [];
  for (const n of result.nights) {
    const wakeDate = addDays(n.nightOf, 1);
    const observedAt = `${wakeDate}T08:00:00.000Z`;
    const metadata = { import_format: result.format, night_of: n.nightOf, ...extraMetadata };
    const push = (key: keyof typeof CPAP_METRICS, value: number | null, places: number) => {
      if (value === null || !Number.isFinite(value) || value < 0) return;
      const def = CPAP_METRICS[key];
      rows.push({
        user_id: userId,
        source_id: sourceId,
        provider: 'cpap',
        domain: 'sleep',
        metric_key: def.metric_key,
        recorded_date: wakeDate,
        observed_at: observedAt,
        value_num: round(value, places),
        unit: def.unit,
        metadata,
        external_id: `cpap:${n.nightOf}:${def.metric_key}`,
      });
    };
    push('usage', n.usageHours, 2);
    push('ahi', n.ahi, 2);
    push('leak95', n.leak95, 1);
    push('leakMedian', n.leakMedian, 1);
    push('pressureMedian', n.pressureMedian, 1);
    push('pressure95', n.pressure95, 1);
    push('myairScore', n.myairScore, 0);
  }
  return rows;
}

export const CPAP_FORMAT_LABELS: Record<CpapImportFormat, string> = {
  resmed_sd: 'ResMed SD card (STR.edf)',
  oscar: 'OSCAR summary CSV',
  myair: 'myAir',
};
