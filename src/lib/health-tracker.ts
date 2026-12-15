import { getUserSupabase } from './supabase';

interface DatedRow {
  day: string | null;
  created_at: string;
}

interface WorkoutRow extends DatedRow {
  week: string | null;
  device_id: string | null;
  session_type: string | null;
  duration_min: number | null;
  distance_miles: number | null;
}

interface CheckRow extends DatedRow {
  week: string | null;
  exercise: string;
  checked: boolean;
}

interface WeightRow extends DatedRow {
  device_id: string | null;
  exercise: string;
  weight_lbs: number;
  reps: number | null;
}

export interface HealthTrackerDay {
  date: string;
  workout: { type: string | null; minutes: number | null; miles: number | null } | null;
  completedExercises: string[];
  weights: { exercise: string; pounds: number; reps: number | null }[];
}

const pacificDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit',
});

function dateInPacific(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  const parts = Object.fromEntries(pacificDate.formatToParts(date).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function workoutDate(row: DatedRow & { week: string | null }) {
  const week = row.week?.match(/^health_w(\d{4})(\d{1,2})$/) ?? row.week?.match(/^(\d{4})-W(\d{1,2})$/);
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(row.day ?? '');
  if (!week || day < 0 || Number(week[2]) < 1 || Number(week[2]) > 54) return dateInPacific(row.created_at);
  const jan1 = new Date(Date.UTC(Number(week[1]), 0, 1));
  jan1.setUTCDate(1 + (Number(week[2]) - 1) * 7 - jan1.getUTCDay() + day);
  return jan1.toISOString().slice(0, 10);
}

function liftingKey(row: DatedRow & { device_id: string | null }) {
  return JSON.stringify([new Date(row.created_at).getTime(), row.day, row.device_id]);
}

function activityByDay(workouts: WorkoutRow[], checks: CheckRow[], weights: WeightRow[]): HealthTrackerDay[] {
  const days = new Map<string, HealthTrackerDay>();
  function getDay(date: string) {
    let day = days.get(date);
    if (!day) {
      day = { date, workout: null, completedExercises: [], weights: [] };
      days.set(date, day);
    }
    return day;
  }

  const workoutDates = new Set<string>();
  const liftDates = new Map<string, string>();
  for (const row of workouts) {
    const date = workoutDate(row);
    if (!date || workoutDates.has(date)) continue;
    workoutDates.add(date);
    if (!row.session_type && row.duration_min === null && row.distance_miles === null) continue;
    getDay(date).workout = { type: row.session_type, minutes: row.duration_min, miles: row.distance_miles };
    if (row.session_type === 'lift') liftDates.set(liftingKey(row), date);
  }

  const checkKeys = new Set<string>();
  for (const row of checks) {
    const date = workoutDate(row);
    if (!date || !row.exercise) continue;
    const key = JSON.stringify([date, row.exercise]);
    if (checkKeys.has(key)) continue;
    checkKeys.add(key);
    if (row.checked) getDay(date).completedExercises.push(row.exercise);
  }

  const weightKeys = new Set<string>();
  for (const row of weights) {
    const date = liftDates.get(liftingKey(row)) ?? dateInPacific(row.created_at);
    if (!date || !row.exercise || !Number.isFinite(row.weight_lbs)) continue;
    const key = JSON.stringify([date, row.exercise]);
    if (weightKeys.has(key)) continue;
    weightKeys.add(key);
    getDay(date).weights.push({ exercise: row.exercise, pounds: row.weight_lbs, reps: row.reps });
  }

  return [...days.values()].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 30);
}

export async function readHealthTracker(userId: string, token: string): Promise<HealthTrackerDay[] | null> {
  try {
    const db = getUserSupabase(token);
    const recent = (table: string, columns: string) => db.from(table).select(columns)
      .eq('user_id', userId).order('created_at', { ascending: false }).limit(1000);
    const [workouts, checks, weights] = await Promise.all([
      recent('session_notes', 'week,day,created_at,device_id,session_type,duration_min,distance_miles')
        .returns<WorkoutRow[]>(),
      recent('health_logs', 'week,day,created_at,exercise,checked').returns<CheckRow[]>(),
      recent('weight_logs', 'day,created_at,device_id,exercise,weight_lbs,reps').returns<WeightRow[]>(),
    ]);
    if (workouts.error || checks.error || weights.error) return null;
    return activityByDay(workouts.data, checks.data, weights.data);
  } catch {
    return null;
  }
}
